import { snapdom } from "./snapdom.mjs";
import { GlassBackdrop } from "../../src/rendering/glass/GlassBackdrop";
import { attachGlassMaterials } from "../../src/rendering/glass/binding";

const source = document.querySelector("#source");
const output = document.querySelector("#texture");
const glass = document.querySelector("#glass");
const report = document.querySelector("#report");
const motion = document.querySelector("#motion");
const node = document.querySelector("#moving-node");
const gl = output.getContext("webgl", {
  alpha: false,
  antialias: false,
  preserveDrawingBuffer: true,
});
if (!gl) throw new Error("WebGL unavailable");
function compile(type, code) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, code);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}
const program = gl.createProgram();
gl.attachShader(
  program,
  compile(
    gl.VERTEX_SHADER,
    "attribute vec2 p; varying vec2 uv; void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}",
  ),
);
gl.attachShader(
  program,
  compile(
    gl.FRAGMENT_SHADER,
    "precision highp float; varying vec2 uv; uniform sampler2D scene; void main(){gl_FragColor=texture2D(scene,uv);}",
  ),
);
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS))
  throw new Error(gl.getProgramInfoLog(program));
gl.useProgram(program);
const buffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
gl.bufferData(
  gl.ARRAY_BUFFER,
  new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
  gl.STATIC_DRAW,
);
const position = gl.getAttribLocation(program, "p");
gl.enableVertexAttribArray(position);
gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
const texture = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, texture);
for (const [key, value] of [
  [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
  [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
  [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
  [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
])
  gl.texParameteri(gl.TEXTURE_2D, key, value);
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

const backdrop = new GlassBackdrop();
const detach = attachGlassMaterials(backdrop, glass);
let snapshot,
  pending,
  sceneVersion = 0,
  moveFrame = 0;
const measurements = [];
function upload(canvas) {
  const start = performance.now();
  if (output.width !== canvas.width || output.height !== canvas.height) {
    output.width = canvas.width;
    output.height = canvas.height;
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      canvas.width,
      canvas.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
  }
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  // Diagnostic only: include the GPU/driver wait instead of timing a queued call.
  gl.finish();
  const error = gl.getError();
  if (error !== gl.NO_ERROR)
    throw new Error("Texture upload WebGL error " + error);
  return performance.now() - start;
}
function show(value) {
  report.textContent = JSON.stringify(value, null, 2);
}
function capture(fresh = false) {
  if (pending) return pending;
  pending = (async () => {
    await document.fonts.ready;
    const start = performance.now(),
      startFrame = moveFrame;
    const captured = await snapdom.toCanvas(source, {
      dpr: devicePixelRatio,
      scale: 1,
      embedFonts: true,
      reconcile: true,
      invalidate: fresh,
    });
    const captureMs = performance.now() - start;
    const uploadAndWaitMs = upload(captured);
    snapshot = captured;
    sceneVersion++;
    const result = {
      captureMs,
      uploadAndWaitMs,
      framesAdvancedDuringCapture: moveFrame - startFrame,
      width: captured.width,
      height: captured.height,
      dpr: devicePixelRatio,
    };
    measurements.push(result);
    show(result);
    return result;
  })().finally(() => {
    pending = undefined;
  });
  return pending;
}
const percentile = (values, p) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
async function benchmark() {
  motion.checked = false;
  if (pending) await pending;
  const samples = [];
  for (let index = 0; index < 8; index++) {
    // Change real layout/text: this is not an unchanged-cache benchmark.
    node.textContent = index % 2 ? "Observation" : "A different observation";
    node.style.transform = "translateX(" + (index % 3) * 4 + "px)";
    samples.push(await capture(true));
  }
  const result = {
    environment: { userAgent: navigator.userAgent, dpr: devicePixelRatio },
    samples,
    changedCapture: {
      median: percentile(
        samples.map((s) => s.captureMs),
        0.5,
      ),
      p95: percentile(
        samples.map((s) => s.captureMs),
        0.95,
      ),
    },
    uploadAndWait: {
      median: percentile(
        samples.map((s) => s.uploadAndWaitMs),
        0.5,
      ),
      p95: percentile(
        samples.map((s) => s.uploadAndWaitMs),
        0.95,
      ),
    },
  };
  show(result);
  return result;
}
function frame(now) {
  if (motion.checked) {
    moveFrame++;
    node.style.transform = "translateX(" + Math.sin(now / 450) * 18 + "px)";
    if (!pending)
      capture(true).catch((error) => show({ error: String(error) }));
  }
  if (snapshot) {
    const rect = source.getBoundingClientRect();
    backdrop.update(
      innerWidth,
      innerHeight,
      now,
      (ctx) => {
        ctx.drawImage(snapshot, rect.left, rect.top, rect.width, rect.height);
      },
      String(sceneVersion) + ":" + rect.left + ":" + rect.top,
    );
  }
  requestAnimationFrame(frame);
}
let drag;
glass.addEventListener("pointerdown", (event) => {
  glass.setPointerCapture(event.pointerId);
  drag = {
    x: event.clientX,
    y: event.clientY,
    left: glass.offsetLeft,
    top: glass.offsetTop,
  };
});
glass.addEventListener("pointermove", (event) => {
  if (!drag) return;
  glass.style.left = drag.left + event.clientX - drag.x + "px";
  glass.style.top = drag.top + event.clientY - drag.y + "px";
  backdrop.invalidate();
});
glass.addEventListener("pointerup", () => {
  drag = undefined;
});
glass.addEventListener("pointercancel", () => {
  drag = undefined;
});
document.querySelector("#refresh").onclick = () =>
  capture(true).catch((error) => show({ error: String(error) }));
document.querySelector("#benchmark").onclick = () =>
  benchmark().catch((error) => show({ error: String(error) }));
document.querySelector("#title").oninput = async (event) => {
  node.textContent = event.target.value;
  if (pending) await pending;
  capture(true).catch((error) => show({ error: String(error) }));
};
document.querySelector("#show-glass").onchange = (event) => {
  glass.hidden = !event.target.checked;
  backdrop.invalidate();
};
addEventListener("resize", () =>
  capture(true).catch((error) => show({ error: String(error) })),
);
addEventListener("pagehide", () => {
  detach();
  backdrop.dispose();
});
window.htmlTextureLab = {
  capture,
  benchmark,
  measurements,
  backdrop,
  source,
  output,
  get snapshot() {
    return snapshot;
  },
};
requestAnimationFrame(frame);
await capture(true);
window.htmlTextureLab.ready = true;
