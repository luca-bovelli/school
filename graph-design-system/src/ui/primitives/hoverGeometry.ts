export interface PillRadius {
  topLeft: number;
  topRight: number;
  bottomLeft: number;
  bottomRight: number;
}

export type ResolvablePillRadius = number | PillRadius;

export interface HoverState {
  left: number;
  top: number;
  width: number;
  height: number;
  borderRadius: string;
}
