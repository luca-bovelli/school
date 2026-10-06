import {
  NativeTextCache,
  rasterizeText,
  type TextTile,
} from "../native/NativeTextCache";
import type { Point } from "../../graph/types";
const NS = "http://www.w3.org/2000/svg";
let pathSequence = 0;
const node = (name: string) => document.createElementNS(NS, name);
const HTML_STYLE = [
  "display",
  "box-sizing",
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-style",
  "border-color",
  "border-radius",
  "background-color",
  "color",
  "opacity",
  "flex",
  "flex-direction",
  "flex-wrap",
  "align-items",
  "justify-content",
  "gap",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "font-stretch",
  "font-variant",
  "font-variation-settings",
  "font-feature-settings",
  "font-kerning",
  "letter-spacing",
  "word-spacing",
  "line-height",
  "text-align",
  "text-decoration",
  "text-transform",
  "white-space",
  "overflow-wrap",
  "word-break",
  "hyphens",
  "direction",
  "unicode-bidi",
  "-webkit-text-size-adjust",
];
const TEXT_STYLE = [
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "font-stretch",
  "font-variant",
  "font-feature-settings",
  "font-kerning",
  "letter-spacing",
  "word-spacing",
  "direction",
  "unicode-bidi",
  "text-anchor",
  "dominant-baseline",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linejoin",
  "paint-order",
];
function inlineStyle(source: Element, clone: Element, properties?: string[]) {
  const style = getComputedStyle(source);
  for (const property of properties || Array.from(style))
    (clone as HTMLElement | SVGElement).style.setProperty(
      property,
      style.getPropertyValue(property),
    );
}
export interface LabelLayout {
  path?: Point[];
  offset?: number;
}
/** Labels are laid out once by the browser. Bitmap tiles and live SVG share that exact layout. */
export class GraphLabels {
  readonly cache: NativeTextCache<LabelLayout>;
  readonly positions = new Map<string, Point>();
  private styleKeys = new WeakMap<
    Element,
    { identity: string; style: string }
  >();
  constructor(changed: () => void) {
    this.cache = new NativeTextCache(changed, 8);
  }
  private active = true;
  set enabled(value: boolean) {
    if (this.active !== value) {
      this.active = value;
      this.cache.invalidate();
    }
  }
  private style(element: Element, identity: string) {
    const cached = this.styleKeys.get(element);
    if (cached?.identity === identity) return cached.style;
    const computed = getComputedStyle(element);
    const value = TEXT_STYLE.map((p) => computed.getPropertyValue(p)).join(";");
    this.styleKeys.set(element, { identity, style: value });
    return value;
  }
  node(id: string, face: HTMLElement, identity: string, size: Point) {
    if (!this.active) return;
    const [width, height] = size;
    const key =
      identity + ":" + width + ":" + height + ":" + this.style(face, identity);
    this.cache.request("n:" + id, key, key, async () => {
      const clone = face.cloneNode(true) as HTMLElement;
      inlineStyle(face, clone, HTML_STYLE);
      const sources = face.querySelectorAll("*"),
        copies = clone.querySelectorAll("*");
      sources.forEach((source, i) =>
        inlineStyle(source, copies[i], HTML_STYLE),
      );
      Object.assign(clone.style, {
        position: "static",
        left: "auto",
        top: "auto",
        margin: "0",
        width: width + "px",
        height: height + "px",
        minWidth: "0",
        maxWidth: "none",
        minHeight: "0",
        transform: "none",
        background: "transparent",
        borderColor: "transparent",
        borderRadius: "0",
        clipPath: "none",
        boxShadow: "none",
        filter: "none",
        outline: "none",
        opacity: "1",
      });
      clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
      const svg = node("svg") as SVGSVGElement,
        foreign = node("foreignObject");
      foreign.setAttribute("x", "0");
      foreign.setAttribute("y", "0");
      foreign.setAttribute("width", String(width));
      foreign.setAttribute("height", String(height));
      foreign.append(clone);
      svg.append(foreign);
      const tile = await rasterizeText(svg, { x: 0, y: 0, width, height }, {});
      return { ...tile, x: -width / 2, y: -height / 2 };
    });
  }
  group(
    id: string,
    element: SVGGElement,
    points: Point[],
    center: Point,
    offset: number,
    identity: string,
  ) {
    const text = element.querySelector<SVGTextElement>("text")!;
    const relative = points.map(
      (p) =>
        [
          Math.round((p[0] - center[0]) * 1024) / 1024,
          Math.round((p[1] - center[1]) * 1024) / 1024,
        ] as Point,
    );
    offset = Math.round(offset * 1000000) / 1000000;
    if (!this.active) return { path: relative, offset };
    const contentKey = identity + ":" + this.style(text, identity);
    const key =
      contentKey +
      ":" +
      relative.map((p) => p.join(",")).join(";") +
      ":" +
      offset;
    const tile = this.cache.request("g:" + id, key, contentKey, async () => {
      // Measure the same standalone native SVG that is stored as the shared layout.
      const svg = node("svg") as SVGSVGElement,
        path = node("path");
      path.id = "graph-raster-label-" + ++pathSequence;
      path.setAttribute(
        "d",
        "M " + relative.map((p) => p.join(" ")).join(" L "),
      );
      const clone = text.cloneNode(true) as SVGTextElement;
      inlineStyle(text, clone, TEXT_STYLE);
      const textPath = clone.querySelector("textPath")!;
      textPath.setAttribute("href", "#" + path.id);
      textPath.setAttribute("startOffset", offset + "%");
      const defs = node("defs");
      defs.append(path);
      svg.append(defs, clone);
      // Hidden measurement uses no application layout or viewport geometry.
      Object.assign(svg.style, {
        position: "fixed",
        left: "0",
        top: "0",
        visibility: "hidden",
        pointerEvents: "none",
        overflow: "visible",
      });
      document.body.append(svg);
      const b = clone.getBBox();
      svg.remove();
      svg.removeAttribute("style");
      const pad = parseFloat(getComputedStyle(text).strokeWidth) / 2 + 2;
      return rasterizeText(
        svg,
        {
          x: b.x - pad,
          y: b.y - pad,
          width: Math.max(1, b.width + 2 * pad),
          height: Math.max(1, b.height + 2 * pad),
        },
        { path: relative, offset },
      );
    });
    return tile?.layout || { path: relative, offset };
  }
  edge(id: string, element: SVGGElement, identity: string) {
    if (!this.active) return;
    const text = element.querySelector<SVGTextElement>("text")!;
    const key = identity + ":" + this.style(text, identity);
    this.cache.request("e:" + id, key, key, async () => {
      const svg = node("svg") as SVGSVGElement,
        clone = text.cloneNode(true) as SVGTextElement;
      inlineStyle(text, clone, TEXT_STYLE);
      clone.setAttribute("x", "0");
      clone.setAttribute("y", "0");
      svg.append(clone);
      const b = text.getBBox(),
        x = Number(text.getAttribute("x")),
        y = Number(text.getAttribute("y"));
      const pad = parseFloat(getComputedStyle(text).strokeWidth) / 2 + 2;
      return rasterizeText(
        svg,
        {
          x: b.x - x - pad,
          y: b.y - y - pad,
          width: Math.max(1, b.width + 2 * pad),
          height: Math.max(1, b.height + 2 * pad),
        },
        {},
      );
    });
  }
  retain(ids: Set<string>) {
    this.cache.retain(ids);
    for (const id of this.positions.keys())
      if (!ids.has(id)) this.positions.delete(id);
  }
  invalidate() {
    this.styleKeys = new WeakMap();
    this.cache.invalidate();
  }
  paint(ctx: CanvasRenderingContext2D, id: string, x: number, y: number) {
    const tile = this.cache.get(id);
    if (tile) paintLabelTile(ctx, tile, x, y);
    return !!tile;
  }
}
export function paintLabelTile(
  ctx: CanvasRenderingContext2D,
  tile: TextTile,
  x: number,
  y: number,
) {
  ctx.drawImage(tile.image, x + tile.x, y + tile.y, tile.width, tile.height);
}
