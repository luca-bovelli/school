import { useState, useRef, useCallback } from 'react'

export interface PillRadius {
  topLeft: number
  topRight: number
  bottomLeft: number
  bottomRight: number
}

export type ResolvablePillRadius = number | PillRadius

export interface HoverState {
  left: number
  top: number
  width: number
  height: number
  borderRadius: string
}

export function useHoverPill() {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [hoverState, setHoverState] = useState<HoverState | null>(null)

  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const itemRadii = useRef<Map<string, ResolvablePillRadius>>(new Map())

  const registerItem = useCallback(
    (
      key: string,
      el: HTMLDivElement | null,
      pillRadius: ResolvablePillRadius = 9999,
    ) => {
      if (el) {
        itemRefs.current.set(key, el)
        itemRadii.current.set(key, pillRadius)
      } else {
        itemRefs.current.delete(key)
        itemRadii.current.delete(key)
      }
    },
    [],
  )

  const resolveBorderRadius = (r: ResolvablePillRadius): string => {
    if (typeof r === 'number') return `${r}px`
    return `${r.topLeft}px ${r.topRight}px ${r.bottomRight}px ${r.bottomLeft}px`
  }

  const handleItemHover = useCallback((key: string) => {
    const el = itemRefs.current.get(key)
    if (!el) return
    const pr = itemRadii.current.get(key) ?? 9999
    setHoveredKey(key)
    setHoverState({
      left: el.offsetLeft,
      top: el.offsetTop,
      width: el.offsetWidth,
      height: el.offsetHeight,
      borderRadius: resolveBorderRadius(pr),
    })
  }, [])

  const handleMouseLeave = useCallback(() => {
    setHoveredKey(null)
    setHoverState(null)
  }, [])

  return {
    hoveredKey,
    hoverState,
    registerItem,
    handleItemHover,
    handleMouseLeave,
    resolveBorderRadius,
    itemRefs,
    itemRadii,
  }
}

