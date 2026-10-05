import { colors, heights, radii, spacing, type ColorKey } from "../design";
import { GlassCell, GlassContainer } from "./GlassContainer";

export interface GlassTextButtonProps {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  color?: ColorKey;
  className?: string;
  tone?: "glass" | "accent" | "transparent";
  active?: boolean;
}

/** Text variant of GlassButton, built from the identical glass/hover stack. */
export function GlassTextButton({
  label,
  onClick,
  disabled = false,
  color = "primary",
  className,
  tone = "glass",
  active = false,
}: GlassTextButtonProps) {
  return (
    <GlassContainer
      direction="row"
      className={`glass-text-button ${className ?? ""}`}
      tone={tone}
      ariaLabel={label}
    >
      <div className="glass-surface__content">
        <GlassCell
          className="glass-text-button__cell"
          pillRadius={radii.lg}
          disabled={disabled}
          active={active}
          label={label}
          onClick={onClick}
          style={{
            height: heights.lg,
            paddingInline: spacing.lg,
            color: colors[color],
          }}
        >
          {label}
        </GlassCell>
      </div>
    </GlassContainer>
  );
}
