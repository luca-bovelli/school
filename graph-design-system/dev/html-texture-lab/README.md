# HTML texture feasibility test

A retained feasibility experiment from before the shared-rendering migration. It is isolated from the production app. The current editor uses cached native label tiles and shared SVG primitives; see [the rendering pipeline](../../RENDERING-PIPELINE.md).

Build with node scripts/build-html-texture-lab.mjs, then open
http://127.0.0.1:4178/qa/html-texture-lab/index.html with the existing preview server.
Run node scripts/verify-html-texture.mjs for Chromium and WebKit, or pass one engine name.

SnapDOM 3.3.0 is downloaded into the ignored preview directory. It is not an
application or library dependency. The build records its SHA-256. No PNG encoding
or CPU pixel readback is used by the capture-to-texture path; readback exists only
in verification. The glass renderer imports the existing material without changing
its equations, preset, resolution policy or production code.

The native source includes HTML node labels, line wrapping, formatted text,
an embedded variable font, Arabic, an emoji and an SVG text path. The glass host
is outside the captured source so it cannot capture its own output.
Layout reconciliation is enabled in SnapDOM. Reduced transparency is explicitly
disabled in this experiment to exercise the shader even on test hosts requesting it.

## Evidence and limits

Generated screenshots, difference images and reports are in
preview/qa/html-texture-lab/.

- GPU identity compares captured canvas pixels with the WebGL pass-through output.
- Screenshot comparison separately checks actual native HTML against that output.
  Passing GPU identity alone does not establish HTML fidelity.
- Changed-scene timings change both text and transforms on each capture. They do
  not measure only unchanged-cache hits.
- Upload timings include a diagnostic gl.finish() wait. This is not a proposed
  production synchronization policy.
- Motion reports how many animation frames advance while an asynchronous capture
  runs. At most one capture is in flight.
- Screenshots require the real material readiness flag. The normal CSS glass
  fallback does not count as a working shader.
- These are Windows headless browser diagnostics. The phone viewport/DPR fixture
  is not physical iOS, and these times are not hardware performance baselines.

First measurements (8 changing captures per fixture):

| Engine / fixture                | Capture median | Capture p95 | Upload and completion median |
| ------------------------------- | -------------: | ----------: | ---------------------------: |
| Chromium / desktop DPR 1        |          35 ms |       50 ms |                         6 ms |
| Chromium / phone viewport DPR 3 |          55 ms |       64 ms |                        40 ms |
| WebKit / desktop DPR 1          |         120 ms |      153 ms |                         2 ms |
| WebKit / phone viewport DPR 3   |         304 ms |      327 ms |                        16 ms |

GPU upload/pass-through was byte-identical in all four fixtures. The aligned
desktop WebKit screenshot was also pixel-identical for this fixture. Other
fixtures differed: Chromium used coloured subpixel antialiasing in native HTML
but grayscale rasterization in the texture; DPR 3 WebKit also differed at fine
text/contour edges. Inspect the native/texture/difference contact sheets rather
than treating an average pixel metric as proof of visual equality.

This establishes a working HTML-to-texture mechanism, not a general-purpose live
backdrop solution. Fresh captures are currently too slow here to assume a capture
for every animation frame. Native phone timing and fidelity, fractional transforms,
larger scenes, scrolling, dynamic CSS and native editing/selection still need
evaluation before production adoption.
