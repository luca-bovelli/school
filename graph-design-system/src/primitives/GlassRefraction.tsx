import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  GlassBackdrop,
  type GlassTargetKind,
} from "../materials/glass/GlassBackdrop";
import { attachGlassMaterials } from "../materials/glass/binding";

export { GlassBackdrop } from "../materials/glass/GlassBackdrop";
const BackdropContext = createContext<GlassBackdrop | null>(null);

/** One scene adapter per app. Every CSS glass material in the document shares this renderer. */
export function GlassBackdropProvider({
  backdrop,
  children,
}: {
  backdrop: GlassBackdrop;
  children: ReactNode;
}) {
  useEffect(() => attachGlassMaterials(backdrop), [backdrop]);
  return (
    <BackdropContext.Provider value={backdrop}>
      {children}
    </BackdropContext.Provider>
  );
}

/** Explicit canvas binding, retained for existing primitives and the progressive modal backdrop. */
export function GlassRefraction({
  kind = "glass",
}: {
  kind?: GlassTargetKind;
}) {
  const backdrop = useContext(BackdropContext),
    ref = useRef<HTMLCanvasElement>(null);
  useEffect(
    () =>
      backdrop && ref.current
        ? backdrop.register(ref.current, kind)
        : undefined,
    [backdrop, kind],
  );
  return backdrop ? (
    <canvas
      ref={ref}
      className={
        kind === "modal" ? "modal-shader-background" : "glass-refraction"
      }
      data-glass-renderer="webgl"
      aria-hidden="true"
    />
  ) : null;
}
