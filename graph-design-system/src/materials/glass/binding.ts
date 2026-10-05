/** CSS opt-in. Existing Co-Student material classes remain compatible. */
export const GLASS_SELECTOR =
  '.glass-material, [data-material="glass"], .material-glass, .material-glass-active';

interface MaterialRenderer {
  register(canvas: HTMLCanvasElement): () => void;
  invalidate(): void;
}
interface Attachment {
  canvas: HTMLCanvasElement;
  unregister(): void;
  previousPosition: string;
  changedPosition: boolean;
}

/**
 * Bind declarative CSS elements to the shared renderer. Explicit React canvases are left in place.
 * A single observer handles portals, newly inserted elements, and removal; it creates no GPU contexts.
 */
export function attachGlassMaterials(
  renderer: MaterialRenderer,
  root: Document | HTMLElement = document,
) {
  const attached = new Map<HTMLElement, Attachment>();
  let queued = false;
  let disposed = false;
  const detach = (host: HTMLElement, attachment: Attachment) => {
    attachment.unregister();
    host.removeAttribute("data-refracted");
    attachment.canvas.remove();
    if (attachment.changedPosition && host.style.position === "relative")
      host.style.position = attachment.previousPosition;
    attached.delete(host);
  };
  const scan = () => {
    queued = false;
    if (disposed) return;
    for (const [host, attachment] of attached)
      if (
        !host.isConnected ||
        attachment.canvas.parentElement !== host ||
        !root.contains(host) ||
        !host.matches(GLASS_SELECTOR)
      )
        detach(host, attachment);
    const hosts = [...root.querySelectorAll<HTMLElement>(GLASS_SELECTOR)];
    if (root instanceof HTMLElement && root.matches(GLASS_SELECTOR))
      hosts.unshift(root);
    for (const host of hosts) {
      if (attached.has(host)) continue;
      if (
        [...host.children].some((child) =>
          child.matches("canvas.glass-refraction"),
        )
      )
        continue;
      const canvas = document.createElement("canvas");
      canvas.className = "glass-refraction";
      canvas.setAttribute("aria-hidden", "true");
      canvas.dataset.glassRenderer = "webgl";
      const previousPosition = host.style.position;
      const changedPosition = getComputedStyle(host).position === "static";
      if (changedPosition) host.style.position = "relative";
      host.prepend(canvas);
      attached.set(host, {
        canvas,
        unregister: renderer.register(canvas),
        previousPosition,
        changedPosition,
      });
    }
    renderer.invalidate();
  };
  const observer = new MutationObserver(() => {
    if (queued || disposed) return;
    queued = true;
    queueMicrotask(scan);
  });
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["class", "data-material"],
  });
  scan();
  return () => {
    disposed = true;
    observer.disconnect();
    for (const [host, attachment] of attached) detach(host, attachment);
  };
}
