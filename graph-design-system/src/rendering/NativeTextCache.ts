export interface TextTile<T = unknown> {
  image: HTMLImageElement;
  x: number;
  y: number;
  width: number;
  height: number;
  layout: T;
}
interface Capture<T> {
  key: string;
  identity: string;
  render: () => Promise<TextTile<T>>;
}
interface Entry<T> {
  ready?: { key: string; identity: string; tile: TextTile<T> };
  desired: Capture<T>;
  pending: boolean;
  error?: string;
}
/** Browser-rasterized text is cached independently of camera and object translation.
 * The last completed layout is shared by both adapters while a curved label changes shape.
 * Static and translated text reuse tiles; only content, style or curve-shape changes recapture.
 */
export class NativeTextCache<T = unknown> {
  private entries = new Map<string, Entry<T>>();
  private active = 0;
  private disposed = false;
  revision = 0;
  constructor(
    private changed: () => void = () => {},
    private concurrency = 3,
  ) {}
  request(
    id: string,
    key: string,
    identity: string,
    render: () => Promise<TextTile<T>>,
  ) {
    let entry = this.entries.get(id);
    if (!entry) {
      entry = { desired: { key, identity, render }, pending: false };
      this.entries.set(id, entry);
    } else {
      if (entry.desired.key !== key) entry.error = undefined;
      entry.desired = { key, identity, render };
    }
    if (entry.ready?.key !== key && !entry.pending && !entry.error)
      this.drain();
    return entry.ready?.identity === identity ? entry.ready.tile : undefined;
  }
  get(id: string) {
    const entry = this.entries.get(id);
    return entry?.ready?.identity === entry?.desired.identity
      ? entry?.ready?.tile
      : undefined;
  }
  get ready() {
    for (const entry of this.entries.values())
      if (entry.ready?.identity !== entry.desired.identity) return false;
    return true;
  }
  get errors() {
    return [...this.entries.values()].flatMap((e) =>
      e.error ? [e.error] : [],
    );
  }
  retain(ids: Set<string>) {
    for (const [id, entry] of this.entries)
      if (!ids.has(id)) {
        if (entry.ready) entry.ready.tile.image.src = "";
        this.entries.delete(id);
      }
  }
  private drain() {
    if (this.disposed) return;
    for (const [id, entry] of this.entries) {
      if (this.active >= this.concurrency) break;
      if (
        entry.pending ||
        entry.error ||
        entry.ready?.key === entry.desired.key
      )
        continue;
      const capture = entry.desired;
      entry.pending = true;
      this.active++;
      // Defer DOM reads until the current presentation has committed its geometry.
      Promise.resolve()
        .then(capture.render)
        .then((tile) => {
          if (
            this.disposed ||
            this.entries.get(id) !== entry ||
            entry.desired.identity !== capture.identity
          ) {
            tile.image.src = "";
            return;
          }
          if (entry.ready) entry.ready.tile.image.src = "";
          entry.ready = { key: capture.key, identity: capture.identity, tile };
          this.revision++;
          this.changed();
        })
        .catch((error) => {
          if (
            !this.disposed &&
            this.entries.get(id) === entry &&
            entry.desired.key === capture.key
          ) {
            entry.error = String(error);
            this.changed();
          }
        })
        .finally(() => {
          entry.pending = false;
          this.active--;
          this.drain();
        });
    }
  }
  invalidate() {
    this.retain(new Set());
    this.revision++;
    this.changed();
  }
  dispose() {
    this.disposed = true;
    for (const entry of this.entries.values())
      if (entry.ready) entry.ready.tile.image.src = "";
    this.entries.clear();
  }
}
/** Rasterize browser-owned SVG/HTML at device resolution; keep CSS coordinates in the scene. */
export async function rasterizeText<T>(
  svg: SVGSVGElement,
  bounds: { x: number; y: number; width: number; height: number },
  layout: T,
): Promise<TextTile<T>> {
  const ratio = Math.min(devicePixelRatio || 1, 3);
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg.setAttribute("width", String(Math.ceil(bounds.width * ratio)));
  svg.setAttribute("height", String(Math.ceil(bounds.height * ratio)));
  svg.setAttribute(
    "viewBox",
    [bounds.x, bounds.y, bounds.width, bounds.height].join(" "),
  );
  // SVG foreignObject must use a data URL to remain origin-clean in Chromium.
  const url =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(svg));
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(Error("Native label rasterization failed"));
    image.src = url;
  });
  return { image, ...bounds, layout };
}
