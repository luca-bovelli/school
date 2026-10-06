import { useEffect, useRef, type RefObject } from "react";

interface Point {
  x: number;
  y: number;
}

function isInside(point: Point, rect: DOMRect) {
  return (
    point.x >= rect.left &&
    point.x <= rect.right &&
    point.y >= rect.top &&
    point.y <= rect.bottom
  );
}

function triangleContains(point: Point, a: Point, b: Point, c: Point) {
  const sign = (p1: Point, p2: Point, p3: Point) =>
    (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
  const d1 = sign(point, a, b);
  const d2 = sign(point, b, c);
  const d3 = sign(point, c, a);
  const hasNegative = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPositive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNegative && hasPositive);
}

function destinationEdge(anchor: DOMRect, floating: DOMRect): [Point, Point] {
  if (floating.top >= anchor.bottom) {
    return [
      { x: floating.left, y: floating.top },
      { x: floating.right, y: floating.top },
    ];
  }
  if (floating.bottom <= anchor.top) {
    return [
      { x: floating.left, y: floating.bottom },
      { x: floating.right, y: floating.bottom },
    ];
  }
  if (floating.left >= anchor.right) {
    return [
      { x: floating.left, y: floating.top },
      { x: floating.left, y: floating.bottom },
    ];
  }
  return [
    { x: floating.right, y: floating.top },
    { x: floating.right, y: floating.bottom },
  ];
}

export function useSafeHoverBridge(
  anchorElement: HTMLElement | null,
  floatingRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  enabled = true,
) {
  const originRef = useRef<Point | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!enabled || !anchorElement) return;

    const clearCloseTimer = () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    };
    const scheduleClose = (delay: number) => {
      clearCloseTimer();
      closeTimerRef.current = setTimeout(() => onCloseRef.current(), delay);
    };

    const handlePointerMove = (event: PointerEvent) => {
      const floatingElement = floatingRef.current;
      if (!floatingElement) return;
      const point = { x: event.clientX, y: event.clientY };
      const anchorRect = anchorElement.getBoundingClientRect();
      const floatingRect = floatingElement.getBoundingClientRect();

      if (isInside(point, anchorRect)) {
        originRef.current = point;
        clearCloseTimer();
        return;
      }
      if (isInside(point, floatingRect)) {
        originRef.current = null;
        clearCloseTimer();
        return;
      }

      const origin = originRef.current;
      if (origin) {
        const [edgeStart, edgeEnd] = destinationEdge(anchorRect, floatingRect);
        if (triangleContains(point, origin, edgeStart, edgeEnd)) {
          scheduleClose(520);
          return;
        }
      }
      scheduleClose(90);
    };

    document.addEventListener("pointermove", handlePointerMove, true);
    return () => {
      document.removeEventListener("pointermove", handlePointerMove, true);
      clearCloseTimer();
    };
  }, [anchorElement, enabled, floatingRef]);
}
