/*
 * GlassButton.tsx — icon buttons on one glass surface.
 *
 * Groups are data all the way through. The cells are the buttons, so there is
 * one element per icon rather than a wrapper, an overlay and a button.
 */

import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import type { ColorKey } from "../design";
import { colors, microTransition, sizes, spacing } from "../design";
import { FloatingPortal } from "./FloatingPortal";
import { GlassCell, GlassContainer, GlassDivider } from "./GlassContainer";

const CHEVRON = 12;

/**
 * Any glyph that accepts the props a cell passes. `LucideIcon` satisfies this,
 * and so does a plain component — ChatInput's square stop glyph is not an SVG
 * icon and previously needed a cast to pretend it was.
 */
export type IconComponent = ComponentType<{
  size?: number | string;
  strokeWidth?: number | string;
  className?: string;
  style?: CSSProperties;
}> & { displayName?: string };

export interface ButtonItem {
  icon: IconComponent;
  onPointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerMove?: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerUp?: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel?: (event: React.PointerEvent<HTMLElement>) => void;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  dropdown?: ButtonItem[] | true;
  dropdownPosition?: "above" | "below";
  color?: ColorKey;
  /** Accessible name. Required in practice — these controls are icon-only. */
  label?: string;
}

export interface GlassButtonProps {
  icon?: IconComponent;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  /** Accessible name for the single-icon form. */
  label?: string;
  items?: (ButtonItem | ButtonItem[])[];
  className?: string;
  tone?: "glass" | "accent" | "transparent";
  /** Names the group of controls, e.g. "Text style". */
  groupLabel?: string;
  /** Rendered inside the glass, above the cells — e.g. an overflow fade. */
  overlay?: ReactNode;
  /** Cell box size. The hero voice button is 64; everything else is 40. */
  size?: number;
  /** Applied to the cell row, not the shell. Scrolling belongs to content. */
  contentClassName?: string;
  contentRef?: Ref<HTMLDivElement>;
}

function normalizeGroups(props: GlassButtonProps): ButtonItem[][] {
  const { icon, onClick, disabled, active, label, items } = props;
  if (icon) return [[{ icon, onClick, disabled, active, label }]];
  if (!items || items.length === 0) return [];
  const hasNested = items.some(Array.isArray);
  if (hasNested) {
    return items.map((item) => (Array.isArray(item) ? item : [item]));
  }
  return [items as ButtonItem[]];
}

function CellContent({ item, isOpen }: { item: ButtonItem; isOpen: boolean }) {
  const { icon: Icon, dropdown, color } = item;
  const tint = color ? colors[color] : undefined;
  const glyph = (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={Icon.displayName ?? "icon"}
        className="glass-button__icon"
        initial={{ opacity: 0, scale: 0.7 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.7 }}
        transition={microTransition}
      >
        <Icon
          size={sizes.icon}
          style={tint ? { color: tint } : undefined}
          strokeWidth={2}
        />
      </motion.span>
    </AnimatePresence>
  );

  if (!dropdown) return glyph;
  return (
    <span className="glass-button__cell-content" style={{ gap: spacing.xs }}>
      {glyph}
      <motion.span
        className="glass-button__chevron"
        animate={{ rotate: isOpen ? -180 : 0 }}
        transition={{ duration: 0.12, ease: "easeOut" }}
      >
        <ChevronDown size={CHEVRON} strokeWidth={2} />
      </motion.span>
    </span>
  );
}

export function GlassButton(props: GlassButtonProps) {
  const {
    className,
    tone = "glass",
    groupLabel,
    size = 44,
    overlay,
    contentClassName,
    contentRef,
  } = props;
  const groups = normalizeGroups(props);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const cellRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const registerCellRef = useCallback(
    (key: string) => (element: HTMLButtonElement | null) => {
      if (element) cellRefs.current.set(key, element);
      else cellRefs.current.delete(key);
    },
    [],
  );

  const anchorEl = openDropdown ? cellRefs.current.get(openDropdown) : null;
  let dropdownItems: ButtonItem[] | null = null;
  let dropdownPosition: "above" | "below" = "above";
  if (openDropdown) {
    const [groupIndex, itemIndex] = openDropdown.split("-").map(Number);
    const item = groups[groupIndex!]?.[itemIndex!];
    if (item && Array.isArray(item.dropdown)) {
      dropdownItems = item.dropdown;
      dropdownPosition = item.dropdownPosition ?? "above";
    }
  }

  return (
    <>
      <GlassContainer
        direction="row"
        className={className}
        tone={tone}
        ariaLabel={groupLabel}
        overlay={overlay}
      >
        <div
          ref={contentRef}
          className={`glass-surface__content ${contentClassName ?? ""}`}
        >
          {groups.map((group, groupIndex) => (
            <span className="glass-surface__group" key={groupIndex}>
              {groupIndex > 0 && <GlassDivider direction="row" />}
              {group.map((item, itemIndex) => {
                const key = `${groupIndex}-${itemIndex}`;
                const isDropdownItems = Array.isArray(item.dropdown);
                const isOpen = openDropdown === key;
                return (
                  <GlassCell
                    key={key}
                    className="glass-button__cell"
                    pillRadius={size / 2}
                    disabled={item.disabled}
                    active={item.active}
                    label={item.label}
                    ariaPressed={item.active}
                    ariaHasPopup={isDropdownItems ? "menu" : undefined}
                    ariaExpanded={isDropdownItems ? isOpen : undefined}
                    elementRef={registerCellRef(key)}
                    style={{
                      width: item.dropdown ? size + CHEVRON + spacing.xs : size,
                      height: size,
                      borderRadius: size / 2,
                    }}
                    onClick={() => {
                      if (isDropdownItems) setOpenDropdown(key);
                      else item.onClick?.();
                    }}
                    onMouseEnter={() => {
                      if (
                        isDropdownItems &&
                        matchMedia("(hover: hover) and (pointer: fine)").matches
                      )
                        setOpenDropdown(key);
                    }}
                    onPointerDown={item.onPointerDown}
                    onPointerMove={item.onPointerMove}
                    onPointerCancel={item.onPointerCancel}
                    onPointerUp={(event) => {
                      item.onPointerUp?.(event);
                      if (isDropdownItems && event.pointerType !== "mouse") {
                        setOpenDropdown(key);
                      }
                    }}
                  >
                    <CellContent item={item} isOpen={isOpen} />
                  </GlassCell>
                );
              })}
            </span>
          ))}
        </div>
      </GlassContainer>

      <AnimatePresence>
        {openDropdown && anchorEl && dropdownItems && (
          <FloatingPortal
            key={openDropdown}
            anchorEl={anchorEl}
            position={dropdownPosition}
            onClose={() => setOpenDropdown(null)}
            dismissOnHoverExit
          >
            <GlassButton items={dropdownItems} />
          </FloatingPortal>
        )}
      </AnimatePresence>
    </>
  );
}
