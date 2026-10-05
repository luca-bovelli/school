import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
const vertex = `attribute vec2 position; varying vec2 uv; void main(){ uv=position*.5+.5; gl_Position=vec4(position,0.,1.); }`
const colourSpace = `
vec3 linearColour(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
vec3 displayColour(vec3 c){c=max(c,vec3(0.));return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));}
`
const field = `
float proximity(vec2 p){
  float phone=step(viewport.x,700.);
  float horizontal=smoothstep(modalRectangle.x-viewport.x*.55,modalRectangle.x+modalRectangle.z*.3,p.x);
  float vertical=smoothstep(max(0.,modalRectangle.y-viewport.y*.3),min(viewport.y,modalRectangle.y+viewport.y*.22),p.y);
  return mix(horizontal,vertical,phone);
}`
const blurFragment = `precision highp float; varying vec2 uv;
uniform sampler2D scene; uniform vec2 viewport; uniform vec2 direction;
uniform float sigma; uniform float sampleStep;
${colourSpace}
void main(){
  vec3 colour=vec3(0.); float total=0.;
  // Dense texel-spaced taps: expanding the kernel never leaves gaps in the source.
  for(int i=-8;i<=8;i++){
    float offset=float(i)*sampleStep;
    float weight=exp(-.5*pow(offset/sigma,2.));
    colour+=linearColour(texture2D(scene,clamp(uv+direction*offset/viewport,vec2(0.),vec2(1.))).rgb)*weight;
    total+=weight;
  }
  gl_FragColor=vec4(displayColour(colour/total),1.);
}`
const fragment = `precision highp float; varying vec2 uv;
uniform sampler2D scene; uniform sampler2D blur1; uniform sampler2D blur2; uniform sampler2D blur3; uniform sampler2D blur4; uniform vec2 viewport; uniform vec4 rectangle; uniform float radius; uniform vec2 pointer;
uniform vec4 modalRectangle; uniform float modal; uniform float panelPresent;
${field}
${colourSpace}
vec3 sampleScene(vec2 p){
  if(panelPresent>.5 && modal<.5 && p.x>=modalRectangle.x && p.y>=modalRectangle.y && p.x<=modalRectangle.x+modalRectangle.z && p.y<=modalRectangle.y+modalRectangle.w) return vec3(20.,20.,22.)/255.;
  return texture2D(scene,clamp(p/viewport,vec2(0.),vec2(1.))).rgb;
}
float environmentLobe(vec3 normal,vec3 light){
  // Much narrower normal-space falloff toward the viewer (z) than around side corners (x).
  vec2 delta=vec2(normal.x-light.x,normal.z-light.z)/vec2(.70,.085);
  float hemisphere=smoothstep(0.,.22,normal.y*sign(light.y));
  return hemisphere*exp(-.5*dot(delta,delta));
}
vec3 progressiveScene(vec2 screen){
  vec2 coord=clamp(screen/viewport,vec2(0.),vec2(1.));
  float sigma=.25+11.75*proximity(screen),v=sigma*sigma;
  // Gaussian variances add. Blend neighboring densely convolved levels in linear light.
  vec3 a,b;float t;
  if(v<2.25){a=linearColour(texture2D(scene,coord).rgb);b=linearColour(texture2D(blur1,coord).rgb);t=v/2.25;}
  else if(v<9.){a=linearColour(texture2D(blur1,coord).rgb);b=linearColour(texture2D(blur2,coord).rgb);t=(v-2.25)/6.75;}
  else if(v<36.){a=linearColour(texture2D(blur2,coord).rgb);b=linearColour(texture2D(blur3,coord).rgb);t=(v-9.)/27.;}
  else{a=linearColour(texture2D(blur3,coord).rgb);b=linearColour(texture2D(blur4,coord).rgb);t=clamp((v-36.)/108.,0.,1.);}
  return mix(a,b,t);
}
void main(){
  vec2 size=rectangle.zw,p=vec2(uv.x,1.-uv.y)*size;
  if(modal>.5){
    vec2 screen=rectangle.xy+p;
    // The panel itself stays native, sharp, and above this one shader backdrop.
    vec2 panelLocal=screen-(modalRectangle.xy+modalRectangle.zw*.5),panelQ=abs(panelLocal)-(modalRectangle.zw*.5-vec2(radius));
    float panelDistance=length(max(panelQ,vec2(0.)))+min(max(panelQ.x,panelQ.y),0.)-radius;
    if(panelDistance<0.) discard;
    vec3 colour=displayColour(progressiveScene(screen)*(1.-(.18+.12*proximity(screen))));
    gl_FragColor=vec4(colour,1.);return;
  }
  vec2 local=p-size*.5,q=abs(local)-(size*.5-vec2(radius)),outside=max(q,vec2(0.));
  float distance=length(outside)+min(max(q.x,q.y),0.)-radius;
  if(distance>.7) discard;
  vec2 gradient=length(outside)>.001 ? normalize(outside)*sign(local) : (q.x>q.y ? vec2(sign(local.x),0.) : vec2(0.,sign(local.y)));
  float bevelWidth=min(14.,min(size.x,size.y)*.42);
  float depth=max(0.,-distance),bevel=1.-smoothstep(0.,bevelWidth,depth);
  float angle=bevel*1.18;
  vec3 normal=normalize(vec3(gradient*sin(angle),cos(angle)));
  // Reverse ray tracing through the curved air/glass front and flat glass/air rear.
  float ior=1.46;
  vec3 inside=refract(vec3(0.,0.,-1.),normal,1./ior);
  vec3 leaving=refract(inside,vec3(0.,0.,1.),ior);
  float thickness=8., sceneGap=2.;
  vec2 bend=inside.xy/max(.25,abs(inside.z))*thickness + leaving.xy/max(.25,abs(leaving.z))*sceneGap;
  vec2 base=rectangle.xy+p+bend;
  // One filtered image, with subpixel dispersion only in the bevel.
  vec3 colour=sampleScene(base);
  colour.r=mix(colour.r,sampleScene(base+gradient*.12).r,bevel*.2);
  colour.b=mix(colour.b,sampleScene(base-gradient*.12).b,bevel*.2);
  vec2 response=clamp((pointer-(rectangle.xy+size*.5))/viewport,vec2(-.25),vec2(.25));
  // Broad top and bottom environment lights respond to the same curved surface normal.
  vec3 topLight=normalize(vec3(response.x*.3,-.84+response.y*.15,.54));
  vec3 bottomLight=normalize(vec3(-response.x*.2,.88+response.y*.1,.48));
  float top=environmentLobe(normal,topLight);
  float bottom=environmentLobe(normal,bottomLight);
  float f0=pow((ior-1.)/(ior+1.),2.),fresnel=f0+(1.-f0)*pow(1.-normal.z,5.);
  vec3 transmission=linearColour(colour)*vec3(.88,.89,.91);
  vec3 illumination=vec3(.004)+vec3(top*.11+bottom*.06+fresnel*.015)*bevel;
  colour=displayColour(transmission+illumination);
  gl_FragColor=vec4(colour,1.-smoothstep(-.65,.65,distance));
}`
type Kind = 'glass' | 'modal'
interface Target {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  kind: Kind
}
interface Buffer {
  texture: WebGLTexture
  frame: WebGLFramebuffer
  width: number
  height: number
}
/** One graph texture and GPU context; Gaussian filters feed glass and modal backdrops. */
export class GlassBackdrop {
  private targets = new Set<Target>()
  private scene?: HTMLCanvasElement
  private underlay?: HTMLCanvasElement
  private output?: HTMLCanvasElement
  private gl?: WebGLRenderingContext
  private program?: WebGLProgram
  private blurProgram?: WebGLProgram
  private fixedBlurProgram?: WebGLProgram
  private texture?: WebGLTexture
  private underlayTexture?: WebGLTexture
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private blurUniforms: Record<string, WebGLUniformLocation | null> = {}
  private fixedBlurUniforms: Record<string, WebGLUniformLocation | null> = {}
  private buffers: Buffer[] = []
  private previous = 0
  fallbackReason = ''
  private failed = false
  private dirty = true
  private signature = ''
  private sceneVersion = ''
  private filteredVersion = ''
  private progressiveVersion = ''
  pointer = { x: -1000, y: -1000 }
  register(canvas: HTMLCanvasElement, kind: Kind = 'glass') {
    const context = canvas.getContext('2d')
    if (!context) return () => {}
    const target = { canvas, context, kind }
    this.targets.add(target)
    this.dirty = true
    return () => {
      this.targets.delete(target)
      canvas.parentElement?.removeAttribute(
        kind === 'glass' ? 'data-refracted' : 'data-progressive-blur',
      )
      this.dirty = true
    }
  }
  private init() {
    if (this.failed) return false
    if (this.gl) return true
    const output = document.createElement('canvas'),
      gl = output.getContext('webgl', {
        alpha: true,
        antialias: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
      })
    if (!gl) {
      this.fallback('WebGL is unavailable')
      return false
    }
    try {
      const compile = (type: number, code: string) => {
        const shader = gl.createShader(type)!
        gl.shaderSource(shader, code)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw Error(gl.getShaderInfoLog(shader) || 'Shader compile failed')
        return shader
      }
      const program = (fragment: string) => {
        const p = gl.createProgram()!,
          v = compile(gl.VERTEX_SHADER, vertex),
          f = compile(gl.FRAGMENT_SHADER, fragment)
        gl.attachShader(p, v)
        gl.attachShader(p, f)
        gl.linkProgram(p)
        gl.deleteShader(v)
        gl.deleteShader(f)
        if (!gl.getProgramParameter(p, gl.LINK_STATUS))
          throw Error(gl.getProgramInfoLog(p) || 'Shader link failed')
        return p
      }
      this.program = program(fragment)
      this.blurProgram = program(blurFragment)
      this.fixedBlurProgram = program(blurFragment.replace('i=-8;i<=8', 'i=-4;i<=4'))
      const buffer = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
      for (const p of [this.program, this.blurProgram, this.fixedBlurProgram]) {
        gl.useProgram(p)
        const position = gl.getAttribLocation(p, 'position')
        gl.enableVertexAttribArray(position)
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
      }
      for (const name of [
        'scene',
        'blur1',
        'blur2',
        'blur3',
        'blur4',
        'viewport',
        'rectangle',
        'radius',
        'pointer',
        'modalRectangle',
        'modal',
        'panelPresent',
      ])
        this.uniforms[name] = gl.getUniformLocation(this.program, name)
      for (const name of ['scene', 'viewport', 'direction', 'sigma', 'sampleStep']) {
        this.blurUniforms[name] = gl.getUniformLocation(this.blurProgram, name)
        this.fixedBlurUniforms[name] = gl.getUniformLocation(this.fixedBlurProgram, name)
      }
      const texture = () => {
        const t = gl.createTexture()!
        gl.bindTexture(gl.TEXTURE_2D, t)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        return t
      }
      this.texture = texture()
      this.underlayTexture = texture()
      this.buffers = Array.from({ length: 10 }, () => ({
        texture: texture(),
        frame: gl.createFramebuffer()!,
        width: 0,
        height: 0,
      }))
      this.gl = gl
      this.output = output
      this.scene = document.createElement('canvas')
      this.underlay = document.createElement('canvas')
      output.addEventListener('webglcontextlost', (e) => {
        e.preventDefault()
        this.fallback('WebGL context lost')
      })
      output.addEventListener('webglcontextrestored', () => {
        this.failed = false
        this.gl = undefined
        this.signature = ''
        this.sceneVersion = ''
        this.filteredVersion = ''
        this.progressiveVersion = ''
        this.dirty = true
      })
      return true
    } catch (error) {
      this.fallback(String(error))
      return false
    }
  }
  private fallback(reason = 'WebGL context lost') {
    this.fallbackReason = reason
    this.failed = true
    for (const { canvas } of this.targets) {
      canvas.parentElement?.removeAttribute('data-refracted')
      canvas.parentElement?.removeAttribute('data-progressive-blur')
      canvas.parentElement?.setAttribute('data-glass-fallback', reason)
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
      fixed = index === 0,
      uniforms = fixed ? this.fixedBlurUniforms : this.blurUniforms
    gl.activeTexture(gl.TEXTURE0)
    gl.useProgram(fixed ? this.fixedBlurProgram! : this.blurProgram!)
    gl.uniform1i(uniforms.scene, 0)
    gl.uniform2f(uniforms.viewport, width, height)
    gl.uniform1f(uniforms.sigma, sigma)
    gl.uniform1f(uniforms.sampleStep, fixed ? 1 : 1 / inputScale)
    for (let pass = 0; pass < 2; pass++) {
      // Keep the first pass at the source resolution, so both axes are filtered before downsampling.
      const scale = pass ? outputScale : inputScale,
        w = Math.ceil(width * scale),
        h = Math.ceil(height * scale)
      const target = this.buffers[index + pass]
      if (target.width !== w || target.height !== h) {
        gl.bindTexture(gl.TEXTURE_2D, target.texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        target.width = w
        target.height = h
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        target.texture,
        0,
      )
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Incomplete blur framebuffer')
      gl.viewport(0, 0, w, h)
      gl.bindTexture(gl.TEXTURE_2D, pass ? this.buffers[index].texture : input)
      gl.uniform2f(uniforms.direction, pass ? 0 : 1, pass ? 1 : 0)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return this.buffers[index + 1].texture
  }
  private paintControls(ctx: CanvasRenderingContext2D) {
    for (const { canvas, kind } of this.targets) {
      if (kind !== 'glass' || !canvas.closest('.notebook-toolbar')) continue
      const r = canvas.parentElement!.getBoundingClientRect()
      ctx.drawImage(canvas, r.x, r.y, r.width, r.height)
    }
    for (const svg of document.querySelectorAll<SVGSVGElement>('.notebook-toolbar svg')) {
      const r = svg.getBoundingClientRect(),
        style = getComputedStyle(svg),
        view = svg.viewBox.baseVal
      ctx.save()
      ctx.translate(r.x, r.y)
      ctx.scale(r.width / (view.width || 24), r.height / (view.height || 24))
      ctx.strokeStyle = style.color
      ctx.lineWidth = parseFloat(svg.getAttribute('stroke-width') || '2')
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.globalAlpha = svg.closest('button:disabled') ? 0.3 : 1
      for (const shape of svg.children) {
        const path = new Path2D(),
          n = (key: string) => parseFloat(shape.getAttribute(key) || '0')
        switch (shape.tagName) {
          case 'path':
            ctx.stroke(new Path2D(shape.getAttribute('d') || ''))
            continue
          case 'line':
            path.moveTo(n('x1'), n('y1'))
            path.lineTo(n('x2'), n('y2'))
            break
          case 'rect':
            path.roundRect(n('x'), n('y'), n('width'), n('height'), n('rx'))
            break
          case 'circle':
            path.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2)
            break
          case 'polyline':
          case 'polygon': {
            const p = (shape.getAttribute('points') || '').trim().split(/[ ,]+/).map(Number)
            for (let i = 0; i < p.length; i += 2)
              i ? path.lineTo(p[i], p[i + 1]) : path.moveTo(p[i], p[i + 1])
            if (shape.tagName === 'polygon') path.closePath()
            break
          }
          default:
            continue
        }
        ctx.stroke(path)
      }
      ctx.restore()
    }
  }
  update(
    width: number,
    height: number,
    now: number,
    paint: (ctx: CanvasRenderingContext2D) => void,
    version = '',
  ) {
    if (!this.targets.size || document.hidden || (!this.dirty && now - this.previous < 1000 / 30))
      return
    this.previous = now
    const renderStarted = performance.now()
    const reduced =
      document.documentElement.dataset.transparency === 'reduce' ||
      (document.documentElement.dataset.transparency !== 'normal' &&
        matchMedia('(prefers-reduced-transparency: reduce)').matches) ||
      matchMedia('(prefers-contrast: more)').matches
    if (reduced) {
      this.signature = ''
      for (const { canvas } of this.targets) {
        canvas.parentElement?.removeAttribute('data-refracted')
        canvas.parentElement?.removeAttribute('data-progressive-blur')
      }
      return
    }
    if (!this.init()) return
    const gl = this.gl!,
      source = this.scene!,
      output = this.output!,
      dpr = Math.min(
        devicePixelRatio || 1,
        1.5,
        gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(width, height),
      )
    let shelf = 0
    const layout = [...this.targets].flatMap((target) => {
      const parent = target.canvas.parentElement
      if (!parent?.isConnected) return []
      const panel = parent.getBoundingClientRect()
      if (target.kind === 'modal') {
        target.canvas.style.left = -panel.left + 'px'
        target.canvas.style.top = -panel.top + 'px'
        target.canvas.style.width = width + 'px'
        target.canvas.style.height = height + 'px'
      }
      const rect = target.kind === 'modal' ? new DOMRect(0, 0, width, height) : panel
      if (rect.width < 1 || rect.height < 1 || rect.bottom < 0 || rect.top > height) return []
      const w = Math.ceil(rect.width * dpr),
        h = Math.ceil(rect.height * dpr),
        y = shelf
      shelf += h + 2
      return [{ ...target, parent, panel, rect, w, h, y }]
    })
    if (!layout.length) return
    const sheet = document.querySelector<HTMLDialogElement>('.notebook-sheet[open]'),
      modal = sheet?.getBoundingClientRect() || null
    const sceneKey = width + ':' + height + ':' + dpr + ':' + version,
      signature =
        sceneKey +
        ':' +
        this.pointer.x +
        ':' +
        this.pointer.y +
        ':' +
        layout.map((t) => [t.rect.x, t.rect.y, t.w, t.h, t.panel.x, t.panel.y].join(',')).join(';')
    if (!this.dirty && signature === this.signature) return
    this.dirty = false
    this.signature = signature
    try {
      gl.activeTexture(gl.TEXTURE0)
      if (this.sceneVersion !== sceneKey) {
        this.sceneVersion = sceneKey
        const sw = Math.ceil(width * dpr),
          sh = Math.ceil(height * dpr)
        if (source.width !== sw || source.height !== sh) {
          source.width = sw
          source.height = sh
        }
        const ctx = source.getContext('2d')!
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.fillStyle = '#000'
        ctx.fillRect(0, 0, width, height)
        paint(ctx)
        gl.bindTexture(gl.TEXTURE_2D, this.texture!)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
      }
      const glass =
        this.buffers[1].width && this.filteredVersion === sceneKey
          ? this.buffers[1].texture
          : this.gaussian(this.texture!, width, height, dpr, Math.min(0.75, dpr), 1.35, 0)
      this.filteredVersion = sceneKey
      const aw = Math.ceil(Math.max(...layout.map((t) => t.w)) / 64) * 64,
        ah = Math.ceil(shelf / 64) * 64
      if (aw > gl.getParameter(gl.MAX_TEXTURE_SIZE) || ah > gl.getParameter(gl.MAX_TEXTURE_SIZE))
        throw Error('Glass atlas exceeds GPU texture limit')
      if (output.width !== aw || output.height !== ah) {
        output.width = aw
        output.height = ah
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      const render = (kind: Kind, texture: WebGLTexture) => {
        gl.useProgram(this.program!)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        if (kind === 'modal') {
          for (let level = 1; level <= 4; level++) {
            gl.activeTexture(gl.TEXTURE0 + level)
            gl.bindTexture(gl.TEXTURE_2D, this.buffers[1 + level * 2].texture)
            gl.uniform1i(this.uniforms['blur' + level], level)
          }
          gl.activeTexture(gl.TEXTURE0)
        }
        gl.uniform1i(this.uniforms.scene, 0)
        gl.uniform2f(this.uniforms.viewport, width, height)
        gl.uniform2f(this.uniforms.pointer, this.pointer.x, this.pointer.y)
        gl.uniform1f(this.uniforms.modal, kind === 'modal' ? 1 : 0)
        gl.uniform1f(this.uniforms.panelPresent, modal ? 1 : 0)
        gl.uniform4f(
          this.uniforms.modalRectangle,
          modal?.x || 0,
          modal?.y || 0,
          modal?.width || 0,
          modal?.height || 0,
        )
        for (const t of layout.filter((t) => t.kind === kind)) {
          gl.viewport(0, t.y, t.w, t.h)
          gl.uniform4f(
            this.uniforms.rectangle,
            t.rect.left,
            t.rect.top,
            t.rect.width,
            t.rect.height,
          )
          gl.uniform1f(
            this.uniforms.radius,
            Math.min(
              parseFloat(getComputedStyle(t.parent).borderTopLeftRadius) || 20,
              t.rect.height / 2,
              t.rect.width / 2,
            ),
          )
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
          if (t.canvas.width !== t.w || t.canvas.height !== t.h) {
            t.canvas.width = t.w
            t.canvas.height = t.h
          }
          t.context.clearRect(0, 0, t.w, t.h)
          t.context.drawImage(output, 0, output.height - t.y - t.h, t.w, t.h, 0, 0, t.w, t.h)
          t.parent.removeAttribute('data-glass-fallback')
          t.parent.setAttribute(
            kind === 'glass' ? 'data-refracted' : 'data-progressive-blur',
            'true',
          )
        }
      }
      render('glass', glass)
      if (layout.some((t) => t.kind === 'modal')) {
        const progressiveKey =
          sceneKey +
          ':' +
          [...document.querySelectorAll<HTMLButtonElement>('.notebook-toolbar button')]
            .map((b) => b.className + ':' + b.disabled)
            .join(';')
        if (progressiveKey !== this.progressiveVersion || !this.buffers[3].width) {
          const underlay = this.underlay!
          if (underlay.width !== source.width || underlay.height !== source.height) {
            underlay.width = source.width
            underlay.height = source.height
          }
          const ctx = underlay.getContext('2d')!
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.drawImage(source, 0, 0)
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          this.paintControls(ctx)
          gl.bindTexture(gl.TEXTURE_2D, this.underlayTexture!)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, underlay)
          let input = this.underlayTexture!,
            inputScale = dpr,
            previousSigma = 0
          for (let level = 0; level < 4; level++) {
            const sigma = 1.5 * Math.pow(2, level),
              scale = Math.pow(0.5, level)
            input = this.gaussian(
              input,
              width,
              height,
              inputScale,
              scale,
              Math.sqrt(sigma * sigma - previousSigma * previousSigma),
              2 + level * 2,
            )
            inputScale = scale
            previousSigma = sigma
          }
          this.progressiveVersion = progressiveKey
        }
        render('modal', this.underlayTexture!)
      }
    } catch (error) {
      this.fallback(String(error))
    } finally {
      this.previous = now + Math.max(0, performance.now() - renderStarted)
    }
  }
  dispose() {
    this.fallback()
    this.targets.clear()
    if (this.gl) {
      for (const b of this.buffers) {
        this.gl.deleteTexture(b.texture)
        this.gl.deleteFramebuffer(b.frame)
      }
      if (this.texture) this.gl.deleteTexture(this.texture)
      if (this.underlayTexture) this.gl.deleteTexture(this.underlayTexture)
      if (this.program) this.gl.deleteProgram(this.program)
      if (this.blurProgram) this.gl.deleteProgram(this.blurProgram)
      if (this.fixedBlurProgram) this.gl.deleteProgram(this.fixedBlurProgram)
    }
    this.gl = undefined
    this.scene = undefined
    this.underlay = undefined
    this.output = undefined
    this.buffers = []
    this.failed = false
    this.dirty = true
    this.signature = ''
    this.sceneVersion = ''
    this.filteredVersion = ''
    this.progressiveVersion = ''
  }
}
const BackdropContext = createContext<GlassBackdrop | null>(null)
export function GlassBackdropProvider({
  backdrop,
  children,
}: {
  backdrop: GlassBackdrop
  children: ReactNode
}) {
  return <BackdropContext.Provider value={backdrop}>{children}</BackdropContext.Provider>
}
export function GlassRefraction({ kind = 'glass' }: { kind?: Kind }) {
  const backdrop = useContext(BackdropContext),
    ref = useRef<HTMLCanvasElement>(null)
  useEffect(
    () => (backdrop && ref.current ? backdrop.register(ref.current, kind) : undefined),
    [backdrop, kind],
  )
  return backdrop ? (
    <canvas
      ref={ref}
      className={kind === 'modal' ? 'modal-shader-background' : 'glass-refraction'}
      data-glass-renderer="webgl"
      aria-hidden="true"
    />
  ) : null
}
