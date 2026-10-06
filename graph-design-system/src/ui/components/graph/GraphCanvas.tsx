import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { CanvasPrimitives } from "../../../rendering/native/CanvasPrimitives";
import type { GlassBackdrop } from "../../primitives/GlassRefraction";
import { ARROWHEAD } from "../../../rendering/graph/arrowhead";
import { GRID } from "../../../rendering/graph/canvasGrid";
import { DottedContour } from "./DottedContour";
import { Model } from "../../../graph/runtime/graph-core.js";
import { GraphLabels } from "../../../rendering/graph/GraphLabels";
import {
  measureGraphLayout,
  presentGraph,
} from "../../../rendering/graph/GraphPresentation";
import { GraphController } from "../../../graph/GraphController";
import { paintGraphBackdrop } from "../../../rendering/graph/paintGraphBackdrop";
import type { Point } from "../../../graph/types";

function GraphCanvasImpl({
  controller: c,
  backdrop,
}: {
  controller: GraphController;
  backdrop?: GlassBackdrop;
}) {
  useSyncExternalStore(c.subscribe, c.getCanvasSnapshot, c.getCanvasSnapshot);
  const namespace = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gridId = "graph-grid-" + namespace;
  const labelIds = useRef(new Map<string, string>());
  const labelSequence = useRef(0);
  for (const id of labelIds.current.keys())
    if (!c.document.objects[id]) labelIds.current.delete(id);
  const labelId = (id: string) => {
    if (!labelIds.current.has(id))
      labelIds.current.set(
        id,
        "graph-label-" + namespace + "-" + labelSequence.current++,
      );
    return labelIds.current.get(id)!;
  };
  const root = useRef<HTMLDivElement>(null),
    world = useRef<HTMLDivElement>(null),
    svgWorld = useRef<SVGGElement>(null),
    contourWorld = useRef<SVGGElement>(null),
    gridPattern = useRef<SVGPatternElement>(null);
  const nodes = useRef(new Map<string, HTMLDivElement>());
  const nodeContours = useRef(new Map<string, SVGPathElement>());
  const groups = useRef(new Map<string, SVGGElement>());
  const primitives = useRef(new CanvasPrimitives());
  const labels = useRef<GraphLabels | null>(null);
  const labelLayer = () =>
    (labels.current ||= new GraphLabels(() => backdrop?.invalidate()));
  labelLayer();
  const labelWidths = useRef(new Map<string, number>());
  const edges = useRef(new Map<string, SVGGElement>());
  const box = useRef<SVGPathElement>(null),
    preview = useRef<SVGPathElement>(null),
    previewHead = useRef<SVGPathElement>(null),
    drop = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  const measuredRevision = useRef(-1);
  const elements = () => ({
    world: world.current,
    svgWorld: svgWorld.current,
    contourWorld: contourWorld.current,
    gridPattern: gridPattern.current,
    nodes: nodes.current,
    nodeContours: nodeContours.current,
    groups: groups.current,
    labelWidths: labelWidths.current,
    labels: labelLayer(),
    edges: edges.current,
    box: box.current,
    preview: preview.current,
    previewHead: previewHead.current,
    drop: drop.current,
  });
  const nodeObjects = Object.entries(c.document.objects).filter(
    ([, o]) => o.type === "node",
  );
  // Paint ancestors first so the deepest hull owns its free interior.
  const groupObjects = Object.entries(c.document.objects)
    .filter(([, o]) => o.type === "group")
    .sort(
      ([a], [b]) =>
        Model.chain(c.document, a).length - Model.chain(c.document, b).length,
    );
  const labelSignature = [...nodeObjects, ...groupObjects]
    .map(([id, object]) => id + ":" + object.label)
    .join("\0");
  useLayoutEffect(() => {
    measureGraphLayout(c, elements());
    if (!initialized.current) {
      c.resize(root.current!.clientWidth, root.current!.clientHeight, true);
      initialized.current = true;
      c.frame(0);
    }
    measuredRevision.current = c.documentRevision;
    presentGraph(c, elements(), performance.now(), 0);
  }, [c, labelSignature, c.documentRevision]);
  useEffect(() => {
    let frame = 0,
      previous = performance.now(),
      saveTime = previous;
    const draw = (now: number) => {
      const interval = now - previous;
      const dt = Math.min(0.05, interval / 1000);
      previous = now;
      c.profiler.record("frame.interval", interval);
      const renderStart = c.profiler.enabled ? performance.now() : 0;
      // A transaction can arrive before React commits the corresponding native labels.
      // Keep presenting the last committed DOM until its measured layout is ready.
      if (measuredRevision.current !== c.documentRevision) {
        frame = requestAnimationFrame(draw);
        return;
      }
      c.profiler.measure("simulation", () => c.frame(dt));
      const domStarted = c.profiler.enabled ? performance.now() : 0;
      labelLayer().enabled =
        !!backdrop &&
        root.current?.closest<HTMLElement>(".notebook-app")?.dataset
          .transparency !== "reduce" &&
        !matchMedia("(prefers-contrast: more)").matches;
      presentGraph(c, elements(), now, dt);
      if (now - saveTime > 2000) {
        c.save();
        saveTime = now;
      }
      if (c.profiler.enabled)
        c.profiler.record("canvas.dom", performance.now() - domStarted);
      const cam = c.camera;
      backdrop?.update(
        c.width,
        c.height,
        now,
        (ctx) => paintGraphBackdrop(ctx, c, elements(), primitives.current),
        () =>
          labels.current!.cache.revision +
          ":" +
          preview.current?.getAttribute("d") +
          ":" +
          preview.current?.style.visibility +
          ":" +
          box.current?.getAttribute("d") +
          ":" +
          box.current?.style.display +
          ":" +
          c.documentRevision +
          ":" +
          c.selected.join(",") +
          ":" +
          c.edges.join(",") +
          ":" +
          cam.x +
          ":" +
          cam.y +
          ":" +
          cam.z +
          ":" +
          Object.entries(c.document.layout.positions)
            .map(
              ([id, p]) => id + ":" + p[0].toFixed(1) + "," + p[1].toFixed(1),
            )
            .join(";") +
          ":" +
          [...c.paths.values()].map((p) => p.d).join(";") +
          ":" +
          [...c.visualScales]
            .map(([id, scale]) => id + ":" + scale.toFixed(4))
            .join(";") +
          ":" +
          (c.selected.length &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches
            ? Math.floor(now / 80)
            : 0),
      );
      if (c.profiler.enabled)
        c.profiler.record("frame.cpu", performance.now() - renderStart);
      frame = requestAnimationFrame(draw);
    };
    const refreshTypography = () => {
      labelLayer().invalidate();
      primitives.current.invalidate();
      measureGraphLayout(c, elements());
      backdrop?.invalidate();
    };
    document.fonts?.addEventListener("loadingdone", refreshTypography);
    const element = root.current!;
    let initial = !initialized.current;
    const resize = () => {
      if (
        !initial &&
        c.width === element.clientWidth &&
        c.height === element.clientHeight
      )
        return;
      c.resize(element.clientWidth, element.clientHeight, initial);
      initial = false;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    frame = requestAnimationFrame(draw);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const r = element.getBoundingClientRect();
      c.wheel(event.deltaX, event.deltaY, event.ctrlKey, event.shiftKey, [
        event.clientX - r.left,
        event.clientY - r.top,
      ]);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    const cancel = () => {
      c.cancelGesture();
    };
    window.addEventListener("blur", cancel);
    const save = () => c.save();
    window.addEventListener("pagehide", save);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", refreshTypography);
      element.removeEventListener("wheel", wheel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pagehide", save);
      c.cancelGesture();
      c.save();
      labels.current?.cache.dispose();
      labels.current = null;
    };
  }, [c, backdrop]);
  const point = (event: { clientX: number; clientY: number }): Point => {
    const r = root.current!.getBoundingClientRect();
    return [event.clientX - r.left, event.clientY - r.top];
  };
  return (
    <div
      ref={root}
      className={
        "graph-canvas" +
        (c.dragging ? " is-dragging" : "") +
        (c.spaceHeld ? " is-panning" : "")
      }
      aria-label="Graph canvas"
      tabIndex={0}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (![0, 1, 2].includes(e.button)) return;
        const p = point(e),
          target = e.target as Element,
          direct = target.closest<HTMLElement>("[data-object]"),
          edge = target.closest<HTMLElement>("[data-edge]"),
          handle = target.closest("[data-connect-handle]");
        const hit = direct
          ? { object: direct.dataset.object }
          : edge
            ? { edge: edge.dataset.edge }
            : c.hitAt(c.toWorld(p));
        e.preventDefault();
        root.current!.focus({ preventScroll: true });
        root.current!.setPointerCapture(e.pointerId);
        c.down(e, p, hit, !!handle);
      }}
      onPointerMove={(e) => c.move(e.pointerId, point(e))}
      onPointerUp={(e) => {
        c.up(e.pointerId, point(e));
        if (root.current?.hasPointerCapture(e.pointerId))
          root.current.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={() => c.cancelGesture()}
    >
      <svg className="graph-svg" aria-label="Connections and groups">
        <defs>
          <pattern
            id={gridId}
            ref={gridPattern}
            patternUnits="userSpaceOnUse"
            width="24"
            height="24"
          >
            <circle
              cx={GRID.radius}
              cy={GRID.radius}
              r={GRID.radius}
              fill={GRID.colour}
            />
          </pattern>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill={"url(#" + gridId + ")"}
          pointerEvents="none"
        />
        <g ref={svgWorld}>
          {groupObjects.map(([id, o]) => (
            <g
              key={id}
              ref={(element) => {
                if (element) groups.current.set(id, element);
                else groups.current.delete(id);
              }}
              data-object={id}
              tabIndex={0}
              role="button"
              aria-label={o.label ? o.label + " group" : "Unnamed group"}
              aria-pressed={c.selected.includes(id)}
              onFocus={() => c.select([id])}
              onClick={(e) => {
                if (e.detail === 0) {
                  if (c.connectionSource && c.connectionSource !== id) {
                    const source = c.connectionSource;
                    c.connectionSource = null;
                    c.connect(source, id);
                  } else c.select([id]);
                }
              }}
              className={
                "graph-group" + (c.selected.includes(id) ? " selected" : "")
              }
            >
              <path
                className="graph-group-hit"
                fill="transparent"
                stroke="none"
                pointerEvents="fill"
              />
              <DottedContour
                active={c.selected.includes(id)}
                className={"graph-group-fill" + (!o.parent ? " root" : "")}
              />
              <path className="graph-brackets" />
              <path
                className="graph-group-label-path"
                id={labelId(id)}
                fill="none"
                stroke="none"
              />
              <text className="graph-group-label">
                <textPath href={"#" + labelId(id)} textAnchor="middle">
                  {o.label}
                </textPath>
              </text>
            </g>
          ))}
          {Object.entries(c.document.edges).map(([id, edge]) => (
            <g
              key={id}
              data-edge={id}
              tabIndex={0}
              role="button"
              aria-label={
                (edge.label || "Connection") +
                " from " +
                c.document.objects[edge.source]?.label +
                " to " +
                c.document.objects[edge.target]?.label
              }
              aria-pressed={c.edges.includes(id)}
              onFocus={() => c.select([], [id])}
              onClick={(e) => {
                if (e.detail === 0) c.select([], [id]);
              }}
              ref={(e) => {
                if (e) edges.current.set(id, e);
                else edges.current.delete(id);
              }}
              className={
                "graph-connection" + (c.edges.includes(id) ? " selected" : "")
              }
            >
              <path className="graph-edge" />
              <path
                className="graph-arrowhead"
                data-arrowhead={id}
                strokeWidth={ARROWHEAD.strokeWidth}
                vectorEffect="non-scaling-stroke"
              />
              <path className="graph-edge-hit" />
              <text className="graph-edge-label" textAnchor="middle">
                {edge.label}
              </text>
            </g>
          ))}
          <path
            ref={preview}
            className="graph-connect-preview"
            visibility="hidden"
          />
          <path
            ref={previewHead}
            className="graph-arrowhead graph-preview-arrow"
            strokeWidth={ARROWHEAD.strokeWidth}
            vectorEffect="non-scaling-stroke"
            visibility="hidden"
          />
        </g>
      </svg>
      <div className="graph-world" ref={world}>
        {nodeObjects.map(([id, o]) => (
          <div
            key={id}
            ref={(e) => {
              if (e) nodes.current.set(id, e);
              else nodes.current.delete(id);
            }}
            data-node={id}
            className={
              "graph-node" +
              (c.selected.includes(id) ? " selected" : "") +
              (c.gesture?.held && c.gesture.hit.object === id ? " held" : "")
            }
          >
            <button
              className="graph-node-face"
              data-object={id}
              type="button"
              aria-label={o.label}
              aria-pressed={c.selected.includes(id)}
              onFocus={() => c.select([id])}
              onClick={(e) => {
                if (e.detail === 0) {
                  if (c.connectionSource && c.connectionSource !== id) {
                    const source = c.connectionSource;
                    c.connectionSource = null;
                    c.connect(source, id);
                  } else c.select([id]);
                }
              }}
            >
              <span className="graph-node-label">{o.label}</span>
              {o.content && (
                <span className="note-content-mark" aria-label="Has content" />
              )}
            </button>
          </div>
        ))}
      </div>
      <svg className="graph-svg graph-node-contours" aria-hidden="true">
        <g ref={contourWorld}>
          {nodeObjects.map(([id]) => (
            <DottedContour
              key={id}
              data-contour={id}
              active={c.selected.includes(id)}
              className="graph-node-outline"
              ref={(e) => {
                if (e) nodeContours.current.set(id, e);
                else nodeContours.current.delete(id);
              }}
            />
          ))}
        </g>
        <DottedContour active className="graph-marquee" ref={box} />
      </svg>
      <div className="drop-notice" ref={drop} hidden role="status" />
      {!Object.keys(c.document.objects).length && (
        <div className="canvas-empty">
          <div className="empty-symbol">
            <span />
            <span />
            <i />
          </div>
          <h2>A place for your thoughts.</h2>
          <p>Double tap anywhere to begin.</p>
        </div>
      )}
    </div>
  );
}

export const GraphCanvas = memo(GraphCanvasImpl);
