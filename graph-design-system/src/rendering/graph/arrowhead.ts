import { Geometry as G, type Curve } from "../../graph/runtime/graph-core.js";
export const ARROWHEAD = Object.freeze({
  length: 8,
  halfWidth: 4,
  strokeWidth: 1.4,
  tipInset: 0.7,
});
/** Geometry lives in graph units; line thickness does not resize the arrowhead. */
export function arrowheadPoints(curve: Curve, zoom = 1) {
  const tip = curve.at(1),
    tangent = G.unit(G.sub(tip, curve.at(0.999)));
  const normal: [number, number] = [-tangent[1], tangent[0]];
  const inset = ARROWHEAD.tipInset / zoom;
  const point = (back: number, side: number) =>
    G.add(tip, G.add(G.mul(tangent, -back), G.mul(normal, side)));
  return [
    point(ARROWHEAD.length + inset, -ARROWHEAD.halfWidth),
    point(inset, 0),
    point(ARROWHEAD.length + inset, ARROWHEAD.halfWidth),
  ];
}
export function arrowheadPath(curve: Curve, zoom = 1) {
  return curve.d
    ? "M " +
        arrowheadPoints(curve, zoom)
          .map((p) => p.join(" "))
          .join(" L ")
    : "";
}
