import { layoutBox } from "../native/layoutBox";
import type { GraphLabels } from "./GraphLabels";
import { arrowheadPath } from "./arrowhead";
import { gridMetrics } from "./canvasGrid";
import { updateDottedContour } from "./dottedContour";
import {
  Curves,
  Geometry as G,
  Model,
} from "../../graph/runtime/graph-core.js";
import type { GraphController } from "../../graph/GraphController";
import {
  CONNECTION_GAP,
  objectClearance,
  spacedCurve,
} from "../../graph/runtime/visualGeometry";
export interface GraphElements {
  world: HTMLDivElement | null;
  svgWorld: SVGGElement | null;
  contourWorld: SVGGElement | null;
  gridPattern: SVGPatternElement | null;
  nodes: Map<string, HTMLDivElement>;
  nodeContours: Map<string, SVGPathElement>;
  groups: Map<string, SVGGElement>;
  labelWidths: Map<string, number>;
  labels: GraphLabels;
  edges: Map<string, SVGGElement>;
  box: SVGPathElement | null;
  preview: SVGPathElement | null;
  previewHead: SVGPathElement | null;
  drop: HTMLDivElement | null;
}
/** Measure native text only on a committed content/font change, never on overlay animation. */
export function measureGraphLayout(
  c: GraphController,
  elements: GraphElements,
) {
  for (const [id, element] of elements.nodes)
    c.engine.sizes.set(
      id,
      layoutBox(element.querySelector<HTMLElement>(".graph-node-face")!),
    );
  for (const id of elements.labelWidths.keys())
    if (!c.document.objects[id]) elements.labelWidths.delete(id);
  for (const [id, element] of elements.groups) {
    const text = element.querySelector<SVGTextElement>("text");
    if (text) {
      // A textPath can omit glyphs outside its current path. Measure the complete
      // native text run before choosing a new path length, avoiding that feedback loop.
      const probe = text.cloneNode(false) as SVGTextElement;
      probe.textContent = text.textContent;
      probe.style.visibility = "hidden";
      element.append(probe);
      elements.labelWidths.set(id, probe.getComputedTextLength());
      probe.remove();
    }
  }
  c.engine.rebuild();
}
/** Presentation only: this writes existing graph geometry and never measures an overlay. */
export function presentGraph(
  c: GraphController,
  elements: GraphElements,
  now: number,
  dt: number,
) {
  const cam = c.camera;
  const { labels } = elements;
  labels.retain(
    new Set([
      ...[...elements.nodes.keys()].map((id) => "n:" + id),
      ...[...elements.groups.keys()]
        .filter((id) => c.document.objects[id]?.label)
        .map((id) => "g:" + id),
      ...[...elements.edges.keys()]
        .filter((id) => c.document.edges[id]?.label)
        .map((id) => "e:" + id),
    ]),
  );
  const pressed =
    c.gesture && ["pending", "drag"].includes(c.gesture.kind)
      ? c.gesture.hit.object
      : undefined;
  for (const id of Object.keys(c.document.objects)) {
    const value = c.visualScales.get(id) || 1,
      target = pressed === id && c.gesture?.button === 0 ? 1.035 : 1;
    const next = value + (target - value) * (1 - Math.exp(-dt * 28));
    c.visualScales.set(id, Math.abs(next - target) < 0.0001 ? target : next);
  }
  for (const id of c.visualScales.keys())
    if (!c.document.objects[id]) c.visualScales.delete(id);
  const grid = gridMetrics(cam);
  for (const [key, value] of Object.entries({
    x: grid.x,
    y: grid.y,
    width: grid.spacing,
    height: grid.spacing,
  }))
    elements.gridPattern?.setAttribute(key, String(value));
  elements.contourWorld?.setAttribute(
    "transform",
    `translate(${cam.x} ${cam.y}) scale(${cam.z})`,
  );
  if (elements.world)
    elements.world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`;
  elements.svgWorld?.setAttribute(
    "transform",
    `translate(${cam.x} ${cam.y}) scale(${cam.z})`,
  );
  for (const [id, e] of elements.nodes) {
    if (!c.document.objects[id]) continue;
    const p = Model.world(c.document, id);
    const face = e.querySelector<HTMLElement>(".graph-node-face")!;
    labels.node(
      id,
      face,
      c.document.objects[id].label + ":" + !!c.document.objects[id].content,
      c.engine.sizes.get(id)!,
    );
    e.style.left = p[0] + "px";
    e.style.top = p[1] + "px";
    const scale = c.visualScales.get(id) || 1;
    e.style.transform = "translate(-50%, -50%) scale(" + scale + ")";
    const contour = elements.nodeContours.get(id),
      poly = c.engine
        .polygon(id)
        .map((q) => G.add(p, G.mul(G.sub(q, p), scale)));
    contour?.setAttribute(
      "d",
      "M " + poly.map((p) => p.join(" ")).join(" L ") + " Z",
    );
    updateDottedContour(contour, poly, cam.z, now, c.selected.includes(id));
  }
  for (const [id, e] of elements.groups) {
    if (!c.document.objects[id]) continue;
    const center = c.engine.center(id),
      scale = c.visualScales.get(id) || 1;
    e.setAttribute(
      "transform",
      "translate(" +
        center.join(" ") +
        ") scale(" +
        scale +
        ") translate(" +
        G.mul(center, -1).join(" ") +
        ")",
    );
    const poly = c.engine.polygon(id),
      d = "M " + poly.map((p) => p.join(" ")).join(" L ") + " Z";
    const contour = e.querySelector<SVGPathElement>(".graph-group-fill");
    contour?.setAttribute("d", d);
    e.querySelector(".graph-group-hit")?.setAttribute("d", d);
    updateDottedContour(
      contour,
      poly,
      cam.z * scale,
      now,
      c.selected.includes(id) || c.gesture?.drop?.parent === id,
    );
    e.querySelector(".graph-brackets")?.setAttribute(
      "d",
      (c.engine.brackets.get(id) || []).map((b) => b.d).join(" "),
    );
    const text = e.querySelector<SVGTextPathElement>("textPath"),
      length = elements.labelWidths.get(id) ?? 0;
    const label = c.engine.label(id, length);
    labels.positions.set("g:" + id, label.center);
    const shared = c.document.objects[id].label
      ? labels.group(
          id,
          e,
          label.points,
          label.center,
          label.offset,
          c.document.objects[id].label + ":" + e.classList.contains("selected"),
        )
      : {
          path: label.points.map((p) => G.sub(p, label.center)),
          offset: label.offset,
        };
    e.querySelector(".graph-group-label-path")?.setAttribute(
      "d",
      "M " +
        shared.path!.map((p) => G.add(p, label.center).join(" ")).join(" L "),
    );
    text?.setAttribute("startOffset", shared.offset + "%");
    e.classList.toggle("drop-target", c.gesture?.drop?.parent === id);
    e.classList.toggle(
      "drop-exit",
      !!c.gesture?.drop?.departing && c.gesture.parent === id,
    );
  }
  for (const [id, e] of elements.edges) {
    const curve = c.paths.get(id);
    if (!curve) continue;
    e.style.visibility = curve.d ? "" : "hidden";
    e.querySelectorAll(".graph-edge,.graph-edge-hit").forEach((path) =>
      path.setAttribute("d", curve.d),
    );
    e.querySelector(".graph-arrowhead")?.setAttribute(
      "d",
      arrowheadPath(curve, cam.z),
    );
    const label = e.querySelector("text"),
      p = curve.at(0.5);
    label?.setAttribute("x", String(p[0]));
    label?.setAttribute("y", String(p[1] - 7));
    labels.positions.set("e:" + id, [p[0], p[1] - 7]);
    if (c.document.edges[id]?.label)
      labels.edge(id, e, c.document.edges[id].label);
  }
  const gesture = c.gesture;
  if (elements.box) {
    elements.box.style.display = gesture?.kind === "box" ? "" : "none";
    if (gesture?.kind === "box") {
      const pad = gesture.pointerType === "touch" ? 18 : 0,
        left = Math.min(gesture.start[0], gesture.point[0]) - pad,
        top = Math.min(gesture.start[1], gesture.point[1]) - pad,
        right = Math.max(gesture.start[0], gesture.point[0]) + pad,
        bottom = Math.max(gesture.start[1], gesture.point[1]) + pad;
      const points = [
        [left, top],
        [right, top],
        [right, bottom],
        [left, bottom],
      ];
      elements.box.setAttribute(
        "d",
        "M " + points.map((p) => p.join(" ")).join(" L ") + " Z",
      );
      updateDottedContour(elements.box, points, 1, now, true);
    }
  }
  if (elements.preview) {
    const source =
      gesture?.kind === "connect" ? gesture.source : c.connectionSource;
    elements.preview.style.visibility = source ? "visible" : "hidden";
    if (elements.previewHead)
      elements.previewHead.style.visibility = source ? "visible" : "hidden";
    if (source) {
      const center = c.engine.center(source),
        end = c.toWorld(
          gesture?.kind === "connect" ? gesture.point : c.lastPoint,
        );
      const start = c.engine.attachment(source, G.angle(G.sub(end, center)));
      const hit = c.hitAt(end).object,
        target =
          hit && Model.canConnect(c.document, source, hit)
            ? c.engine.attachment(
                hit,
                G.angle(G.sub(center, c.engine.center(hit))),
              )
            : end;
      const validTarget = hit && Model.canConnect(c.document, source, hit);
      const curve = spacedCurve(
        Curves.bezier([start, G.mul(G.add(start, target), 0.5), target]),
        CONNECTION_GAP,
        {
          source: objectClearance(c.engine, source, false),
          target: validTarget
            ? objectClearance(c.engine, hit!, false)
            : undefined,
        },
      );
      elements.preview.setAttribute("d", curve.d);
      elements.previewHead?.setAttribute("d", arrowheadPath(curve, cam.z));
    }
  }
  if (elements.drop) {
    elements.drop.hidden = !gesture?.drop;
    if (gesture?.drop) {
      elements.drop.textContent = gesture.drop.label;
      elements.drop.style.left =
        G.clamp(gesture.point[0] - 90, 12, c.width - 200) + "px";
      elements.drop.style.top =
        G.clamp(gesture.point[1] - 68, 90, c.height - 80) + "px";
    }
  }
}
