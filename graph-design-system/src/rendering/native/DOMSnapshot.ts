import { rasterizeText } from "./NativeTextCache";

/** Freeze the browser's existing layout and styles; never lay out text independently. */
export function rasterizeElement(element: HTMLElement) {
  const bounds = element.getBoundingClientRect();
  const clone = element.cloneNode(true) as HTMLElement;
  const originals = [element, ...element.querySelectorAll<HTMLElement>("*")];
  const copies = [clone, ...clone.querySelectorAll<HTMLElement>("*")];
  originals.forEach((source, index) => {
    const target = copies[index],
      computed = getComputedStyle(source);
    for (const property of Array.from(computed))
      target.style.setProperty(property, computed.getPropertyValue(property));
    target.removeAttribute("contenteditable");
    target.removeAttribute("id");
    if (
      source instanceof HTMLInputElement &&
      target instanceof HTMLInputElement
    ) {
      target.toggleAttribute("checked", source.checked);
      target.setAttribute("value", source.value);
    }
  });
  clone.style.margin = "0";
  clone.style.width = `${bounds.width}px`;
  clone.style.height = `${bounds.height}px`;
  clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const object = document.createElementNS(svg.namespaceURI, "foreignObject");
  object.setAttribute("width", String(bounds.width));
  object.setAttribute("height", String(bounds.height));
  object.append(clone);
  svg.append(object);
  return rasterizeText(
    svg,
    { x: 0, y: 0, width: bounds.width, height: bounds.height },
    null,
  );
}
