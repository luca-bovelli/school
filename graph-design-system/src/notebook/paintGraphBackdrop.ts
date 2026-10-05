import { Geometry as G, Model } from "./graph-core.js";
import type { NotebookController } from "./NotebookController";
import { ARROWHEAD, arrowheadPoints } from "./arrowhead";
import { strokeDottedContour } from "./DottedContour";
import { paintNodeLabel } from "./nodeLabelLayout";
import { paintCanvasGrid } from "./canvasGrid";
let family: string;

/** Paint the same live geometry into the app-owned refraction texture. */
export function paintGraphBackdrop(
  ctx: CanvasRenderingContext2D,
  c: NotebookController,
  nodes: Map<string, HTMLDivElement>,
) {
  family ||= getComputedStyle(
    document.querySelector(".notebook-app") || document.documentElement,
  ).fontFamily;
  const theme = getComputedStyle(document.documentElement);
  const colour = (token: string) => theme.getPropertyValue(token).trim();
  const cam = c.camera;
  paintCanvasGrid(ctx, c.width, c.height, cam);
  ctx.save();
  ctx.translate(cam.x, cam.y);
  ctx.scale(cam.z, cam.z);
  for (const [id, o] of Object.entries(c.document.objects)) {
    if (o.type !== "group") continue;
    const center = c.engine.center(id),
      scale = c.visualScales.get(id) || 1;
    ctx.save();
    ctx.translate(...center);
    ctx.scale(scale, scale);
    ctx.translate(-center[0], -center[1]);
    const poly = c.engine.polygon(id);
    ctx.beginPath();
    poly.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    ctx.closePath();
    if (!o.parent) {
      ctx.fillStyle = colour("--graph-group");
      ctx.fill();
    }
    const outline = document.querySelector<SVGPathElement>(
      '.graph-group[data-object="' + id + '"] .graph-contour',
    );
    strokeDottedContour(
      ctx,
      cam.z * scale,
      c.selected.includes(id),
      outline,
      c.selected.includes(id)
        ? colour("--graph-selected")
        : "rgba(255,255,255,.12)",
    );
    for (const b of c.engine.brackets.get(id) || []) {
      ctx.strokeStyle = colour("--muted");
      ctx.lineWidth = 1.75 / (cam.z * scale);
      ctx.lineJoin = "round";
      ctx.stroke(new Path2D(b.d));
    }
    const label = c.engine.label(id, o.label.length * 7.3);
    ctx.font = "500 13px " + family;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = c.selected.includes(id)
      ? colour("--graph-selected")
      : colour("--graph-label");
    ctx.fillText(o.label, label.center[0], label.center[1]);
    ctx.restore();
  }
  for (const [id, curve] of c.paths) {
    const e = c.document.edges[id];
    if (!e || !curve.d) continue;
    const selected = c.edges.includes(id);
    ctx.strokeStyle = selected
      ? colour("--graph-selected")
      : colour("--graph-edge");
    ctx.lineWidth = (selected ? 2 : 1.75) / cam.z;
    ctx.lineCap = "butt";
    ctx.stroke(new Path2D(curve.d));
    ctx.beginPath();
    arrowheadPoints(curve, cam.z).forEach((point, index) =>
      index ? ctx.lineTo(...point) : ctx.moveTo(...point),
    );
    ctx.lineWidth = ARROWHEAD.strokeWidth / cam.z;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    if (e.label) {
      const p = curve.at(0.5);
      ctx.font = "12px " + family;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#000";
      ctx.strokeText(e.label, p[0], p[1] - 7);
      ctx.fillStyle = colour("--secondary");
      ctx.fillText(e.label, p[0], p[1] - 7);
    }
  }
  for (const [id, element] of nodes) {
    const o = c.document.objects[id];
    if (!o) continue;
    const p = Model.world(c.document, id),
      selected = c.selected.includes(id),
      scale = c.visualScales.get(id) || 1;
    ctx.save();
    ctx.translate(...p);
    ctx.scale(scale, scale);
    ctx.beginPath();
    c.engine
      .polygon(id)
      .forEach((q, i) =>
        i
          ? ctx.lineTo(q[0] - p[0], q[1] - p[1])
          : ctx.moveTo(q[0] - p[0], q[1] - p[1]),
      );
    ctx.closePath();
    ctx.fillStyle = selected
      ? colour("--graph-node-hover")
      : colour("--graph-node");
    ctx.fill();
    if (selected)
      strokeDottedContour(
        ctx,
        cam.z * scale,
        true,
        document.querySelector<SVGPathElement>('[data-contour="' + id + '"]'),
        colour("--graph-selected"),
      );
    ctx.fillStyle = colour("--primary");
    paintNodeLabel(
      ctx,
      element.querySelector<HTMLElement>(".graph-node-face")!,
      cam.z,
      scale,
      colour("--muted"),
    );
    ctx.restore();
  }
  ctx.restore();
}
