import { squirclePoints } from "../../geometry/squircle";
function resolveRadius(value: string, width: number, height: number) {
  const parts = value.trim().split(" ");
  const resolve = (v: string, extent: number) =>
    v.endsWith("%") ? (parseFloat(v) * extent) / 100 : parseFloat(v);
  return Math.min(
    resolve(parts[0], width) || 0,
    resolve(parts[1] || parts[0], height) || 0,
    width / 2,
    height / 2,
  );
}
function radii(style: CSSStyleDeclaration, width: number, height: number) {
  return [
    style.borderTopRightRadius,
    style.borderBottomRightRadius,
    style.borderBottomLeftRadius,
    style.borderTopLeftRadius,
  ].map((value) => resolveRadius(value, width, height));
}
function polygon(width: number, height: number, corners: number[]) {
  const points: number[][] = [];
  corners.forEach((r, quadrant) => {
    const candidates =
      r > 0
        ? squirclePoints(width, height, r)
        : [
            [0, -height / 2],
            [width / 2, -height / 2],
            [width / 2, 0],
            [width / 2, height / 2],
            [0, height / 2],
            [-width / 2, height / 2],
            [-width / 2, 0],
            [-width / 2, -height / 2],
          ];
    for (const p of candidates) {
      const angle =
        (Math.atan2(p[1], p[0]) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
      if (Math.floor(angle / (Math.PI / 2)) === quadrant) points.push([...p]);
    }
  });
  points.sort(
    (a, b) =>
      ((Math.atan2(a[1], a[0]) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2)) -
      ((Math.atan2(b[1], b[0]) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2)),
  );
  return (
    "polygon(" +
    points
      .map(
        ([x, y]) =>
          (x + width / 2).toFixed(3) +
          "px " +
          (y + height / 2).toFixed(3) +
          "px",
      )
      .join(",") +
    ")"
  );
}
/** Apply the glass silhouette equation to CSS rounded boxes; observers handle inserted and resized UI. */
export function attachSquircleShapes(root: HTMLElement) {
  const bound = new Map<HTMLElement, { clip: string; key: string }>();
  let queued = false,
    disposed = false;
  const update = (host: HTMLElement) => {
    const width = host.offsetWidth,
      height = host.offsetHeight;
    if (!width || !height) return;
    const style = getComputedStyle(host),
      corners = radii(style, width, height),
      entry = bound.get(host);
    if (!entry) return;
    const key = [width, height, ...corners].join(":");
    if (entry.key === key) return;
    entry.key = key;
    const path = polygon(width, height, corners);
    host.style.setProperty("--squircle-path", path);
    // Surface containers share their silhouette with a child, leaving shadows and backdrops unmasked.
    if (!host.hasAttribute("data-squircle-container"))
      host.style.clipPath = path;
    host.dataset.squircle = "true";
    for (const pseudo of ["before", "after"]) {
      const ps = getComputedStyle(host, "::" + pseudo);
      if (ps.content === "none" || ps.content === "normal") continue;
      const left = parseFloat(ps.left) || 0,
        right = parseFloat(ps.right) || 0,
        top = parseFloat(ps.top) || 0,
        bottom = parseFloat(ps.bottom) || 0;
      const w = width - left - right,
        h = height - top - bottom;
      if (w > 0 && h > 0)
        host.style.setProperty(
          "--squircle-" + pseudo,
          polygon(w, h, radii(ps, w, h)),
        );
    }
  };
  const resize = new ResizeObserver((entries) =>
    entries.forEach((e) => update(e.target as HTMLElement)),
  );
  const scan = () => {
    queued = false;
    if (disposed) return;
    for (const [host, entry] of bound)
      if (!root.contains(host)) {
        resize.unobserve(host);
        host.style.clipPath = entry.clip;
        host.removeAttribute("data-squircle");
        bound.delete(host);
      }
    for (const host of root.querySelectorAll<HTMLElement>("*")) {
      if (
        !(host instanceof HTMLElement) ||
        // Editable document DOM belongs to its editor. Styling its decoration spans
        // imperatively causes the editor and shape observer to repeatedly repair each other.
        host.closest('[contenteditable="true"]') ||
        host.matches(
          "canvas,.sheet-panel,.sheet-header,.sheet-surface,.sheet-surface__fill,.notebook-menu",
        )
      )
        continue;
      if (bound.has(host)) {
        update(host);
        continue;
      }
      const style = getComputedStyle(host);
      if (parseFloat(style.borderTopLeftRadius) <= 0) continue;
      bound.set(host, { clip: host.style.clipPath, key: "" });
      resize.observe(host);
      update(host);
    }
  };
  const mutations = new MutationObserver(() => {
    if (!queued) {
      queued = true;
      queueMicrotask(scan);
    }
  });
  mutations.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class"],
  });
  const responsive = () => bound.forEach((_, host) => update(host));
  window.addEventListener("resize", responsive);
  scan();
  return () => {
    window.removeEventListener("resize", responsive);
    disposed = true;
    resize.disconnect();
    mutations.disconnect();
    for (const [host, entry] of bound) {
      host.style.clipPath = entry.clip;
      host.removeAttribute("data-squircle");
      host.style.removeProperty("--squircle-path");
      host.style.removeProperty("--squircle-before");
      host.style.removeProperty("--squircle-after");
    }
  };
}
