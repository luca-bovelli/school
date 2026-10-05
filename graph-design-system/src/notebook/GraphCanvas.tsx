import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { Geometry as G, Model, Curves } from "./graph-core.js";
import { NotebookController } from "./NotebookController";
import type { GlassBackdrop } from "../primitives/GlassRefraction";
import { paintGraphBackdrop } from "./paintGraphBackdrop";
import { CONNECTION_GAP, spacedCurve, objectClearance } from "./visualGeometry";
import { ARROWHEAD, arrowheadPath } from "./arrowhead";
import { DottedContour, updateDottedContour } from "./DottedContour";
import { GRID, gridMetrics } from "./canvasGrid";
import type { Point } from "./types";

export function GraphCanvas({
  controller: c,
  backdrop,
}: {
  controller: NotebookController;
  backdrop?: GlassBackdrop;
}) {
  useSyncExternalStore(c.subscribe, c.getSnapshot);
  const root = useRef<HTMLDivElement>(null),
    world = useRef<HTMLDivElement>(null),
    svgWorld = useRef<SVGGElement>(null),
    contourWorld = useRef<SVGGElement>(null),
    gridPattern = useRef<SVGPatternElement>(null);
  const nodes = useRef(new Map<string, HTMLDivElement>());
  const nodeContours = useRef(new Map<string, SVGPathElement>());
  const groups = useRef(new Map<string, SVGGElement>());
  const labelWidths = useRef(new Map<string, number>());
  const edges = useRef(new Map<string, SVGGElement>());
  const box = useRef<SVGPathElement>(null),
    preview = useRef<SVGPathElement>(null),
    previewHead = useRef<SVGPathElement>(null),
    drop = useRef<HTMLDivElement>(null);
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
  useLayoutEffect(() => {
    for (const [id, element] of nodes.current) {
      const face = element.querySelector<HTMLElement>(".graph-node-face")!;
      c.engine.sizes.set(id, [face.offsetWidth, face.offsetHeight]);
    }
    for (const [id, element] of groups.current) {
      const text = element.querySelector<SVGTextPathElement>("textPath");
      if (text) labelWidths.current.set(id, text.getComputedTextLength());
    }
    c.engine.rebuild();
  });
  useEffect(() => {
    let frame = 0,
      previous = performance.now(),
      saveTime = previous;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      c.frame(dt);
      const cam = c.camera;
      const pressed =
        c.gesture && ["pending", "drag"].includes(c.gesture.kind)
          ? c.gesture.hit.object
          : undefined;
      for (const id of Object.keys(c.document.objects)) {
        const value = c.visualScales.get(id) || 1,
          target = pressed === id && c.gesture?.button === 0 ? 1.035 : 1;
        const next = value + (target - value) * (1 - Math.exp(-dt * 28));
        c.visualScales.set(
          id,
          Math.abs(next - target) < 0.0001 ? target : next,
        );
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
        gridPattern.current?.setAttribute(key, String(value));
      contourWorld.current?.setAttribute(
        "transform",
        `translate(${cam.x} ${cam.y}) scale(${cam.z})`,
      );
      if (world.current)
        world.current.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`;
      svgWorld.current?.setAttribute(
        "transform",
        `translate(${cam.x} ${cam.y}) scale(${cam.z})`,
      );
      for (const [id, e] of nodes.current) {
        if (!c.document.objects[id]) continue;
        const p = Model.world(c.document, id);
        e.style.left = p[0] + "px";
        e.style.top = p[1] + "px";
        const scale = c.visualScales.get(id) || 1;
        e.style.transform = "translate(-50%, -50%) scale(" + scale + ")";
        const contour = nodeContours.current.get(id),
          poly = c.engine
            .polygon(id)
            .map((q) => G.add(p, G.mul(G.sub(q, p), scale)));
        contour?.setAttribute(
          "d",
          "M " + poly.map((p) => p.join(" ")).join(" L ") + " Z",
        );
        updateDottedContour(contour, poly, cam.z, now, c.selected.includes(id));
      }
      for (const [id, e] of groups.current) {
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
          length =
            labelWidths.current.get(id) ||
            c.document.objects[id].label.length * 7.3;
        const label = c.engine.label(id, length);
        e.querySelector(".graph-group-label-path")?.setAttribute(
          "d",
          "M " + label.points.map((p) => p.join(" ")).join(" L "),
        );
        text?.setAttribute("startOffset", label.offset + "%");
        e.classList.toggle("drop-target", c.gesture?.drop?.parent === id);
        e.classList.toggle(
          "drop-exit",
          !!c.gesture?.drop?.departing && c.gesture.parent === id,
        );
      }
      for (const [id, e] of edges.current) {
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
      }
      const gesture = c.gesture;
      if (box.current) {
        box.current.style.display = gesture?.kind === "box" ? "" : "none";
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
          box.current.setAttribute(
            "d",
            "M " + points.map((p) => p.join(" ")).join(" L ") + " Z",
          );
          updateDottedContour(box.current, points, 1, now, true);
        }
      }
      if (preview.current) {
        const source =
          gesture?.kind === "connect" ? gesture.source : c.connectionSource;
        preview.current.style.visibility = source ? "visible" : "hidden";
        if (previewHead.current)
          previewHead.current.style.visibility = source ? "visible" : "hidden";
        if (source) {
          const center = c.engine.center(source),
            end = c.toWorld(
              gesture?.kind === "connect" ? gesture.point : c.lastPoint,
            );
          const start = c.engine.attachment(
            source,
            G.angle(G.sub(end, center)),
          );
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
          preview.current.setAttribute("d", curve.d);
          previewHead.current?.setAttribute("d", arrowheadPath(curve, cam.z));
        }
      }
      if (drop.current) {
        drop.current.hidden = !gesture?.drop;
        if (gesture?.drop) {
          drop.current.textContent = gesture.drop.label;
          drop.current.style.left =
            G.clamp(gesture.point[0] - 90, 12, c.width - 200) + "px";
          drop.current.style.top =
            G.clamp(gesture.point[1] - 68, 90, c.height - 80) + "px";
        }
      }
      if (now - saveTime > 2000) {
        c.save();
        saveTime = now;
      }
      backdrop?.update(
        c.width,
        c.height,
        now,
        (ctx) => paintGraphBackdrop(ctx, c, nodes.current),
        JSON.stringify(c.document.objects) +
          ":" +
          JSON.stringify(c.document.edges) +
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
      frame = requestAnimationFrame(draw);
    };
    const element = root.current!;
    let initial = true;
    const resize = () => {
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
      element.removeEventListener("wheel", wheel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pagehide", save);
      c.cancelGesture();
      c.save();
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
            id="graph-dot-grid"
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
          fill="url(#graph-dot-grid)"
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
                id={"group-label-" + id}
                fill="none"
                stroke="none"
              />
              <text className="graph-group-label">
                <textPath href={"#group-label-" + id} textAnchor="middle">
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
