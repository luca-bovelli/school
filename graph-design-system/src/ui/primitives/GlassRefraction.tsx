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
  type ModalSurface,
} from "../../rendering/glass/GlassBackdrop";
import { attachGlassMaterials } from "../../rendering/glass/binding";

export { GlassBackdrop } from "../../rendering/glass/GlassBackdrop";
const UIRootContext = createContext<(() => HTMLElement | null) | undefined>(
  undefined,
);
export const useUIRoot = () => useContext(UIRootContext);
const BackdropContext = createContext<GlassBackdrop | null>(null);

/** One scene adapter per app. CSS glass materials within the supplied root share this renderer. */
export function GlassBackdropProvider({
  backdrop,
  children,
  root,
}: {
  backdrop: GlassBackdrop;
  children: ReactNode;
  root?: () => HTMLElement | null;
}) {
  useEffect(() => {
    const host = root?.();
    return host
      ? attachGlassMaterials(backdrop, host)
      : root
        ? undefined
        : attachGlassMaterials(backdrop);
  }, [backdrop, root]);
  return (
    <UIRootContext.Provider value={root}>
      <BackdropContext.Provider value={backdrop}>
        {children}
      </BackdropContext.Provider>
    </UIRootContext.Provider>
  );
}

/** Explicit canvas binding, retained for existing primitives and the progressive modal backdrop. */
export function GlassRefraction({
  kind = "glass",
  surface,
}: {
  kind?: GlassTargetKind;
  surface?: () => ModalSurface | null;
}) {
  const backdrop = useContext(BackdropContext),
    ref = useRef<HTMLCanvasElement>(null);
  useEffect(
    () =>
      backdrop && ref.current
        ? backdrop.register(ref.current, kind, surface)
        : undefined,
    [backdrop, kind, surface],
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
