import type { SVGProps, CSSProperties } from "react";
import { CONTOUR } from "../../../rendering/graph/dottedContour";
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
        } as CSSProperties
      }
    />
  );
}
