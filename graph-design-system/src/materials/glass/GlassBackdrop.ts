import { linearSceneFragment, vertex } from "./commonShaders";
import { measureGlassGeometry } from "./geometry";
import { blurFragment, modalFragment } from "./modalShaders";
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
  private underlay?: HTMLCanvasElement;
  private output?: HTMLCanvasElement;
  private gl?: WebGLRenderingContext;
  private program?: WebGLProgram;
  private blurProgram?: WebGLProgram;
  private modalProgram?: WebGLProgram;
  private linearProgram?: WebGLProgram;
  private linearBuffer?: Buffer;
  private vertexBuffer?: WebGLBuffer;
  private linearUniform: WebGLUniformLocation | null = null;
  private resizeObserver?: ResizeObserver;
  private texture?: WebGLTexture;
  private underlayTexture?: WebGLTexture;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private blurUniforms: Record<string, WebGLUniformLocation | null> = {};
  private modalUniforms: Record<string, WebGLUniformLocation | null> = {};
  private buffers: Buffer[] = [];
  fallbackReason = "";
  private failed = false;
  private dirty = true;
  private signature = "";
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
      host?.removeAttribute(
        kind === "glass" ? "data-refracted" : "data-progressive-blur",
      );
      this.invalidate();
    };
  }
  private init() {
    if (this.failed) return false;
    if (this.gl) return true;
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
        this.gl = undefined;
        this.signature = "";
        this.sceneVersion = "";
        this.materialSceneVersion = "";
        this.progressiveVersion = "";
        this.layoutVersion = "";
        this.previous = 0;
        this.dirty = true;
      });
    }
    this.gl = gl;
    try {
      const compile = (type: number, code: string) => {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          const error = gl.getShaderInfoLog(shader);
          gl.deleteShader(shader);
          throw Error(error || "Shader compile failed");
        }
        return shader;
      };
      const program = (fragment: string) => {
        const p = gl.createProgram()!;
        const shaders: WebGLShader[] = [];
        try {
          shaders.push(compile(gl.VERTEX_SHADER, vertex));
          shaders.push(compile(gl.FRAGMENT_SHADER, fragment));
          shaders.forEach((shader) => gl.attachShader(p, shader));
          gl.linkProgram(p);
          if (!gl.getProgramParameter(p, gl.LINK_STATUS))
            throw Error(gl.getProgramInfoLog(p) || "Shader link failed");
          return p;
        } catch (error) {
          gl.deleteProgram(p);
          throw error;
        } finally {
          shaders.forEach((shader) => gl.deleteShader(shader));
        }
      };
      const lod = gl.getExtension("EXT_shader_texture_lod");
      this.program = program(
        (lod
          ? "#extension GL_EXT_shader_texture_lod : enable\n#define HAS_EXPLICIT_LOD\n"
          : "") + materialFragment,
      );
      this.modalProgram = program(modalFragment);
      this.linearProgram = program(linearSceneFragment);
      this.blurProgram = program(blurFragment);
      const buffer = gl.createBuffer();
      this.vertexBuffer = buffer || undefined;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      for (const p of [
        this.program,
        this.modalProgram,
        this.linearProgram,
        this.blurProgram,
      ]) {
        gl.useProgram(p);
        const position = gl.getAttribLocation(p, "position");
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      }
      for (const name of [
        "sceneLinear",
        "sceneSize",
        "viewport",
        "rectangle",
        "corner",
        "lightingBrightness",
        "modalRectangle",
        "panelPresent",
        "panelColour",
      ])
        this.uniforms[name] = gl.getUniformLocation(this.program, name);
      for (const name of [
        "scene",
        "blur1",
        "blur2",
        "blur3",
        "viewport",
        "rectangle",
        "radius",
        "bottomSquare",
        "modalRectangle",
        "panelPresent",
        "blurProgress",
        "blurRectangle",
        "blurAxis",
      ])
        this.modalUniforms[name] = gl.getUniformLocation(
          this.modalProgram,
          name,
        );
      this.linearUniform = gl.getUniformLocation(this.linearProgram, "scene");
      for (const name of [
        "scene",
        "viewport",
        "direction",
        "sigma",
        "sampleStep",
      ])
        this.blurUniforms[name] = gl.getUniformLocation(this.blurProgram, name);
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
      this.underlayTexture = texture();
      this.linearBuffer = {
        texture: texture(),
        frame: gl.createFramebuffer()!,
        width: 0,
        height: 0,
      };
      this.buffers = Array.from({ length: 6 }, () => ({
        texture: texture(),
        frame: gl.createFramebuffer()!,
        width: 0,
        height: 0,
      }));
      this.gl = gl;
      this.output = output;
      this.scene = document.createElement("canvas");
      this.underlay = document.createElement("canvas");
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
  private fallback(reason = "WebGL context lost") {
    this.fallbackReason = reason;
    this.failed = true;
    for (const { canvas } of this.targets) {
      canvas.parentElement?.removeAttribute("data-refracted");
      canvas.parentElement?.removeAttribute("data-progressive-blur");
      canvas.parentElement?.setAttribute("data-glass-fallback", reason);
    }
  }
  private gaussian(
    input: WebGLTexture,
    width: number,
    height: number,
    inputScale: number,
    outputScale: number,
    sigma: number,
    index: number,
  ) {
    const gl = this.gl!,
      uniforms = this.blurUniforms;
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(this.blurProgram!);
    gl.uniform1i(uniforms.scene, 0);
    gl.uniform2f(uniforms.viewport, width, height);
    gl.uniform1f(uniforms.sigma, sigma);
    gl.uniform1f(uniforms.sampleStep, 1 / inputScale);
    for (let pass = 0; pass < 2; pass++) {
      // Keep the first pass at the source resolution, so both axes are filtered before downsampling.
      const scale = pass ? outputScale : inputScale,
        w = Math.ceil(width * scale),
        h = Math.ceil(height * scale);
      const target = this.buffers[index + pass];
      if (target.width !== w || target.height !== h) {
        gl.bindTexture(gl.TEXTURE_2D, target.texture);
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
        throw Error("Incomplete blur framebuffer");
      gl.viewport(0, 0, w, h);
      gl.bindTexture(gl.TEXTURE_2D, pass ? this.buffers[index].texture : input);
      gl.uniform2f(uniforms.direction, pass ? 0 : 1, pass ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.buffers[index + 1].texture;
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
    paint: (ctx: CanvasRenderingContext2D) => void,
    version: string | (() => string) = "",
  ) {
    if (!this.targets.size || document.hidden) return;
    // Layout is sampled every presentation frame. Moving glass must never reuse
    // a texture anchored to its previous screen position; static signatures still skip work.
    const reduced =
      this.options.reducedTransparency?.() ??
      (document.documentElement.dataset.transparency === "reduce" ||
        (document.documentElement.dataset.transparency !== "normal" &&
          matchMedia("(prefers-reduced-transparency: reduce)").matches) ||
        matchMedia("(prefers-contrast: more)").matches);
    if (reduced) {
      this.signature = "";
      for (const { canvas } of this.targets) {
        canvas.parentElement?.removeAttribute("data-refracted");
        canvas.parentElement?.removeAttribute("data-progressive-blur");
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
        gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(width, height),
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
          left: origin.x + "px",
          top: origin.y + "px",
          width: width + "px",
          height: height + "px",
        });
      const rect =
        target.kind === "modal" ? new DOMRect(0, 0, width, height) : panel;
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
    try {
      gl.activeTexture(gl.TEXTURE0);
      if (this.sceneVersion !== sceneKey) {
        const uploadStarted = performance.now();
        this.sceneVersion = sceneKey;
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
        paint(ctx);
        gl.bindTexture(gl.TEXTURE_2D, this.texture!);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          source,
        );
        this.options.record?.(
          "glass.paintAndUpload.cpu",
          performance.now() - uploadStarted,
        );
      }
      const mipmapStarted = performance.now();
      const glass = this.prepareMaterialScene(width, height, dpr, sceneKey);
      this.options.record?.(
        "glass.linearAndMipmap.cpu",
        performance.now() - mipmapStarted,
      );
      // Two-dimensional shelf packing avoids overflowing a tall atlas with small controls.
      const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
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
      const render = (kind: Kind, texture: WebGLTexture) => {
        const uniforms = kind === "glass" ? this.uniforms : this.modalUniforms;
        gl.useProgram(kind === "glass" ? this.program! : this.modalProgram!);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        if (kind === "modal") {
          for (let level = 1; level <= 3; level++) {
            gl.activeTexture(gl.TEXTURE0 + level);
            gl.bindTexture(
              gl.TEXTURE_2D,
              this.buffers[(level - 1) * 2 + 1].texture,
            );
            gl.uniform1i(uniforms["blur" + level], level);
          }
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
          if (t.canvas.width !== t.w || t.canvas.height !== t.h) {
            t.canvas.width = t.w;
            t.canvas.height = t.h;
          }
          t.context.clearRect(0, 0, t.w, t.h);
          t.context.drawImage(
            output,
            t.x,
            output.height - t.y - t.h,
            t.w,
            t.h,
            0,
            0,
            t.w,
            t.h,
          );
          t.parent.removeAttribute("data-glass-fallback");
          t.parent.setAttribute(
            kind === "glass" ? "data-refracted" : "data-progressive-blur",
            "true",
          );
        }
      };
      const materialStarted = performance.now();
      render("glass", glass);
      this.options.record?.(
        "glass.materialAndCopies.cpu",
        performance.now() - materialStarted,
      );
      if (layout.some((t) => t.kind === "modal")) {
        const progressiveKey = sceneKey;
        if (
          progressiveKey !== this.progressiveVersion ||
          !this.buffers[1].width
        ) {
          const blurStarted = performance.now();
          const underlay = this.underlay!;
          if (
            underlay.width !== source.width ||
            underlay.height !== source.height
          ) {
            underlay.width = source.width;
            underlay.height = source.height;
          }
          const ctx = underlay.getContext("2d")!;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(source, 0, 0);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          gl.bindTexture(gl.TEXTURE_2D, this.underlayTexture!);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            underlay,
          );
          let input = this.underlayTexture!,
            inputScale = dpr,
            previousSigma = 0;
          for (let level = 0; level < 3; level++) {
            const sigma = 3 * Math.pow(2, level),
              scale = Math.pow(0.5, level);
            input = this.gaussian(
              input,
              width,
              height,
              inputScale,
              scale,
              Math.sqrt(sigma * sigma - previousSigma * previousSigma),
              level * 2,
            );
            inputScale = scale;
            previousSigma = sigma;
          }
          this.progressiveVersion = progressiveKey;
          this.options.record?.(
            "glass.progressivePyramid.cpu",
            performance.now() - blurStarted,
          );
        }
        render("modal", this.underlayTexture!);
      }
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
      if (this.texture) this.gl.deleteTexture(this.texture);
      if (this.underlayTexture) this.gl.deleteTexture(this.underlayTexture);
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
    this.texture = this.underlayTexture = undefined;
    this.vertexBuffer = undefined;
    this.buffers = [];
    this.linearBuffer = undefined;
  }
  dispose() {
    this.fallback();
    this.targets.clear();
    this.resizeObserver?.disconnect();
    this.releaseGPU();
    this.scene = undefined;
    this.underlay = undefined;
    this.output = undefined;
    this.buffers = [];
    this.linearBuffer = undefined;
    this.failed = false;
    this.dirty = true;
    this.signature = "";
    this.layoutVersion = "";
    this.sceneVersion = "";
    this.materialSceneVersion = "";
    this.progressiveVersion = "";
  }
}
