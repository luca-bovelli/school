import { linearSceneFragment, vertex } from "./commonShaders";
import { measureGlassGeometry } from "./geometry";
import {
  blurFragment,
  modalFragment,
  progressiveBlurProfile,
} from "./modalShaders";
import { linearBlurType } from "./linearBlur";
import { linkProgram } from "./webglProgram";
import { materialFragment } from "./shaderSources";

export type GlassTargetKind = "glass" | "modal";
type Kind = GlassTargetKind;
export interface ModalSurface {
  rectangle: DOMRect;
  fieldRectangle: DOMRect;
  progress: number;
  axis: "x" | "y";
  radius: number;
  bottomSquare: boolean;
  colour: [number, number, number];
}
export interface GlassBackdropOptions {
  root?: () => HTMLElement | null;
  record?: (stage: string, milliseconds: number) => void;
  reducedTransparency?: () => boolean;
}
interface Target {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  kind: Kind;
  surface?: () => ModalSurface | null;
}
interface Buffer {
  texture: WebGLTexture;
  frame: WebGLFramebuffer;
  width: number;
  height: number;
}
/** One cached live graph texture and GPU atlas shared by every glass element and modal backdrop. */
export class GlassBackdrop {
  private targets = new Set<Target>();
  constructor(private options: GlassBackdropOptions = {}) {}
  private scene?: HTMLCanvasElement;
  private output?: HTMLCanvasElement;
  private atlasCopy?: HTMLCanvasElement;
  private gl?: WebGLRenderingContext;
  private program?: WebGLProgram;
  private blurProgram?: WebGLProgram;
  private modalProgram?: WebGLProgram;
  private linearProgram?: WebGLProgram;
  private linearBuffer?: Buffer;
  private blurLinearBuffer?: Buffer;
  private blurLinearVersion = "";
  private halfFloatType?: number;
  private textureLimit = 0;
  private vertexBuffer?: WebGLBuffer;
  private linearUniform: WebGLUniformLocation | null = null;
  private resizeObserver?: ResizeObserver;
  private texture?: WebGLTexture;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private blurUniforms: Record<string, WebGLUniformLocation | null> = {};
  private modalUniforms: Record<string, WebGLUniformLocation | null> = {};
  private buffers: Buffer[] = [];
  fallbackReason = "";
  private failed = false;
  private dirty = true;
  private signature = "";
  private lastDrawSignature = "";
  private previous = 0;
  private layoutVersion = "";
  private sceneVersion = "";
  private materialSceneVersion = "";
  private progressiveVersion = "";
  invalidate() {
    if (this.failed && this.fallbackReason.includes("atlas exceeds")) {
      this.failed = false;
      this.signature = "";
    }
    this.dirty = true;
  }
  register(
    canvas: HTMLCanvasElement,
    kind: Kind = "glass",
    surface?: () => ModalSurface | null,
  ) {
    const context = canvas.getContext("2d");
    if (!context) return () => {};
    const target = { canvas, context, kind, surface };
    this.targets.add(target);
    this.resizeObserver ||= new ResizeObserver(() => this.invalidate());
    const host = canvas.parentElement;
    if (host) this.resizeObserver.observe(host);
    this.invalidate();
    return () => {
      this.targets.delete(target);
      if (host) this.resizeObserver?.unobserve(host);
      host?.removeAttribute("data-glass-source-pending");
      host?.removeAttribute(
        kind === "glass" ? "data-refracted" : "data-progressive-blur",
      );
      this.invalidate();
    };
  }
  private init() {
    if (this.failed) return false;
    if (this.gl) {
      try {
        this.ensurePrograms();
        return true;
      } catch (error) {
        this.fallback(String(error));
        return false;
      }
    }
    const output = this.output || document.createElement("canvas"),
      gl = output.getContext("webgl", {
        alpha: true,
        antialias: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
      });
    if (!gl) {
      this.fallback("WebGL is unavailable");
      return false;
    }
    // Context loss can happen while the driver links the first shader, before setup succeeds.
    // Keep this canvas so restoration reuses the recovered context rather than allocating another.
    if (!this.output) {
      this.output = output;
      output.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        this.fallback("WebGL context lost");
      });
      output.addEventListener("webglcontextrestored", () => {
        this.failed = false;
        this.releaseGPU();
        this.signature = "";
        this.lastDrawSignature = "";
        this.sceneVersion = "";
        this.materialSceneVersion = "";
        this.progressiveVersion = "";
        this.layoutVersion = "";
        this.blurLinearBuffer = undefined;
        this.blurLinearVersion = "";
        this.previous = 0;
        this.dirty = true;
      });
    }
    this.gl = gl;
    try {
      this.halfFloatType = linearBlurType(gl);
      this.textureLimit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      const buffer = gl.createBuffer();
      this.vertexBuffer = buffer || undefined;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      this.ensurePrograms();
      const texture = () => {
        const t = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
      };
      this.texture = texture();
      this.linearBuffer = {
        texture: texture(),
        frame: gl.createFramebuffer()!,
        width: 0,
        height: 0,
      };
      this.buffers = Array.from({ length: 2 }, () => ({
        texture: texture(),
        frame: gl.createFramebuffer()!,
        width: 0,
        height: 0,
      }));
      this.gl = gl;
      this.output = output;
      this.scene = document.createElement("canvas");
      return true;
    } catch (error) {
      this.releaseGPU();
      this.fallback(
        gl.isContextLost()
          ? "WebGL context lost during initialization"
          : String(error),
      );
      return false;
    }
  }
  private ensurePrograms() {
    const gl = this.gl!;
    const program = (
      fragment: string,
      names: string[],
      uniforms: Record<string, WebGLUniformLocation | null>,
    ) => {
      const start = performance.now(),
        p = linkProgram(gl, vertex, fragment);
      gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer!);
      const position = gl.getAttribLocation(p, "position");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      for (const name of names) uniforms[name] = gl.getUniformLocation(p, name);
      this.options.record?.("glass.compile.cpu", performance.now() - start);
      return p;
    };
    if ([...this.targets].some((t) => t.kind === "glass") && !this.program) {
      const lod = gl.getExtension("EXT_shader_texture_lod");
      this.program = program(
        (lod
          ? "#extension GL_EXT_shader_texture_lod : enable\n#define HAS_EXPLICIT_LOD\n"
          : "") + materialFragment,
        [
          "sceneLinear",
          "sceneSize",
          "viewport",
          "rectangle",
          "corner",
          "lightingBrightness",
          "modalRectangle",
          "panelPresent",
          "panelColour",
        ],
        this.uniforms,
      );
      if (!this.linearProgram) {
        this.linearProgram = program(linearSceneFragment, [], {});
        this.linearUniform = gl.getUniformLocation(this.linearProgram, "scene");
      }
    }
    if (
      [...this.targets].some((t) => t.kind === "modal") &&
      !this.modalProgram
    ) {
      const define = this.halfFloatType ? "#define LINEAR_BLUR\n" : "";
      this.modalProgram = program(
        define + modalFragment,
        [
          "scene",
          "viewport",
          "rectangle",
          "radius",
          "bottomSquare",
          "modalRectangle",
          "blurProgress",
          "blurRectangle",
          "blurAxis",
          "sourceRectangle",
          "maxRadius",
        ],
        this.modalUniforms,
      );
      this.blurProgram = program(
        define + blurFragment,
        [
          "scene",
          "viewport",
          "direction",
          "sampleStep",
          "rectangle",
          "sourceRectangle",
          "blurRectangle",
          "blurAxis",
          "blurProgress",
          "maxRadius",
        ],
        this.blurUniforms,
      );
      if (this.halfFloatType && !this.linearProgram) {
        this.linearProgram = program(linearSceneFragment, [], {});
        this.linearUniform = gl.getUniformLocation(this.linearProgram, "scene");
      }
    }
  }
  private fallback(reason = "WebGL context lost") {
    this.fallbackReason = reason;
    this.failed = true;
    for (const { canvas } of this.targets) {
      canvas.parentElement?.removeAttribute("data-refracted");
      canvas.parentElement?.removeAttribute("data-progressive-blur");
      canvas.parentElement?.setAttribute("data-glass-fallback", reason);
    }
  }
  private progressive(
    input: WebGLTexture,
    width: number,
    height: number,
    scale: number,
    rectangle: DOMRect,
    field: DOMRect,
    surface: ModalSurface,
  ) {
    const gl = this.gl!,
      u = this.blurUniforms;
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(this.blurProgram!);
    gl.uniform1i(u.scene, 0);
    gl.uniform2f(u.viewport, width, height);
    gl.uniform1f(u.sampleStep, 1 / scale);
    gl.uniform1f(u.maxRadius, progressiveBlurProfile.maxSigma);
    gl.uniform1f(u.blurProgress, surface.progress);
    gl.uniform1f(u.blurAxis, surface.axis === "y" ? 1 : 0);
    gl.uniform4f(
      u.rectangle,
      rectangle.x,
      rectangle.y,
      rectangle.width,
      rectangle.height,
    );
    gl.uniform4f(u.blurRectangle, field.x, field.y, field.width, field.height);
    for (let pass = 0; pass < 2; pass++) {
      const target = this.buffers[pass];
      const w = Math.ceil(rectangle.width * scale),
        h = Math.ceil(rectangle.height * scale);
      gl.bindTexture(gl.TEXTURE_2D, target.texture);
      if (target.width !== w || target.height !== h) {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          w,
          h,
          0,
          gl.RGBA,
          this.halfFloatType || gl.UNSIGNED_BYTE,
          null,
        );
        target.width = w;
        target.height = h;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        target.texture,
        0,
      );
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error("Incomplete progressive blur framebuffer");
      const vertical = (surface.axis === "y") !== !!pass;
      gl.uniform2f(u.direction, vertical ? 0 : 1, vertical ? 1 : 0);
      const source = pass ? rectangle : new DOMRect(0, 0, width, height);
      gl.uniform4f(
        u.sourceRectangle,
        source.x,
        source.y,
        source.width,
        source.height,
      );
      gl.bindTexture(gl.TEXTURE_2D, pass ? this.buffers[0].texture : input);
      gl.viewport(0, 0, w, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.buffers[1].texture;
  }
  private prepareBlurSource(width: number, height: number, version: string) {
    if (!this.halfFloatType) return this.texture!;
    const gl = this.gl!;
    if (!this.blurLinearBuffer) {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.blurLinearBuffer = {
        texture,
        frame: gl.createFramebuffer()!,
        width: 0,
        height: 0,
      };
    }
    const target = this.blurLinearBuffer;
    if (this.blurLinearVersion === version) return target.texture;
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    if (target.width !== width || target.height !== height) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        width,
        height,
        0,
        gl.RGBA,
        this.halfFloatType,
        null,
      );
      target.width = width;
      target.height = height;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      target.texture,
      0,
    );
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error("Incomplete linear blur framebuffer");
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture!);
    gl.useProgram(this.linearProgram!);
    gl.uniform1i(this.linearUniform, 0);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.blurLinearVersion = version;
    return target.texture;
  }
  private prepareMaterialScene(
    width: number,
    height: number,
    dpr: number,
    version: string,
  ) {
    const target = this.linearBuffer!;
    if (this.materialSceneVersion === version && target.width)
      return target.texture;
    const gl = this.gl!;
    const w = 2 ** Math.ceil(Math.log2(Math.ceil(width * dpr)));
    const h = 2 ** Math.ceil(Math.log2(Math.ceil(height * dpr)));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    if (target.width !== w || target.height !== h) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        w,
        h,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      target.width = w;
      target.height = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      target.texture,
      0,
    );
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error("Incomplete linear material framebuffer");
    gl.useProgram(this.linearProgram!);
    gl.uniform1i(this.linearUniform, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture!);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    this.materialSceneVersion = version;
    return target.texture;
  }
  update(
    width: number,
    height: number,
    now: number,
    paint: (ctx: CanvasRenderingContext2D) => void | boolean,
    version: string | (() => string) = "",
  ) {
    if (!this.targets.size || document.hidden) return;
    // Layout is sampled every presentation frame. Moving glass must never reuse
    // a texture anchored to its previous screen position; static signatures still skip work.
    const transparency =
      this.options.root?.()?.dataset.transparency ||
      document.documentElement.dataset.transparency;
    const reduced =
      this.options.reducedTransparency?.() ??
      (transparency === "reduce" ||
        (transparency !== "normal" &&
          matchMedia("(prefers-reduced-transparency: reduce)").matches) ||
        matchMedia("(prefers-contrast: more)").matches);
    if (reduced) {
      this.signature = "";
      for (const { canvas } of this.targets) {
        canvas.parentElement?.removeAttribute("data-refracted");
        canvas.parentElement?.removeAttribute("data-progressive-blur");
        canvas.parentElement?.removeAttribute("data-glass-source-pending");
      }
      return;
    }
    const initStart = !this.gl ? performance.now() : 0;
    if (!this.init()) return;
    if (initStart)
      this.options.record?.(
        "glass.initialize.cpu",
        performance.now() - initStart,
      );
    const gl = this.gl!,
      source = this.scene!,
      output = this.output!,
      dpr = Math.min(
        devicePixelRatio || 1,
        1.5,
        this.textureLimit / Math.max(width, height),
      );
    const origin =
      this.options.root?.()?.getBoundingClientRect() ||
      new DOMRect(0, 0, width, height);
    const localRect = (r: DOMRect) =>
      new DOMRect(r.x - origin.x, r.y - origin.y, r.width, r.height);
    const modalSurface = [...this.targets]
      .find((t) => t.kind === "modal")
      ?.surface?.();
    const modal = modalSurface ? localRect(modalSurface.rectangle) : null;
    const field = modalSurface ? localRect(modalSurface.fieldRectangle) : null;
    const progressiveRect = new DOMRect(
      modalSurface?.axis === "x"
        ? Math.max(
            0,
            (field?.x || 0) -
              Math.min(
                progressiveBlurProfile.horizontalReach,
                width * progressiveBlurProfile.horizontalViewportFraction,
              ) -
              progressiveBlurProfile.maxSigma * 3,
          )
        : 0,
      modalSurface?.axis === "y"
        ? Math.max(
            0,
            (field?.y || 0) -
              Math.min(
                progressiveBlurProfile.verticalReach,
                height * progressiveBlurProfile.verticalViewportFraction,
              ) -
              progressiveBlurProfile.maxSigma * 3,
          )
        : 0,
      0,
      0,
    );
    progressiveRect.x = Math.floor(progressiveRect.x * dpr) / dpr;
    progressiveRect.y = Math.floor(progressiveRect.y * dpr) / dpr;
    progressiveRect.width = width - progressiveRect.x;
    const endY =
      modalSurface?.axis === "y" && modalSurface.bottomSquare
        ? Math.min(
            height,
            Math.ceil(((modal?.top || 0) + modalSurface.radius) * dpr) / dpr,
          )
        : height;
    progressiveRect.height = Math.max(1 / dpr, endY - progressiveRect.y);
    const panelColour = modalSurface?.colour || [28, 28, 30];
    const layout = [...this.targets].flatMap((target) => {
      const parent = target.canvas.parentElement;
      if (!parent?.isConnected) return [];
      const panel =
        target.kind === "modal" && modal
          ? modal
          : localRect(parent.getBoundingClientRect());
      if (target.kind === "modal")
        Object.assign(target.canvas.style, {
          left: origin.x + progressiveRect.x + "px",
          top: origin.y + progressiveRect.y + "px",
          width: progressiveRect.width + "px",
          height: progressiveRect.height + "px",
        });
      const rect = target.kind === "modal" ? progressiveRect : panel;
      if (
        rect.width < 1 ||
        rect.height < 1 ||
        rect.right < 0 ||
        rect.left > width ||
        rect.bottom < 0 ||
        rect.top > height
      )
        return [];
      return [
        {
          ...target,
          parent,
          panel,
          rect,
          w: Math.ceil(rect.width * dpr),
          h: Math.ceil(rect.height * dpr),
          x: 0,
          y: 0,
          geometry: measureGlassGeometry(parent),
        },
      ];
    });
    if (!layout.length) return;
    const layoutKey =
      layout
        .map((t) =>
          [
            t.rect.x,
            t.rect.y,
            t.w,
            t.h,
            t.panel.x,
            t.panel.y,
            t.panel.width,
            t.panel.height,
            t.geometry.radius,
            t.geometry.lightingBrightness,
          ].join(","),
        )
        .join(";") +
      ":" +
      (modalSurface?.progress || 0);
    // Preserve the existing scene budget for stationary surfaces. Moving glass
    // bypasses it, so scrolling and entrance transforms never carry old pixels.
    if (
      !this.dirty &&
      layoutKey === this.layoutVersion &&
      now - this.previous < 1000 / 30
    )
      return;
    const sceneKey =
      width +
      ":" +
      height +
      ":" +
      dpr +
      ":" +
      (typeof version === "function" ? version() : version);
    const signature = sceneKey + ":" + layoutKey;
    if (!this.dirty && signature === this.signature) return;
    this.dirty = false;
    this.signature = signature;
    this.layoutVersion = layoutKey;
    const renderStarted = performance.now();
    let sourcePending = false;
    try {
      gl.activeTexture(gl.TEXTURE0);
      if (this.sceneVersion !== sceneKey) {
        const uploadStarted = performance.now();
        const sw = Math.ceil(width * dpr),
          sh = Math.ceil(height * dpr);
        if (source.width !== sw || source.height !== sh) {
          source.width = sw;
          source.height = sh;
        }
        const ctx = source.getContext("2d")!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, width, height);
        sourcePending = paint(ctx) === false;
        if (sourcePending) {
          this.signature = "";
          this.dirty = true;
          this.options.record?.("glass.sourcePending", 1);
          for (const { canvas } of this.targets)
            canvas.parentElement?.setAttribute(
              "data-glass-source-pending",
              "true",
            );
          // Until the first completed scene, the native CSS fallback is the only valid source.
          // Later captures swap atomically while the last uploaded texture remains active.
          if (!this.sceneVersion) return;
        } else {
          gl.bindTexture(gl.TEXTURE_2D, this.texture!);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            source,
          );
          this.sceneVersion = sceneKey;
          // Readiness belongs to the shared source, including currently hidden controls.
          for (const { canvas } of this.targets)
            canvas.parentElement?.removeAttribute("data-glass-source-pending");
          this.options.record?.(
            "glass.paintAndUpload.cpu",
            performance.now() - uploadStarted,
          );
        }
      }
      const uploadedVersion = this.sceneVersion;
      const drawSignature = uploadedVersion + ":" + layoutKey;
      if (sourcePending && drawSignature === this.lastDrawSignature) return;
      const mipmapStarted = performance.now();
      const glass = layout.some((t) => t.kind === "glass")
        ? this.prepareMaterialScene(width, height, dpr, uploadedVersion)
        : null;
      this.options.record?.(
        "glass.linearAndMipmap.cpu",
        performance.now() - mipmapStarted,
      );
      // Two-dimensional shelf packing avoids overflowing a tall atlas with small controls.
      const limit = this.textureLimit;
      const aw = Math.min(
        limit,
        Math.ceil(Math.max(width * dpr, ...layout.map((t) => t.w)) / 64) * 64,
      );
      let shelfX = 0,
        shelfY = 0,
        rowHeight = 0;
      for (const t of layout) {
        if (shelfX + t.w > aw) {
          shelfY += rowHeight + 2;
          shelfX = 0;
          rowHeight = 0;
        }
        t.x = shelfX;
        t.y = shelfY;
        shelfX += t.w + 2;
        rowHeight = Math.max(rowHeight, t.h);
      }
      const ah = Math.ceil((shelfY + rowHeight) / 64) * 64;
      if (aw > limit || ah > limit)
        throw Error("Glass atlas exceeds GPU texture limit");
      if (output.width !== aw || output.height !== ah) {
        output.width = aw;
        output.height = ah;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const rendered: typeof layout = [];
      const render = (kind: Kind, texture: WebGLTexture) => {
        const uniforms = kind === "glass" ? this.uniforms : this.modalUniforms;
        gl.useProgram(kind === "glass" ? this.program! : this.modalProgram!);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        if (kind === "modal") {
          gl.uniform4f(
            uniforms.sourceRectangle,
            progressiveRect.x,
            progressiveRect.y,
            progressiveRect.width,
            progressiveRect.height,
          );
          gl.uniform1f(uniforms.maxRadius, progressiveBlurProfile.maxSigma);
          gl.uniform1f(uniforms.blurProgress, modalSurface?.progress || 0);
          gl.uniform1f(uniforms.blurAxis, modalSurface?.axis === "y" ? 1 : 0);
          gl.uniform4f(
            uniforms.blurRectangle,
            field?.x || 0,
            field?.y || 0,
            field?.width || 0,
            field?.height || 0,
          );
          gl.uniform1i(uniforms.scene, 0);
          gl.activeTexture(gl.TEXTURE0);
        } else {
          gl.uniform1i(uniforms.sceneLinear, 0);
          gl.uniform2f(
            uniforms.sceneSize,
            this.linearBuffer!.width,
            this.linearBuffer!.height,
          );
        }
        gl.uniform2f(uniforms.viewport, width, height);
        gl.uniform1f(uniforms.panelPresent, modal ? 1 : 0);
        if (kind === "glass")
          gl.uniform3f(
            uniforms.panelColour,
            (panelColour?.[0] ?? 28) / 255,
            (panelColour?.[1] ?? 28) / 255,
            (panelColour?.[2] ?? 30) / 255,
          );
        gl.uniform4f(
          uniforms.modalRectangle,
          modal?.x || 0,
          modal?.y || 0,
          modal?.width || 0,
          modal?.height || 0,
        );
        for (const t of layout.filter((t) => t.kind === kind)) {
          gl.viewport(t.x, t.y, t.w, t.h);
          gl.uniform4f(
            uniforms.rectangle,
            t.rect.left,
            t.rect.top,
            t.rect.width,
            t.rect.height,
          );
          if (kind === "glass") {
            gl.uniform1f(uniforms.corner, t.geometry.radius);
            gl.uniform1f(
              uniforms.lightingBrightness,
              t.geometry.lightingBrightness,
            );
          } else {
            gl.uniform1f(uniforms.radius, modalSurface?.radius || 0);
            gl.uniform1f(
              uniforms.bottomSquare,
              modalSurface?.bottomSquare ? 1 : 0,
            );
          }
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          rendered.push(t);
        }
      };
      const materialStarted = performance.now();
      if (glass) render("glass", glass);
      this.options.record?.(
        "glass.materialSubmission.cpu",
        performance.now() - materialStarted,
      );
      if (layout.some((t) => t.kind === "modal")) {
        const progressiveKey = [
          uploadedVersion,
          modalSurface!.progress,
          modalSurface!.axis,
          field!.x,
          field!.y,
          field!.width,
          field!.height,
          progressiveRect.x,
          progressiveRect.y,
          progressiveRect.width,
          progressiveRect.height,
        ].join(":");
        if (
          progressiveKey !== this.progressiveVersion ||
          !this.buffers[1].width
        ) {
          const blurStarted = performance.now();
          const input = this.prepareBlurSource(
            source.width,
            source.height,
            uploadedVersion,
          );
          this.progressive(
            input,
            width,
            height,
            dpr,
            progressiveRect,
            field!,
            modalSurface!,
          );
          this.progressiveVersion = progressiveKey;
          this.options.record?.(
            "glass.progressiveKernel.cpu",
            performance.now() - blurStarted,
          );
        }
        render("modal", this.buffers[1].texture);
      }
      // Submit every draw before crossing from WebGL into Canvas2D. One atlas transfer
      // avoids a driver/readback synchronization for every toolbar segment and button.
      const copyStarted = performance.now(),
        copy = (this.atlasCopy ||= document.createElement("canvas"));
      if (copy.width !== output.width || copy.height !== output.height) {
        copy.width = output.width;
        copy.height = output.height;
      }
      const atlas = copy.getContext("2d")!;
      atlas.clearRect(0, 0, copy.width, copy.height);
      atlas.drawImage(output, 0, 0);
      for (const t of rendered) {
        if (t.canvas.width !== t.w || t.canvas.height !== t.h) {
          t.canvas.width = t.w;
          t.canvas.height = t.h;
        }
        t.context.clearRect(0, 0, t.w, t.h);
        t.context.drawImage(
          copy,
          t.x,
          copy.height - t.y - t.h,
          t.w,
          t.h,
          0,
          0,
          t.w,
          t.h,
        );
        t.parent.removeAttribute("data-glass-fallback");
        t.parent.setAttribute(
          t.kind === "glass" ? "data-refracted" : "data-progressive-blur",
          "true",
        );
      }
      this.lastDrawSignature = drawSignature;
      this.fallbackReason = "";
      this.options.record?.(
        "glass.atlasTransfer.cpu",
        performance.now() - copyStarted,
      );
    } catch (error) {
      this.fallback(String(error));
    } finally {
      this.options.record?.(
        "glass.frame.cpu",
        performance.now() - renderStarted,
      );
      this.previous = now + Math.max(0, performance.now() - renderStarted);
    }
  }
  private releaseGPU() {
    if (this.gl) {
      for (const b of this.buffers) {
        this.gl.deleteTexture(b.texture);
        this.gl.deleteFramebuffer(b.frame);
      }
      if (this.blurLinearBuffer) {
        this.gl.deleteTexture(this.blurLinearBuffer.texture);
        this.gl.deleteFramebuffer(this.blurLinearBuffer.frame);
      }
      if (this.texture) this.gl.deleteTexture(this.texture);
      if (this.program) this.gl.deleteProgram(this.program);
      if (this.blurProgram) this.gl.deleteProgram(this.blurProgram);
      if (this.modalProgram) this.gl.deleteProgram(this.modalProgram);
      if (this.linearProgram) this.gl.deleteProgram(this.linearProgram);
      if (this.vertexBuffer) this.gl.deleteBuffer(this.vertexBuffer);
      if (this.linearBuffer) {
        this.gl.deleteTexture(this.linearBuffer.texture);
        this.gl.deleteFramebuffer(this.linearBuffer.frame);
      }
    }
    this.gl = undefined;
    this.program =
      this.modalProgram =
      this.linearProgram =
      this.blurProgram =
        undefined;
    this.texture = undefined;
    this.vertexBuffer = undefined;
    this.buffers = [];
    this.linearBuffer = undefined;
    this.blurLinearBuffer = undefined;
    this.blurLinearVersion = "";
  }
  dispose() {
    this.fallback();
    this.targets.clear();
    this.resizeObserver?.disconnect();
    this.releaseGPU();
    this.scene = undefined;
    this.output = undefined;
    this.atlasCopy = undefined;
    this.buffers = [];
    this.linearBuffer = undefined;
    this.failed = false;
    this.dirty = true;
    this.signature = "";
    this.lastDrawSignature = "";
    this.layoutVersion = "";
    this.sceneVersion = "";
    this.materialSceneVersion = "";
    this.progressiveVersion = "";
  }
}
