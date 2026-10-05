import type { SVGProps } from "react";
/** One screen-space dotted contour for nodes, groups and the refraction scene painter. */
export const CONTOUR = Object.freeze({
  dot: 1,
  gap: 5,
  idleWidth: 1,
  selectedWidth: 2.25,
  speed: 10,
});
export function DottedContour({
  active = false,
  className = "",
  ...props
}: SVGProps<SVGPathElement> & { active?: boolean }) {
  return (
    <path
      {...props}
      className={"graph-contour " + className + (active ? " active" : "")}
      vectorEffect="non-scaling-stroke"
      style={
        {
          "--contour-dot": CONTOUR.dot,
          "--contour-gap": CONTOUR.gap,
          "--contour-width": active ? CONTOUR.selectedWidth : CONTOUR.idleWidth,
        } as React.CSSProperties
      }
    />
  );
}
/** An integral number of periods closes the loop without a truncated seam. */
export function contourPattern(perimeter: number) {
  const count = Math.max(
    1,
    Math.round(perimeter / (CONTOUR.dot + CONTOUR.gap)),
  );
  const period = perimeter / count;
  return {
    count,
    period,
    dot: Math.min(CONTOUR.dot, period * 0.5),
    gap: Math.max(0, period - CONTOUR.dot),
  };
}
const clocks = new WeakMap<
  SVGPathElement,
  { time: number; phase: number; active: boolean }
>();
/** DOM and texture painter share this screen-space phase, including the marquee. */
export function updateDottedContour(
  element: SVGPathElement | null | undefined,
  points: readonly (readonly number[])[],
  zoom: number,
  now: number,
  active: boolean,
) {
  if (!element || points.length < 2) return;
  const perimeter =
    points.reduce((length, p, i) => {
      const q = points[(i + 1) % points.length];
      return length + Math.hypot(q[0] - p[0], q[1] - p[1]);
    }, 0) * zoom;
  if (!perimeter) return;
  const pattern = contourPattern(perimeter);
  const clock = clocks.get(element) || { time: now, phase: 0, active: false };
  if (
    clock.active &&
    active &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    clock.phase += ((now - clock.time) / 1000) * CONTOUR.speed;
  clock.time = now;
  clock.active = active;
  clocks.set(element, clock);
  element.style.setProperty("--contour-dot", String(pattern.dot));
  element.style.setProperty("--contour-gap", String(pattern.gap));
  element.style.strokeDashoffset = String(-clock.phase % pattern.period);
  element.dataset.contourPeriod = String(pattern.period);
  element.dataset.contourCount = String(pattern.count);
}
export function strokeDottedContour(
  ctx: CanvasRenderingContext2D,
  zoom: number,
  active: boolean,
  element: SVGPathElement | null,
  colour: string,
) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = (active ? CONTOUR.selectedWidth : CONTOUR.idleWidth) / zoom;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const style = element ? getComputedStyle(element) : null;
  ctx.setLineDash([
    (parseFloat(style?.getPropertyValue("--contour-dot") || "") ||
      CONTOUR.dot) / zoom,
    (parseFloat(style?.getPropertyValue("--contour-gap") || "") ||
      CONTOUR.gap) / zoom,
  ]);
  ctx.lineDashOffset = style ? parseFloat(style.strokeDashoffset) / zoom : 0;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
}
