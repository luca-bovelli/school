/** Untransformed CSS border box, retaining fractions that offsetWidth/Height round away.
 * Rounding a text container by even a fraction of a pixel can change its line breaks.
 */
export function layoutBox(element: HTMLElement): [number, number] {
  const style = getComputedStyle(element);
  const size = (axis: "width" | "height", sides: string[]) => {
    const value = parseFloat(style[axis]);
    if (!Number.isFinite(value))
      return axis === "width" ? element.offsetWidth : element.offsetHeight;
    return style.boxSizing === "border-box"
      ? value
      : value +
          sides.reduce(
            (sum, side) =>
              sum +
              (parseFloat(style.getPropertyValue("padding-" + side)) || 0) +
              (parseFloat(
                style.getPropertyValue("border-" + side + "-width"),
              ) || 0),
            0,
          );
  };
  return [size("width", ["left", "right"]), size("height", ["top", "bottom"])];
}
