import { GLASS_PRESET } from "./preset";

export interface GlassGeometry {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
  lightingBrightness: number;
}

/** Read the rendered CSS box, including transforms. The material uses one uniform circular radius. */
export function measureGlassGeometry(element: HTMLElement): GlassGeometry {
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const parts = style.borderTopLeftRadius.split(/\s+/);
  const scaleX = element.offsetWidth ? rect.width / element.offsetWidth : 1;
  const scaleY = element.offsetHeight ? rect.height / element.offsetHeight : 1;
  const resolve = (value: string, extent: number, scale: number) =>
    value.endsWith("%")
      ? (parseFloat(value) / 100) * extent
      : parseFloat(value) * scale;
  const rx = resolve(parts[0] || "0", rect.width, scaleX);
  const ry = resolve(parts[1] || parts[0] || "0", rect.height, scaleY);
  const brightness = parseFloat(
    style.getPropertyValue("--glass-lighting-brightness"),
  );
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    radius: Math.max(
      0,
      Math.min(
        Number.isFinite(rx) ? rx : 0,
        Number.isFinite(ry) ? ry : 0,
        rect.width / 2,
        rect.height / 2,
      ),
    ),
    lightingBrightness: Number.isFinite(brightness)
      ? Math.max(0, brightness)
      : GLASS_PRESET.lightingBrightness,
  };
}
