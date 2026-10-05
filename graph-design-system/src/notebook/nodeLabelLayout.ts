interface Line {
  text: string;
  x: number;
  y: number;
}
interface Layout {
  key: string;
  lines: Line[];
  mark?: [number, number];
}
const layouts = new WeakMap<HTMLElement, Layout>();
/** Read the browser's actual text layout; the shader backdrop must not wrap labels again. */
export function paintNodeLabel(
  ctx: CanvasRenderingContext2D,
  face: HTMLElement,
  zoom: number,
  scale: number,
  muted: string,
) {
  const label = face.querySelector<HTMLElement>(".graph-node-label");
  const text = label?.firstChild;
  if (!text || text.nodeType !== Node.TEXT_NODE) return;
  const style = getComputedStyle(face);
  ctx.font = [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
  if ("letterSpacing" in ctx) ctx.letterSpacing = style.letterSpacing;
  const key = [
    text.textContent,
    face.offsetWidth,
    face.offsetHeight,
    ctx.font,
    style.letterSpacing,
    !!face.querySelector(".note-content-mark"),
  ].join(":");
  let layout = layouts.get(face);
  if (!layout || layout.key !== key) {
    const rect = face.getBoundingClientRect(),
      factor = zoom * scale;
    const range = document.createRange(),
      content = text.textContent || "";
    const lines: Line[] = [];
    for (let i = 0; i < content.length;) {
      const length = (content.codePointAt(i) || 0) > 65535 ? 2 : 1;
      range.setStart(text, i);
      range.setEnd(text, i + length);
      const r = range.getBoundingClientRect();
      const x = (r.left - rect.left) / factor - face.offsetWidth / 2;
      const y =
        (r.top + r.height / 2 - rect.top) / factor - face.offsetHeight / 2;
      const previous = lines[lines.length - 1];
      if (previous && Math.abs(previous.y - y) < 0.5)
        previous.text += content.slice(i, i + length);
      else lines.push({ text: content.slice(i, i + length), x, y });
      i += length;
    }
    const mark = face
      .querySelector<HTMLElement>(".note-content-mark")
      ?.getBoundingClientRect();
    layout = {
      key,
      lines,
      mark: mark
        ? [
            (mark.left + mark.width / 2 - rect.left) / factor -
              face.offsetWidth / 2,
            (mark.top + mark.height / 2 - rect.top) / factor -
              face.offsetHeight / 2,
          ]
        : undefined,
    };
    layouts.set(face, layout);
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const metrics = ctx.measureText("Mg");
  const ascent =
    metrics.fontBoundingBoxAscent || parseFloat(style.fontSize) * 0.8;
  const descent =
    metrics.fontBoundingBoxDescent || parseFloat(style.fontSize) * 0.2;
  for (const line of layout.lines)
    ctx.fillText(line.text, line.x, line.y + (ascent - descent) / 2);
  if (layout.mark) {
    ctx.fillStyle = muted;
    ctx.beginPath();
    ctx.arc(...layout.mark, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}
