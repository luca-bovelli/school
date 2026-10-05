/*
 * ContextMenu.tsx — Context menu built on GlassContainer
 *
 * Visual-only component — triggering (right-click, long-press, etc.)
 * is handled externally. Use with FloatingPortal for positioning.
 *
 * Every row shares the same 44px target and 16px highlight radius.
 */

import { ChevronRight, type LucideIcon } from "lucide-react";
import { AnimatePresence, useIsPresent } from "motion/react";
import { useCallback, useRef, useState, type ReactNode } from "react";
import type { ColorKey } from "../design";
import { colors, radii, sizes, spacing } from "../design";
import { FloatingPortal } from "./FloatingPortal";
import { GlassCell, GlassContainer, GlassDivider } from "./GlassContainer";
import type { PillRadius } from "./hoverGeometry";

/* ── Constants ──────────────────────────────────────────────── */

const ROW_HEIGHT = 44;
const DEFAULT_WIDTH = 160;

/* ── Types ──────────────────────────────────────────────────── */

export interface MenuItem {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  color?: ColorKey;
  /** Right-side accessory: keyboard shortcut text, toggle, etc. */
  accessory?: ReactNode;
  /** Nested items shown in a pointer-intent-aware submenu. */
  submenu?: (MenuItem | MenuItem[])[];
}

export interface ContextMenuProps {
  /** Items or groups of items. Nested arrays add dividers between groups. */
  items: (MenuItem | MenuItem[])[];
  /** Menu width. Default: 160. Pass 'auto' to fit content. */
  width?: number | "auto";
  className?: string;
}

/* ── Helpers ────────────────────────────────────────────────── */

function normalizeGroups(items: (MenuItem | MenuItem[])[]): MenuItem[][] {
  const hasNested = items.some(Array.isArray);
  if (hasNested) {
    return items.map((item) => (Array.isArray(item) ? item : [item]));
  }
  return [items as MenuItem[]];
}

/** Calculate pill radius based on item position within the full menu. */
function pillRadiusFor(..._position: unknown[]): PillRadius {
  return { topLeft: 16, topRight: 16, bottomLeft: 16, bottomRight: 16 };
}

/* ── MenuRow ────────────────────────────────────────────────── */

function MenuRow({
  item,
  pillRadius,
  rowRef,
  onSubmenuOpen,
}: {
  item: MenuItem;
  pillRadius: PillRadius;
  rowRef?: (element: HTMLButtonElement | null) => void;
  onSubmenuOpen?: () => void;
}) {
  const {
    icon: Icon,
    label,
    onClick,
    disabled,
    color,
    accessory,
    submenu,
  } = item;
  const foreground = colors[color ?? "primary"];

  return (
    <GlassCell
      className="context-menu__row"
      role="menuitem"
      pillRadius={pillRadius}
      disabled={disabled}
      label={label}
      ariaHasPopup={submenu ? "menu" : undefined}
      elementRef={rowRef}
      style={{
        height: ROW_HEIGHT,
        paddingLeft: spacing.md,
        paddingRight: spacing.md,
        gap: spacing.sm,
      }}
      onClick={submenu ? onSubmenuOpen : onClick}
      onKeyDown={(event) => {
        if (!disabled && submenu && event.key === "ArrowRight") {
          event.preventDefault();
          onSubmenuOpen?.();
        }
      }}
      onMouseEnter={() => {
        if (submenu && matchMedia("(hover: hover) and (pointer: fine)").matches)
          onSubmenuOpen?.();
      }}
    >
      <Icon size={sizes.icon} color={foreground} strokeWidth={2} />
      <span
        className="context-menu__label"
        style={{ lineHeight: `${ROW_HEIGHT}px`, color: foreground }}
      >
        {label}
      </span>
      {accessory && (
        <span className="context-menu__accessory">{accessory}</span>
      )}
      {submenu && (
        <ChevronRight size={12} strokeWidth={2} style={{ opacity: 0.5 }} />
      )}
    </GlassCell>
  );
}

/* ── ContextMenu ────────────────────────────────────────────── */

export function ContextMenu({
  items,
  width = DEFAULT_WIDTH,
  className,
}: ContextMenuProps) {
  const present = useIsPresent();
  const groups = normalizeGroups(items);
  const totalGroups = groups.length;
  const [openSubmenuKey, setOpenSubmenuKey] = useState<string | null>(null);
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const registerRowRef = useCallback(
    (key: string) => (element: HTMLButtonElement | null) => {
      if (element) rowRefs.current.set(key, element);
      else rowRefs.current.delete(key);
    },
    [],
  );

  let submenuItems: (MenuItem | MenuItem[])[] | null = null;
  if (openSubmenuKey) {
    const [groupIndex, itemIndex] = openSubmenuKey.split("-").map(Number);
    submenuItems = groups[groupIndex]?.[itemIndex]?.submenu ?? null;
  }
  const submenuAnchor = openSubmenuKey
    ? rowRefs.current.get(openSubmenuKey)
    : null;

  return (
    <>
      <GlassContainer
        borderRadius={radii.xl}
        direction="column"
        className={`context-menu ${className ?? ""}`}
        role="menu"
      >
        <div className="glass-surface__content">
          {groups.map((group, gi) => (
            <div
              className="glass-surface__group"
              role="group"
              key={gi}
              style={{
                width: width === "auto" ? undefined : width,
                minWidth: width === "auto" ? 140 : undefined,
              }}
            >
              {gi > 0 && <GlassDivider direction="column" />}
              {group.map((item, ii) => {
                const key = `${gi}-${ii}`;
                return (
                  <MenuRow
                    key={key}
                    item={item}
                    pillRadius={pillRadiusFor(
                      ii,
                      group.length,
                      gi === 0,
                      gi === totalGroups - 1,
                    )}
                    rowRef={registerRowRef(key)}
                    onSubmenuOpen={() => setOpenSubmenuKey(key)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </GlassContainer>

      <AnimatePresence>
        {present && submenuAnchor && submenuItems && (
          <FloatingPortal
            key={openSubmenuKey}
            anchorEl={submenuAnchor}
            position="right"
            onClose={() => setOpenSubmenuKey(null)}
            dismissOnHoverExit
          >
            <ContextMenu items={submenuItems} width={width} />
          </FloatingPortal>
        )}
      </AnimatePresence>
    </>
  );
}
