import { GlassBackdrop } from "../glass/GlassBackdrop";
import { NativeTextCache } from "./NativeTextCache";
import { rasterizeElement } from "./DOMSnapshot";

/** Native block snapshots supply a shader scene while editable HTML remains visible. */
export class ElementBackdrop {
  private cache = new NativeTextCache<null>(
    () => this.backdrop.invalidate(),
    3,
  );
  private ids = new WeakMap<HTMLElement, string>();
  private serial = 0;
  private revision = 0;
  private observer: MutationObserver;
  private resize: ResizeObserver;
  private frame = 0;
  constructor(
    private backdrop: GlassBackdrop,
    private root: HTMLElement,
    private content: HTMLElement,
    private viewport: HTMLElement,
  ) {
    const invalidate = () => {
      this.revision++;
      backdrop.invalidate();
    };
    this.observer = new MutationObserver(invalidate);
    this.observer.observe(content, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    this.resize = new ResizeObserver(invalidate);
    this.resize.observe(content);
    this.resize.observe(root);
    document.fonts.ready.then(invalidate);
    this.frame = requestAnimationFrame(this.draw);
  }
  private draw = (now: number) => {
    const root = this.root.getBoundingClientRect(),
      clip = this.viewport.getBoundingClientRect();
    const blocks = Array.from(this.content.children)
      .filter(
        (element): element is HTMLElement => element instanceof HTMLElement,
      )
      .map((element) => {
        let id = this.ids.get(element);
        if (!id) {
          id = `native-block-${++this.serial}`;
          this.ids.set(element, id);
        }
        return { element, id, bounds: element.getBoundingClientRect() };
      })
      .filter(
        ({ bounds }) =>
          bounds.height > 0 &&
          bounds.bottom >= clip.top &&
          bounds.top <= clip.bottom,
      );
    this.cache.retain(new Set(blocks.map((block) => block.id)));
    for (const { element, id, bounds } of blocks) {
      const key = `${this.revision}:${bounds.width}:${bounds.height}`;
      this.cache.request(id, key, key, () => rasterizeElement(element));
    }
    this.backdrop.update(
      root.width,
      root.height,
      now,
      (ctx) => {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, root.width, root.height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(clip.x - root.x, clip.y - root.y, clip.width, clip.height);
        ctx.clip();
        let ready = true;
        for (const { id, bounds } of blocks) {
          const tile = this.cache.get(id);
          if (tile)
            ctx.drawImage(
              tile.image,
              bounds.x - root.x,
              bounds.y - root.y,
              bounds.width,
              bounds.height,
            );
          else ready = false;
        }
        ctx.restore();
        return ready;
      },
      `${this.cache.revision}:${this.revision}:${this.viewport.scrollTop}:${this.viewport.scrollLeft}`,
    );
    this.frame = requestAnimationFrame(this.draw);
  };
  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.resize.disconnect();
    this.cache.dispose();
  }
}
