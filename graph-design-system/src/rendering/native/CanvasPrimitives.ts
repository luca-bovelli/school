interface PathStyle {
  fill: string;
  stroke: string;
  width: number;
  cap: CanvasLineCap;
  join: CanvasLineJoin;
  dash: number[];
  nonScaling: boolean;
  opacity: number;
}
/** SVG remains the geometry/style authority. This adapter translates its visual primitives,
 * without reimplementing selection colours, arrowheads, contours or bracket shapes.
 */
export class CanvasPrimitives {
  private paths = new WeakMap<SVGPathElement, { d: string; path: Path2D }>();
  private styles = new WeakMap<Element, { key: string; value: PathStyle }>();
  private backgrounds = new WeakMap<
    HTMLElement,
    { key: string; value: string }
  >();
  private key(element: Element) {
    return [
      element,
      element.parentElement,
      element.parentElement?.parentElement,
    ]
      .map((e) => e?.getAttribute("class") || "")
      .join(":");
  }
  background(element: HTMLElement) {
    const key = this.key(element),
      cached = this.backgrounds.get(element);
    if (cached?.key === key) return cached.value;
    const value = getComputedStyle(element).backgroundColor;
    this.backgrounds.set(element, { key, value });
    return value;
  }
  geometry(element: SVGPathElement) {
    const d = element.getAttribute("d") || "",
      cached = this.paths.get(element);
    if (cached?.d === d) return cached.path;
    const path = new Path2D(d);
    this.paths.set(element, { d, path });
    return path;
  }
  paint(
    ctx: CanvasRenderingContext2D,
    element: SVGPathElement | null | undefined,
    screenScale: number,
  ) {
    if (
      !element ||
      element.style.display === "none" ||
      (element.style.visibility || element.getAttribute("visibility")) ===
        "hidden"
    )
      return;
    const key = this.key(element),
      cached = this.styles.get(element);
    let style = cached?.key === key ? cached.value : undefined;
    if (!style) {
      const css = getComputedStyle(element);
      style = {
        fill: css.fill,
        stroke: css.stroke,
        width: parseFloat(css.strokeWidth),
        cap: css.strokeLinecap as CanvasLineCap,
        join: css.strokeLinejoin as CanvasLineJoin,
        dash:
          css.strokeDasharray === "none"
            ? []
            : css.strokeDasharray.split(/[, ]+/).map(parseFloat),
        nonScaling: css.vectorEffect === "non-scaling-stroke",
        opacity: parseFloat(css.opacity),
      };
      this.styles.set(element, { key, value: style });
    }
    const unit = style.nonScaling ? 1 / screenScale : 1,
      path = this.geometry(element);
    ctx.save();
    ctx.globalAlpha *= style.opacity;
    if (style.fill !== "none") {
      ctx.fillStyle = style.fill;
      ctx.fill(path);
    }
    if (style.stroke !== "none" && style.stroke !== "transparent") {
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = style.width * unit;
      ctx.lineCap = style.cap;
      ctx.lineJoin = style.join;
      const dot = element.style.getPropertyValue("--contour-dot"),
        gap = element.style.getPropertyValue("--contour-gap");
      ctx.setLineDash(
        (dot && gap ? [parseFloat(dot), parseFloat(gap)] : style.dash).map(
          (v) => v * unit,
        ),
      );
      ctx.lineDashOffset =
        (parseFloat(element.style.strokeDashoffset) || 0) * unit;
      ctx.stroke(path);
    }
    ctx.restore();
  }
  invalidate() {
    this.styles = new WeakMap();
    this.backgrounds = new WeakMap();
  }
}
