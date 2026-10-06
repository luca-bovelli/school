import type { DocumentSession } from "../document/DocumentSession";
import type { ClipboardPort } from "./ports";
import type { StorageLike } from "../document/persistence";
import type { Transaction } from "@tiptap/pm/state";
import { NotebookDocument } from "./GraphDocument";
import {
  assertGraphState,
  DOCUMENT_LIMITS,
  parseGraphDocument,
  setNoteText,
  toGraphDocument,
} from "./model/document";
import { Curves, Geometry as G, type Curve } from "./runtime/graph-core.js";
import { GROUP_PREVIEW_MS, NotebookEngine } from "./runtime/GraphEngine";
import { NotebookModel as Model } from "./model/GraphModel";
import { PerformanceRecorder } from "../diagnostics/performance";
import type {
  Camera,
  Gesture,
  GraphState,
  Hit,
  Point,
  Request,
  TouchPoint,
} from "./types";
import {
  CONNECTION_GAP,
  objectClearance,
  roundedBracket,
  spacedCurve,
} from "./runtime/visualGeometry";

export interface GraphControllerOptions {
  session: DocumentSession;
  graphId?: string;
  storage?: StorageLike | null;
  storageKey?: string;
  profiler?: PerformanceRecorder;
  rejectedSave?: { text: string; error: string } | null;
  savingAvailable?: boolean;
  clipboard?: ClipboardPort;
}
export class GraphController {
  document: GraphState;
  engine: NotebookEngine;
  camera: Camera = { x: 0, y: 0, z: 1 };
  width = 1000;
  height = 800;
  selected: string[] = [];
  /** Presentation-only feedback; never changes geometry used by physics or grouping. */
  visualScales = new Map<string, number>();
  edges: string[] = [];
  readonly history: NotebookDocument;
  get canUndo() {
    return this.history.undoDepth > 0;
  }
  get canRedo() {
    return this.history.redoDepth > 0;
  }
  request: Request = null;
  message = "";
  messageUndo = false;
  messageSerial = 0;
  rejectedSave: { text: string; error: string } | null = null;
  savingAvailable = true;
  dragging = false;
  pointers = new Map<number, TouchPoint>();
  gesture: Gesture | null = null;
  paths = new Map<string, Curve>();
  lastPoint: Point = [500, 400];
  connectionSource: string | null = null;
  groupPreviewMs = GROUP_PREVIEW_MS;
  spaceHeld = false;
  revision = 0;
  closed = false;
  private listeners = new Set<() => void>();
  private holdTimer: ReturnType<typeof setTimeout> | undefined;
  private frameRemainder = 0;
  private lastTap: { id: string; time: number } | null = null;
  private storage: StorageLike | null;
  private clipboard?: ClipboardPort;
  private storageKey: string;
  private savedText = "";
  documentRevision = 0;
  readonly profiler: PerformanceRecorder;
  private unsubscribeDocument: () => void;
  constructor(options: GraphControllerOptions) {
    this.profiler = options.profiler || new PerformanceRecorder();
    this.storageKey = options.storageKey || "graph-notebook-v2";
    this.storage = options.storage || null;
    this.clipboard = options.clipboard;
    this.savingAvailable = options.savingAvailable ?? !!this.storage;
    this.rejectedSave = options.rejectedSave || null;
    this.history = new NotebookDocument(options.session);
    this.document = this.history.project(options.graphId);
    this.engine = new NotebookEngine(this.document);
    this.unsubscribeDocument = options.session.subscribe(
      ({ previous, state, origin }) => {
        if (this.closed || origin === this.history) return;
        const id = this.document.graphId || "graph-1";
        const find = (doc: typeof state.doc) => {
          let graph: typeof state.doc | undefined;
          doc.forEach((node) => {
            if (node.type.name === "graph" && node.attrs.id === id)
              graph = node;
          });
          return graph;
        };
        const before = find(previous.doc),
          next = find(state.doc);
        // Structural sharing makes text outside this graph irrelevant to its layout.
        if (before === next) {
          this.publish();
          return;
        }
        if (!next) {
          this.detachGraph();
          return;
        }
        const projected = this.history.project(
          id,
          before ? this.document : undefined,
          previous,
        );
        this.acceptGraph(projected);
        this.publish();
      },
    );
  }
  private detachGraph() {
    this.cancelGesture();
    const empty = Model.empty();
    empty.graphId = this.document.graphId || "graph-1";
    this.document = empty;
    this.engine.reset(empty);
    this.documentRevision++;
    this.selected = [];
    this.edges = [];
    this.request = null;
    this.paths.clear();
    this.publish();
  }
  get session() {
    return this.history.session;
  }
  private acceptGraph(next: GraphState) {
    this.document = next;
    this.engine.doc = next;
    this.engine.rebuild();
    this.documentRevision++;
    this.sanitize();
    if (
      this.request &&
      "id" in this.request &&
      this.request.id &&
      !next.objects[this.request.id] &&
      !next.edges[this.request.id]
    )
      this.request = null;
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.revision;
  /** Overlay requests and messages do not cause canvas layout or text measurement. */
  getCanvasSnapshot = () =>
    [
      this.documentRevision,
      this.selected.join(","),
      this.edges.join(","),
      this.dragging,
      this.spaceHeld,
      this.connectionSource,
      this.gesture?.kind,
      this.gesture?.held,
    ].join(":");
  publish() {
    this.revision++;
    this.listeners.forEach((fn) => fn());
  }
  toast(text: string, undo = false) {
    this.message = text;
    this.messageUndo = undo;
    this.messageSerial++;
    this.publish();
  }
  save() {
    if (this.rejectedSave || this.gesture?.kind === "drag") return;
    try {
      const text = this.profiler.measure("persistence.serialize", () =>
        JSON.stringify(this.history.export(this.document)),
      );
      if (text !== this.savedText) {
        this.storage?.setItem(this.storageKey, text);
        this.savedText = text;
      }
      this.savingAvailable = !!this.storage;
    } catch {
      this.savingAvailable = false;
    }
  }
  dispose() {
    this.closed = true;
    this.unsubscribeDocument();
    this.cancelGesture();
    this.save();
    this.listeners.clear();
  }
  toWorld(p: Point): Point {
    return [
      (p[0] - this.camera.x) / this.camera.z,
      (p[1] - this.camera.y) / this.camera.z,
    ];
  }
  toScreen(p: Point): Point {
    return [
      p[0] * this.camera.z + this.camera.x,
      p[1] * this.camera.z + this.camera.y,
    ];
  }
  snapshot() {
    return Model.clone(this.document);
  }
  remember(before: GraphState) {
    if (JSON.stringify(before) === JSON.stringify(this.document)) return;
    this.history.commit(before, this.document);
    this.save();
  }
  resetHistory() {
    this.history.reset(this.history.export(this.document));
    this.publish();
  }
  applyTransaction(tr: Transaction) {
    this.cancelGesture();
    const next = this.history.dispatch(
      tr,
      this.document.graphId,
      this.document,
    );
    this.acceptGraph(next);
    this.save();
    this.publish();
  }
  command(change: () => void) {
    const before = this.snapshot();
    try {
      change();
      assertGraphState(this.document);
      this.documentRevision++;
      this.engine.rebuild();
      this.remember(before);
      this.sanitize();
      this.publish();
      return true;
    } catch (error) {
      this.document = before;
      this.engine.reset(before);
      this.toast((error as Error).message);
      return false;
    }
  }
  sanitize() {
    this.selected = Model.normalize(this.document, this.selected);
    this.edges = this.edges.filter((id) => this.document.edges[id]);
    for (const id of this.paths.keys())
      if (!this.document.edges[id]) this.paths.delete(id);
  }
  restore(next: GraphState) {
    this.document = Model.clone(next);
    this.documentRevision++;
    this.engine.reset(this.document);
    this.selected = [];
    this.edges = [];
    this.request = null;
    this.paths.clear();
    this.save();
    this.publish();
  }
  undo() {
    this.cancelGesture();
    const previous = this.session.state;
    const next = this.history.undo(this.document.graphId);
    if (!next) {
      if (this.session.state !== previous) this.detachGraph();
      return;
    }
    this.restore(next);
    this.toast("Undone");
  }
  redo() {
    this.cancelGesture();
    const previous = this.session.state;
    const next = this.history.redo(this.document.graphId);
    if (!next) {
      if (this.session.state !== previous) this.detachGraph();
      return;
    }
    this.restore(next);
    this.toast("Redone");
  }
  select(ids: string[] = [], edges: string[] = []) {
    this.selected = Model.normalize(this.document, ids);
    this.edges = [...new Set(edges)].filter((id) => this.document.edges[id]);
    this.publish();
  }
  toggle(id: string, edge = false) {
    const list = edge ? this.edges : this.selected;
    const next = list.includes(id)
      ? list.filter((k) => k !== id)
      : [...list, id];
    edge ? this.select(this.selected, next) : this.select(next, this.edges);
  }
  selectAll() {
    this.select(Model.children(this.document, null));
  }
  resize(w: number, h: number, initial = false) {
    const oldCenter = this.toWorld([this.width / 2, this.height / 2]);
    this.width = w;
    this.height = h;
    if (initial) {
      this.fit();
      if (w < 700 && this.camera.z < 0.8) {
        this.fit(false, Model.children(this.document, null).slice(0, 2));
        if (this.camera.z < 0.8) this.zoom(0.8 / this.camera.z);
      }
    } else {
      this.camera.x = w / 2 - oldCenter[0] * this.camera.z;
      this.camera.y = h / 2 - oldCenter[1] * this.camera.z;
    }
    this.lastPoint = [w / 2, h / 2];
  }
  fit(selection = false, objects?: string[]) {
    this.engine.rebuild();
    const ids =
      objects ||
      (selection && this.selected.length
        ? this.selected
        : Model.children(this.document, null));
    if (!ids.length) {
      this.camera = { x: this.width / 2, y: this.height / 2, z: 1 };
      this.publish();
      return;
    }
    const points = ids.flatMap((id) => [
      ...this.engine.polygon(id),
      ...(this.document.objects[id].type === "group"
        ? [
            ...this.engine.label(
              id,
              this.document.objects[id].label.length * 7.4,
            ).points,
            ...(this.engine.brackets.get(id) || []).flatMap((b) => b.points),
          ]
        : []),
    ]);
    const b = G.bounds(points),
      z = G.clamp(
        Math.min(
          (this.width - 80) / (b.r - b.x || 1),
          (this.height - 220) / (b.b - b.y || 1),
        ),
        0.12,
        1,
      );
    this.camera = {
      x: this.width / 2 - ((b.x + b.r) / 2) * z,
      y: this.height / 2 + 15 - ((b.y + b.b) / 2) * z,
      z,
    };
    this.publish();
  }
  zoom(factor: number, point: Point = [this.width / 2, this.height / 2]) {
    const w = this.toWorld(point),
      z = G.clamp(this.camera.z * factor, 0.12, 3);
    this.camera = { x: point[0] - w[0] * z, y: point[1] - w[1] * z, z };
    this.publish();
  }
  actualSize() {
    this.zoom(1 / this.camera.z);
  }
  containerAt(p: Point) {
    return (
      Object.keys(this.document.objects)
        .filter(
          (id) =>
            this.document.objects[id].type === "group" &&
            G.contains(this.engine.polygon(id), p),
        )
        .sort(
          (a, b) =>
            Model.chain(this.document, b).length -
            Model.chain(this.document, a).length,
        )[0] || null
    );
  }
  hitAt(p: Point): Hit {
    const nodes = Object.keys(this.document.objects)
      .filter((id) => this.document.objects[id].type === "node")
      .reverse();
    for (const id of nodes)
      if (G.contains(this.engine.polygon(id), p)) return { object: id };
    const threshold = 9 / this.camera.z;
    for (const [id, curve] of [...this.paths].reverse()) {
      const mid = curve.at(0.5),
        label = this.document.edges[id].label;
      if (
        label &&
        Math.abs(p[0] - mid[0]) < Math.max(24, label.length * 3.5) &&
        Math.abs(p[1] - mid[1]) < 14 / this.camera.z
      )
        return { edge: id };
      let previous = curve.at(0);
      for (let i = 1; i <= 28; i++) {
        const next = curve.at(i / 28);
        if (
          G.segmentNearest(G.sub(previous, p), G.sub(next, p), "euclidean")
            .distance < threshold
        )
          return { edge: id };
        previous = next;
      }
    }
    const groups = Object.keys(this.document.objects)
      .filter((id) => this.document.objects[id].type === "group")
      .sort(
        (a, b) =>
          Model.chain(this.document, b).length -
          Model.chain(this.document, a).length,
      );
    for (const id of groups) {
      const label = this.engine.label(
        id,
        this.document.objects[id].label.length * 7.4,
      );
      if (
        Math.abs(p[0] - label.center[0]) <
          Math.max(40, this.document.objects[id].label.length * 4) &&
        Math.abs(p[1] - label.center[1]) < 16 / this.camera.z
      )
        return { object: id };
      if (G.contains(this.engine.polygon(id), p)) return { object: id };
    }
    return {};
  }
  show(request: Request) {
    if (request) {
      this.lastTap = null;
      if (this.gesture) this.cancelGesture();
    }
    this.request = request;
    this.publish();
  }
  addNote(
    title: string,
    content: string,
    point?: Point,
    parent?: string | null,
    source?: string,
  ) {
    let id = "";
    const p = point || this.toWorld([this.width / 2, this.height / 2]);
    if (
      !this.command(() => {
        id = Model.id(this.document, "n");
        const container = parent === undefined ? this.containerAt(p) : parent;
        this.document.objects[id] = {
          type: "node",
          parent: container,
          label: title.trim() || "Untitled",
          content,
        };
        this.document.layout.positions[id] = container
          ? G.sub(p, Model.world(this.document, container))
          : (p.slice() as Point);
        if (source && Model.canConnect(this.document, source, id))
          this.addEdge(source, id);
      })
    )
      return "";
    this.request = null;
    this.select([id]);
    return id;
  }
  writeNoteDraft(
    id: string | undefined,
    title: string,
    content: string,
    point?: Point,
    parent?: string | null,
    source?: string,
  ) {
    if (!id && !title.trim() && !content.trim()) return undefined;
    if (title.length > 300 || content.length > DOCUMENT_LIMITS.text) {
      this.toast("A title or note exceeds the document limit.");
      return id;
    }
    const before = this.snapshot();
    if (!id) {
      if (
        Object.keys(this.document.objects).length >= DOCUMENT_LIMITS.objects
      ) {
        this.toast("A graph supports up to 500 objects.");
        return undefined;
      }
      id = Model.id(this.document, "n");
      const world = point || this.toWorld([this.width / 2, this.height / 2]),
        container = parent === undefined ? this.containerAt(world) : parent;
      this.document.objects[id] = {
        type: "node",
        parent: container,
        label: title.trim() || "Untitled",
        content,
      };
      this.document.layout.positions[id] = container
        ? G.sub(world, Model.world(this.document, container))
        : (world.slice() as Point);
      if (source && Model.canConnect(this.document, source, id))
        this.addEdge(source, id);
    } else {
      const object = this.document.objects[id];
      if (!object) return undefined;
      if (
        object.label === (title.trim() || "Untitled") &&
        object.content === content
      )
        return id;
      object.label = title.trim() || "Untitled";
      setNoteText(object, content);
    }
    try {
      assertGraphState(this.document);
    } catch (error) {
      this.document = before;
      this.engine.reset(before);
      this.toast((error as Error).message);
      return before.objects[id] ? id : undefined;
    }
    this.documentRevision++;
    this.engine.rebuild();
    this.publish();
    return id;
  }
  finishNoteDraft(before: GraphState, id?: string, discardEmpty = false) {
    if (id && discardEmpty) {
      Model.remove(this.document, [id], []);
      this.engine.rebuild();
      id = undefined;
    }
    this.remember(before);
    this.request = null;
    if (id) this.select([id]);
    else this.publish();
  }
  editNote(id: string, title: string, content: string) {
    const object = this.document.objects[id];
    if (!object) return;
    if (object.label !== title.trim() || object.content !== content)
      this.command(() => {
        object.label = title.trim() || "Untitled";
        setNoteText(object, content);
      });
    this.request = null;
    this.publish();
  }
  rename(id: string, label: string) {
    const item = this.document.objects[id] || this.document.edges[id];
    if (!item) return;
    this.command(() => {
      item.label =
        label.trim() ||
        (this.document.objects[id]?.type === "node" ? "Untitled" : "");
    });
    this.request = null;
    this.publish();
  }
  addEdge(source: string, target: string) {
    const existing = Object.entries(this.document.edges).find(
      ([, e]) => e.source === source && e.target === target,
    );
    if (existing) return existing[0];
    const id = Model.id(this.document, "e");
    this.document.edges[id] = { source, target, label: "" };
    return id;
  }
  connect(source: string, target: string) {
    if (!Model.canConnect(this.document, source, target)) {
      this.toast("Choose a note outside this containing group.");
      return false;
    }
    let id = "";
    if (
      !this.command(() => {
        id = this.addEdge(source, target);
      })
    )
      return false;
    this.request = null;
    this.select([], [id]);
    return true;
  }
  connectSelection() {
    if (this.selected.length === 2)
      this.connect(this.selected[0], this.selected[1]);
    else if (this.selected.length === 1) {
      this.connectionSource = this.selected[0];
      this.publish();
    }
  }
  group() {
    if (!this.selected.length) return;
    let id: string | null = null;
    if (
      !this.command(() => {
        id = Model.group(this.document, this.selected);
      })
    )
      return;
    if (id) {
      this.select([id]);
      this.show({ kind: "rename", id });
    }
  }
  ungroup() {
    const groups = this.selected.filter(
      (id) => this.document.objects[id].type === "group",
    );
    if (!groups.length) return;
    const ids: string[] = [];
    this.command(() =>
      groups.forEach((id) => ids.push(...Model.ungroup(this.document, id))),
    );
    this.select(ids);
  }
  reparent(parent: string | null) {
    this.command(() => Model.reparent(this.document, this.selected, parent));
    this.request = null;
    this.publish();
  }
  remove() {
    const count = this.selected.length + this.edges.length;
    if (!count) return;
    const ids = this.selected.slice(),
      edges = this.edges.slice();
    this.command(() => Model.remove(this.document, ids, edges));
    this.select();
    this.request = null;
    this.toast(
      count === 1 ? "Deleted item" : "Deleted " + count + " items",
      true,
    );
  }
  reverse() {
    this.command(() =>
      this.edges.forEach((id) => {
        const e = this.document.edges[id];
        [e.source, e.target] = [e.target, e.source];
      }),
    );
    this.request = null;
    this.publish();
  }
  duplicateData(ids: string[], offset: Point = [32, 32]) {
    const d = this.document,
      roots = Model.normalize(d, ids),
      all = Object.keys(d.objects).filter((id) =>
        roots.some((root) => Model.ancestor(d, root, id)),
      );
    const before = Model.clone(d),
      mapping = new Map<string, string>();
    for (const id of all) {
      const newId = Model.id(d, before.objects[id].type === "node" ? "n" : "g");
      mapping.set(id, newId);
      d.objects[newId] = { ...before.objects[id] };
      d.layout.positions[newId] = before.layout.positions[id].slice() as Point;
    }
    for (const id of all) {
      const newId = mapping.get(id)!,
        old = before.objects[id];
      d.objects[newId].parent =
        old.parent && mapping.has(old.parent)
          ? mapping.get(old.parent)!
          : old.parent;
      if (roots.includes(id))
        d.layout.positions[newId] = G.add(d.layout.positions[newId], offset);
    }
    for (const edge of Object.values(before.edges))
      if (mapping.has(edge.source) && mapping.has(edge.target)) {
        const newId = Model.id(d, "e");
        d.edges[newId] = {
          ...edge,
          source: mapping.get(edge.source)!,
          target: mapping.get(edge.target)!,
        };
      }
    return roots.map((id) => mapping.get(id)!);
  }
  duplicate() {
    if (!this.selected.length) return;
    let ids: string[] = [];
    if (
      !this.command(() => {
        ids = this.duplicateData(this.selected);
      })
    )
      return;
    this.select(ids);
  }
  nudge(x: number, y: number) {
    if (!this.selected.length) return;
    this.command(() =>
      this.selected.forEach(
        (id) =>
          (this.document.layout.positions[id] = G.add(
            this.document.layout.positions[id],
            [x, y],
          )),
      ),
    );
  }
  importJSON(text: string) {
    try {
      const next = parseGraphDocument(text),
        before = this.snapshot();
      this.history.commit(before, next, true);
      this.rejectedSave = null;
      this.restore(next);
      this.fit();
      this.toast("Graph imported", true);
      return true;
    } catch (error) {
      this.toast((error as Error).message);
      return false;
    }
  }
  clear() {
    const before = this.snapshot();
    this.rejectedSave = null;
    const next = Model.clone(this.document);
    next.objects = {};
    next.edges = {};
    next.layout.positions = {};
    this.history.commit(before, next);
    this.restore(next);
    this.fit();
    this.toast("Canvas cleared", true);
  }
  exportJSON() {
    return JSON.stringify(this.history.export(this.document), null, 2) + "\n";
  }
  selectionDocument() {
    const roots = this.selected,
      ids = Object.keys(this.document.objects).filter((id) =>
        roots.some((root) => Model.ancestor(this.document, root, id)),
      );
    const result = Model.empty();
    ids.forEach((id) => {
      result.objects[id] = { ...this.document.objects[id] };
      result.layout.positions[id] = this.document.layout.positions[
        id
      ].slice() as Point;
      if (roots.includes(id)) {
        result.objects[id].parent = null;
        result.layout.positions[id] = Model.world(this.document, id);
      }
    });
    for (const [id, e] of Object.entries(this.document.edges))
      if (ids.includes(e.source) && ids.includes(e.target))
        result.edges[id] = { ...e };
    return result;
  }
  async copy(cut = false) {
    if (!this.selected.length) return;
    const ids = this.selected.slice(),
      edges = this.edges.slice(),
      text = JSON.stringify(toGraphDocument(this.selectionDocument()));
    try {
      if (!this.clipboard) throw Error("Clipboard unavailable");
      await this.clipboard.writeText(text);
      if (cut) {
        this.command(() =>
          Model.remove(
            this.document,
            ids.filter((id) => this.document.objects[id]),
            edges.filter((id) => this.document.edges[id]),
          ),
        );
        this.toast("Cut selection", true);
      } else this.toast("Copied selection");
    } catch {
      this.toast(
        "Clipboard access is unavailable. Export your graph from the menu.",
      );
    }
  }
  async paste() {
    try {
      if (!this.clipboard) throw Error("Clipboard unavailable");
      const source = parseGraphDocument(await this.clipboard.readText());
      const all = Object.keys(source.objects),
        map = new Map<string, string>();
      const center = G.mul(
        Model.children(source, null).reduce(
          (p, id) => G.add(p, Model.world(source, id)),
          [0, 0] as Point,
        ),
        1 / (Model.children(source, null).length || 1),
      );
      const offset = G.sub(this.toWorld(this.lastPoint), center);
      if (
        !this.command(() => {
          all.forEach((id) => {
            const next = Model.id(
              this.document,
              source.objects[id].type === "node" ? "n" : "g",
            );
            map.set(id, next);
            this.document.objects[next] = { ...source.objects[id] };
            this.document.layout.positions[next] = source.layout.positions[
              id
            ].slice() as Point;
          });
          all.forEach((id) => {
            const o = source.objects[id],
              next = map.get(id)!;
            this.document.objects[next].parent = o.parent
              ? map.get(o.parent)!
              : null;
            if (!o.parent)
              this.document.layout.positions[next] = G.add(
                source.layout.positions[id],
                offset,
              );
          });
          Object.values(source.edges).forEach((e) => {
            const id = Model.id(this.document, "e");
            this.document.edges[id] = {
              ...e,
              source: map.get(e.source)!,
              target: map.get(e.target)!,
            };
          });
        })
      )
        return;
      this.select(Model.children(source, null).map((id) => map.get(id)!));
      this.toast("Pasted selection");
    } catch {
      this.toast("The clipboard does not contain a valid graph selection.");
    }
  }
  private clearHold() {
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
  }
  down(
    event: {
      pointerId: number;
      pointerType: string;
      button: number;
      shiftKey: boolean;
      ctrlKey: boolean;
      metaKey: boolean;
      altKey: boolean;
    },
    p: Point,
    hit: Hit,
    handle = false,
  ) {
    if (this.request) return;
    this.lastPoint = p;
    this.pointers.set(event.pointerId, {
      id: event.pointerId,
      start: p.slice() as Point,
      point: p,
      hit,
      type: event.pointerType,
    });
    if (this.pointers.size > 1) {
      this.clearHold();
      this.lastTap = null;
      if (this.gesture?.kind === "drag") this.finishDrag();
      const touches = [...this.pointers.values()],
        mid = G.mul(G.add(touches[0].point, touches[1].point), 0.5);
      this.gesture = {
        kind: "multi",
        start: mid,
        point: mid,
        camera: { ...this.camera },
        hit: {},
        button: 0,
        pointerType: "touch",
        additive: false,
        control: false,
        alt: false,
        moved: false,
        distance: G.length(G.sub(touches[0].point, touches[1].point)),
        midpoint: mid,
        anchorWorld: this.toWorld(mid),
        touches,
      };
      return;
    }
    // Touch anchors select immediately, but touching a selected item keeps its peers.
    if (event.pointerType === "touch" && event.button === 0) {
      if (hit.object && !this.selected.includes(hit.object))
        this.select([hit.object]);
      else if (hit.edge && !this.edges.includes(hit.edge))
        this.select([], [hit.edge]);
    }
    this.gesture = {
      kind: handle || this.connectionSource ? "connect" : "pending",
      source: this.connectionSource || (handle ? hit.object : undefined),
      start: p.slice() as Point,
      point: p,
      camera: { ...this.camera },
      hit,
      button: event.button,
      pointerType: event.pointerType,
      additive: event.shiftKey || event.ctrlKey || event.metaKey,
      control: event.ctrlKey || event.metaKey,
      alt: event.altKey,
      moved: !!this.connectionSource,
    };
    this.connectionSource = null;
    if (event.button === 1 || (event.button === 0 && this.spaceHeld))
      this.gesture.kind = "pan";
    if (handle) {
      this.publish();
      return;
    }
    if (
      event.button === 0 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      !event.altKey
    ) {
      this.holdTimer = setTimeout(() => {
        const g = this.gesture;
        if (!g || g.moved || g.kind !== "pending" || this.pointers.size !== 1)
          return;
        g.held = true;
        if (g.hit.object) {
          g.kind = "connect";
          g.source = g.hit.object;
          if (!this.selected.includes(g.hit.object))
            this.select([g.hit.object]);
        } else if (g.hit.edge) {
          this.tap(g, g.point);
          this.cancelGesture();
        }
        this.publish();
      }, 450);
    }
  }
  move(pointerId: number, p: Point) {
    this.lastPoint = p;
    const pointer = this.pointers.get(pointerId),
      g = this.gesture;
    if (!pointer || !g) return;
    pointer.point = p;
    g.point = p;
    if (g.kind === "multi") {
      const pts = [...this.pointers.values()];
      if (pts.length < 2) return;
      const mid = G.mul(G.add(pts[0].point, pts[1].point), 0.5),
        dist = G.length(G.sub(pts[0].point, pts[1].point));
      if (pts.length >= 3) {
        g.point = mid;
        g.moved = G.length(G.sub(mid, g.midpoint!)) > 12;
        return;
      }
      if (
        G.length(G.sub(mid, g.midpoint!)) > 5 ||
        Math.abs(dist - g.distance!) > 6
      )
        g.moved = true;
      if (g.moved) {
        const z = G.clamp(
          (g.camera.z * dist) / Math.max(1, g.distance!),
          0.12,
          3,
        );
        this.camera = {
          x: mid[0] - g.anchorWorld![0] * z,
          y: mid[1] - g.anchorWorld![1] * z,
          z,
        };
      }
      return;
    }
    const delta = G.sub(p, g.start);
    if (G.length(delta) > 6) {
      g.moved = true;
      this.lastTap = null;
      this.clearHold();
    }
    if (g.kind === "pending" && g.moved) {
      if ((g.control || g.button === 2) && g.hit.object) {
        g.kind = "connect";
        g.source = g.hit.object;
        this.select([g.hit.object!]);
        this.publish();
      } else if (g.button === 1 || g.button === 2 || this.spaceHeld) {
        g.kind = "pan";
      } else if (!g.hit.object && !g.hit.edge) {
        g.kind = g.pointerType === "touch" && !g.held ? "pan" : "box";
        this.publish();
      } else if (g.button === 0 && g.hit.object) this.beginDrag(g);
    }
    if (g.kind === "pan") {
      this.camera.x = g.camera.x + delta[0];
      this.camera.y = g.camera.y + delta[1];
    }
    if (g.kind === "drag") {
      this.positionDrag(g);
      this.engine.rebuild();
      this.previewDrop(g);
    }
  }
  up(pointerId: number, p: Point) {
    this.clearHold();
    const g = this.gesture;
    if (!g) return;
    if (g.kind === "multi") {
      const touches = g.touches || [];
      if (touches.length >= 3) {
        if (!g.completed) {
          g.completed = true;
          const delta = G.sub(g.point, g.start);
          if (Math.abs(delta[0]) > 45 && Math.abs(delta[1]) < 60)
            delta[0] < 0 ? this.undo() : this.redo();
        }
      } else if (!g.moved && pointerId !== touches[0]?.id) {
        // Only the tapping finger toggles an item. The anchor can remain down
        // for subsequent taps; releasing it never repeats or collapses the selection.
        const hit = this.pointers.get(pointerId)?.hit;
        if (hit?.object && hit.object !== touches[0]?.hit.object)
          this.toggle(hit.object);
        else if (hit?.edge && hit.edge !== touches[0]?.hit.edge)
          this.toggle(hit.edge, true);
      }
      this.pointers.delete(pointerId);
      if (this.pointers.size === 0) this.gesture = null;
      this.publish();
      return;
    }
    if (g.kind === "drag") this.finishDrag();
    else if (g.kind === "connect") {
      if (g.moved || G.length(G.sub(p, g.start)) > 6) {
        const world = this.toWorld(p),
          target = this.hitAt(world).object;
        if (target && Model.canConnect(this.document, g.source!, target))
          this.connect(g.source!, target);
        else if (target && this.document.objects[target].type === "node")
          this.toast("Choose another note to connect.");
        else if (target === g.source) this.publish();
        else
          this.show({
            kind: "editor",
            point: world,
            source: g.source,
            parent: this.containerAt(world),
          });
      } else if (g.held) this.tap(g, p);
    } else if (g.kind === "box") this.boxSelect(g);
    else if (g.kind === "pending") this.tap(g, p);
    this.pointers.delete(pointerId);
    this.gesture = null;
    this.dragging = false;
    this.publish();
  }
  private tap(g: Gesture, p: Point) {
    const id = g.hit.object || g.hit.edge;
    if (g.button === 2 || g.held) {
      if (id && !this.selected.includes(id) && !this.edges.includes(id))
        g.hit.object ? this.select([id]) : this.select([], [id]);
      this.show({ kind: "menu", point: p, item: id });
      return;
    }
    if (g.button !== 0) return;
    if (id) {
      if (g.additive) {
        this.toggle(id, !!g.hit.edge);
        return;
      }
      if (
        this.lastTap?.id === id &&
        performance.now() - this.lastTap.time < 350
      ) {
        this.lastTap = null;
        g.hit.object && this.document.objects[id].type === "node"
          ? this.show({ kind: "editor", id })
          : this.show({ kind: "rename", id });
        return;
      }
      if (
        g.pointerType !== "touch" ||
        !(g.hit.object ? this.selected.includes(id) : this.edges.includes(id))
      )
        g.hit.object ? this.select([id]) : this.select([], [id]);
      this.lastTap = { id, time: performance.now() };
    } else {
      if (
        this.lastTap?.id === "canvas" &&
        performance.now() - this.lastTap.time < 350
      ) {
        this.show({ kind: "editor", point: this.toWorld(p), parent: null });
        this.lastTap = null;
      } else {
        this.select();
        this.lastTap = { id: "canvas", time: performance.now() };
      }
    }
  }
  private beginDrag(g: Gesture) {
    const before = this.snapshot();
    if (!this.selected.includes(g.hit.object!)) this.select([g.hit.object!]);
    if (g.alt && g.pointerType === "mouse") {
      this.selected = this.duplicateData(this.selected, [0, 0]);
      this.publish();
    }
    g.kind = "drag";
    g.before = before;
    g.ids = Model.normalize(this.document, this.selected);
    g.parent = this.document.objects[g.ids[0]].parent;
    g.origins = new Map(
      g.ids.map((id) => [id, Model.world(this.document, id)]),
    );
    this.engine.clearEnvelopes();
    const parents = [
      ...new Set(
        g.ids.flatMap((id) => Model.chain(this.document, id).slice(1)),
      ),
    ];
    parents.forEach((id) => this.engine.boundHull(id));
    this.engine.pinned = new Set(g.ids);
    this.engine.dragInfluence = new Map(
      g.ids.map((id) => [
        id,
        { world: g.origins!.get(id)!.slice() as Point, ignored: false },
      ]),
    );
    this.dragging = true;
    this.publish();
  }
  private positionDrag(g: Gesture) {
    const delta = G.mul(G.sub(g.point, g.start), 1 / this.camera.z);
    for (const id of g.ids!) {
      const parent = this.document.objects[id].parent,
        origin = parent
          ? Model.world(this.document, parent)
          : ([0, 0] as Point);
      this.document.layout.positions[id] = G.sub(
        G.add(g.origins!.get(id)!, delta),
        origin,
      );
    }
  }
  private previewDrop(g: Gesture) {
    const ids = g.ids!,
      parent = g.parent || null,
      now = performance.now();
    const overlaps = (hull: Point[]) =>
      ids.some((id) => G.contact(this.engine.realPolygon(id), hull).gap <= 0);
    if (g.drop?.departing && parent) {
      if (now >= g.drop.until) {
        this.acceptDrop(g);
        return;
      }
      const hidden = this.engine.returnPolygon(parent);
      if (hidden && overlaps(hidden)) {
        g.drop = undefined;
        this.engine.returnPreviewUntil = 0;
        for (const id of ids)
          this.engine.dragInfluence.get(id)!.ignored = false;
        this.engine.rebuild();
        this.publish();
      } else if (now >= g.drop.until) this.acceptDrop(g);
      return;
    }
    if (parent && !overlaps(this.engine.realPolygon(parent))) {
      const ancestor = this.document.objects[parent].parent;
      const next =
        ancestor &&
        overlaps(this.engine.realPolygon(ancestor)) &&
        !Model.reparentError(this.document, ids, ancestor)
          ? ancestor
          : null;
      g.drop = {
        parent: next,
        label: next
          ? "Leaving for " + this.document.objects[next].label
          : "Leaving group",
        until: now + this.groupPreviewMs,
        departing: true,
      };
      this.engine.returnPreviewUntil = g.drop.until;
      for (const id of ids) this.engine.dragInfluence.get(id)!.ignored = true;
      this.engine.rebuild();
      this.publish();
      return;
    }
    const candidate = Object.keys(this.document.objects)
      .filter(
        (id) =>
          this.document.objects[id].type === "group" &&
          id !== parent &&
          (!parent || Model.ancestor(this.document, parent, id)) &&
          !ids.some((k) => Model.ancestor(this.document, k, id)) &&
          !Model.reparentError(this.document, ids, id) &&
          overlaps(this.engine.realPolygon(id)),
      )
      .sort(
        (a, b) =>
          Model.chain(this.document, b).length -
          Model.chain(this.document, a).length,
      )[0];
    if (candidate !== g.drop?.parent) {
      g.drop = candidate
        ? {
            parent: candidate,
            label: "Joining " + this.document.objects[candidate].label,
            until: now + this.groupPreviewMs,
          }
        : undefined;
      this.publish();
    }
    if (g.drop && now >= g.drop.until) this.acceptDrop(g);
  }
  private acceptDrop(g: Gesture, onRelease = false) {
    if (!g.drop || (!onRelease && performance.now() < g.drop.until)) return;
    const next = g.drop.parent;
    try {
      Model.reparent(this.document, g.ids!, next);
      this.sanitize();
      g.parent = next;
      g.drop = undefined;
      this.engine.returnPreviewUntil = 0;
      for (const id of g.ids!) {
        const contribution = this.engine.dragInfluence.get(id)!;
        contribution.world = Model.world(this.document, id);
        contribution.ignored = false;
      }
      const ancestors = next ? Model.chain(this.document, next) : [];
      for (const id of this.engine.hullBudgets.keys())
        if (!ancestors.includes(id)) {
          this.engine.hullBudgets.delete(id);
          this.engine.hullAnchors.delete(id);
        }
      this.engine.rebuild();
      for (const id of ancestors)
        if (!this.engine.hullBudgets.has(id)) this.engine.boundHull(id);
      this.engine.rebuild();
      this.publish();
    } catch (error) {
      g.drop = undefined;
      this.toast((error as Error).message);
    }
  }
  private finishDrag() {
    const g = this.gesture;
    if (g?.kind !== "drag") return;
    // Releasing confirms the currently previewed membership immediately.
    this.acceptDrop(g, true);
    this.engine.dragInfluence.clear();
    this.engine.clearEnvelopes();
    this.engine.pinned.clear();
    for (const id of g.ids!) this.engine.velocities.delete(id);
    this.engine.rebuild();
    this.gesture = null;
    this.remember(g.before!);
    this.dragging = false;
    this.publish();
  }
  cancelGesture() {
    this.clearHold();
    this.connectionSource = null;
    this.lastTap = null;
    const g = this.gesture;
    if (g?.kind === "drag" && g.before) {
      this.document = g.before;
      this.engine.reset(g.before);
      this.sanitize();
    }
    this.gesture = null;
    this.pointers.clear();
    this.engine.pinned.clear();
    this.engine.clearEnvelopes();
    this.engine.dragInfluence.clear();
    this.dragging = false;
    this.spaceHeld = false;
    this.publish();
  }
  private boxSelect(g: Gesture) {
    const pad = g.pointerType === "touch" ? 18 / this.camera.z : 0,
      a = this.toWorld(g.start),
      b = this.toWorld(g.point);
    const bounds = {
      x: Math.min(a[0], b[0]) - pad,
      y: Math.min(a[1], b[1]) - pad,
      r: Math.max(a[0], b[0]) + pad,
      b: Math.max(a[1], b[1]) + pad,
    };
    const rect: Point[] = [
      [bounds.x, bounds.y],
      [bounds.r, bounds.y],
      [bounds.r, bounds.b],
      [bounds.x, bounds.b],
    ];
    const nodes = Object.keys(this.document.objects).filter(
      (id) =>
        this.document.objects[id].type === "node" &&
        G.contact(this.engine.polygon(id), rect).gap <= 0,
    );
    const groups = Object.keys(this.document.objects).filter(
      (id) =>
        this.document.objects[id].type === "group" &&
        this.engine
          .polygon(id)
          .every(
            (p) =>
              p[0] >= bounds.x &&
              p[0] <= bounds.r &&
              p[1] >= bounds.y &&
              p[1] <= bounds.b,
          ),
    );
    const edges = [...this.paths]
      .filter(([, curve]) =>
        Array.from({ length: 24 }, (_, i) => curve.at(i / 23)).some(
          (p) =>
            p[0] >= bounds.x &&
            p[0] <= bounds.r &&
            p[1] >= bounds.y &&
            p[1] <= bounds.b,
        ),
      )
      .map(([id]) => id);
    this.select(
      [...(g.additive ? this.selected : []), ...nodes, ...groups],
      [...(g.additive ? this.edges : []), ...edges],
    );
  }
  wheel(
    deltaX: number,
    deltaY: number,
    ctrl: boolean,
    shift: boolean,
    p: Point,
  ) {
    if (this.gesture || this.request) return;
    if (!shift) this.zoom(Math.exp(-deltaY * (ctrl ? 0.008 : 0.002)), p);
    else {
      this.camera.x -= shift ? deltaY : deltaX;
      this.camera.y -= shift ? deltaX : deltaY;
    }
  }
  frame(dt: number) {
    const g = this.gesture;
    if (g?.kind === "drag") {
      this.positionDrag(g);
      this.engine.rebuild();
    }
    this.frameRemainder = Math.min(0.05, this.frameRemainder + dt);
    while (this.frameRemainder >= 1 / 120) {
      this.profiler.measure("physics.step", () => this.engine.step());
      this.frameRemainder -= 1 / 120;
    }
    this.engine.rebuild();
    if (g?.kind === "drag") {
      this.positionDrag(g);
      this.engine.rebuild();
      this.previewDrop(g);
    }
    const routingStart = this.profiler.enabled ? performance.now() : 0;
    Curves.sync(this.engine, dt * 4);
    for (const brackets of this.engine.brackets.values())
      for (const bracket of brackets)
        bracket.d = roundedBracket(bracket.points);
    this.paths.clear();
    for (const id of Object.keys(this.document.edges))
      this.paths.set(
        id,
        spacedCurve(Curves.edge(this.engine, id), CONNECTION_GAP, {
          source: objectClearance(this.engine, this.document.edges[id].source),
          target: objectClearance(this.engine, this.document.edges[id].target),
        }),
      );
    if (this.profiler.enabled)
      this.profiler.record("routing", performance.now() - routingStart);
  }
}
