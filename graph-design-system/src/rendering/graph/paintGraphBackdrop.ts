import { CanvasPrimitives } from "../native/CanvasPrimitives";
import { paintCanvasGrid } from "./canvasGrid";
import { Model } from "../../graph/runtime/graph-core.js";
import type { GraphElements } from "./GraphPresentation";
import type { GraphController } from "../../graph/GraphController";
/** Translate native primitives into the shared shader source. Camera and pressed-object
 * transforms are identical to presentation; browser text tiles carry their native layout.
 */
export function paintGraphBackdrop(
  ctx: CanvasRenderingContext2D,
  c: GraphController,
  elements: GraphElements,
  primitives: CanvasPrimitives,
) {
  const { labels } = elements;
  if (!labels.cache.ready) return false;
  const cam = c.camera;
  paintCanvasGrid(ctx, c.width, c.height, cam);
  ctx.save();
  ctx.translate(cam.x, cam.y);
  ctx.scale(cam.z, cam.z);
  for (const [id, element] of elements.groups) {
    const center = c.engine.center(id),
      scale = c.visualScales.get(id) || 1;
    ctx.save();
    ctx.translate(...center);
    ctx.scale(scale, scale);
    ctx.translate(-center[0], -center[1]);
    primitives.paint(
      ctx,
      element.querySelector<SVGPathElement>(".graph-group-fill"),
      cam.z * scale,
    );
    primitives.paint(
      ctx,
      element.querySelector<SVGPathElement>(".graph-brackets"),
      cam.z * scale,
    );
    const label = labels.positions.get("g:" + id);
    if (c.document.objects[id].label && label)
      labels.paint(ctx, "g:" + id, ...label);
    ctx.restore();
  }
  for (const [id, element] of elements.edges) {
    if (!c.paths.get(id)?.d) continue;
    primitives.paint(
      ctx,
      element.querySelector<SVGPathElement>(".graph-edge"),
      cam.z,
    );
    primitives.paint(
      ctx,
      element.querySelector<SVGPathElement>(".graph-arrowhead"),
      cam.z,
    );
    const label = labels.positions.get("e:" + id);
    if (c.document.edges[id].label && label)
      labels.paint(ctx, "e:" + id, ...label);
  }
  primitives.paint(ctx, elements.preview, cam.z);
  primitives.paint(ctx, elements.previewHead, cam.z);
  for (const [id, element] of elements.nodes) {
    const p = Model.world(c.document, id),
      scale = c.visualScales.get(id) || 1;
    const face = element.querySelector<HTMLElement>(".graph-node-face")!,
      contour = elements.nodeContours.get(id);
    if (contour) {
      ctx.fillStyle = primitives.background(face);
      ctx.fill(primitives.geometry(contour));
    }
    ctx.save();
    ctx.translate(...p);
    ctx.scale(scale, scale);
    labels.paint(ctx, "n:" + id, 0, 0);
    ctx.restore();
  }
  // Native node contours are a separate top layer, above all faces and edges.
  for (const contour of elements.nodeContours.values())
    primitives.paint(ctx, contour, cam.z);
  ctx.restore();
  primitives.paint(ctx, elements.box, 1);
  return true;
}
