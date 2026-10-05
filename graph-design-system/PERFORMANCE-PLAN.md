# Performance test plan — Graph Notes

Updated 2026-10-05. The development performance harness now implements controlled scale/material/modal fixtures and bounded stage timing. The detailed device plan below still applies; hardware benchmarks have not been completed.

The concrete [performance goals](PERFORMANCE-GOALS.md) now define workload, latency, frame, payload, memory and recovery budgets. They are proposed acceptance targets, not measured achievements.

## Available harness

Build and serve the preview, then open `/performance/index.html`. Choose object/edge counts and nesting, toggle glass/modal, and run a six-second sample after one second of warm-up. Download its JSON report. It includes startup/navigation, viewport/DPR, physics, routing, DOM updates, scene painting/upload, glass passes, persistence, frame intervals and available JS heap. Diagnostic instrumentation is opt-in and absent from production globals.

`node scripts/verify-performance.mjs` checks that fixtures and metrics work in headless Chromium. Its output is a software-renderer smoke test, not a phone performance baseline. Compare hardware recordings only on the same device/browser/thermal state. Use native tools and GPU timers for the remaining categories below.

## Document/history migration baseline — 2026-10-05

Production JavaScript grows from 509,590 raw / 164,354 gzip / 142,032 Brotli bytes to 883,008 raw / 283,190 gzip / 241,783 Brotli bytes after installing the actual schema/history engine. This compares equally minified production JS builds; CSS is unchanged. Compression is a local estimate, not observed HTTP transfer or device loading time. The machine-readable record is `preview/qa/performance/history-bundle-cost.json`. The 200 KB initial JS+CSS Brotli goal is currently unmet. Loading/module-boundary work must account for this engine cost.

## Original review measurements

## What is known now

Static analysis shows repeated document serialization, continuous simulation/DOM updates, pairwise sibling forces, repeated hull rebuilds, per-edge clearance searches, full-scene texture uploads and several GPU/canvas transport stages. These are candidates, not a measured ranking.

The current local production HTML is **521,920 bytes**: 462,803 bytes of inline JavaScript and 58,702 bytes of inline CSS. Local gzip/Brotli estimates are 161,631 / 139,800 bytes. These are file/compression measurements, not observed Netlify transfer sizes or load times. The notebook build strips the gallery font face, so an embedded Montserrat font is not responsible for this editor payload.

Build SHA-256: `0341d3739cdcb6c59bbc50c28298860a49b9e17e68f55595bc5889d5cc2c7cec`.

## Measurement rules

- Test a production build. Record build hash, browser/OS version, device model, GPU renderer where available, viewport, DPR, actual rAF cadence, power mode, thermal state, fixture seed and graph size.
- Use an isolated profile/document. Run warm-up separately; repeat short scenarios at least five times and report per-run results plus median and p95/p99 where the sample count supports them. Do not average away intermittent stalls.
- Use a deterministic document generator and recorded input trajectories. Physics remains live for realistic tests. Separately freeze it only for controlled stage isolation or optical comparison, clearly labeling that run.
- Run short traces for diagnosis and uninstrumented longer runs for confirmation. Profiling, screenshot readback, forced GC and GPU synchronization can perturb the result.
- Keep existing `browserFrameCapture` screenshots as visual evidence only. They pause presentation for readback, and many QA fixtures replace clocks or engine stepping. Chromium's software rendering and desktop Playwright WebKit are useful functional tools, not physical iPhone performance evidence.
- Keep the approved glass equation/preset, group semantics and screen-space strokes unchanged when comparing optimization candidates. Re-run matching visual and interaction fixtures after every candidate.

## Device and fixture matrix

**Devices:** the actual iPhone in Safari is required. Add an older supported iPhone if available, a midrange Android phone in Chromium, desktop Chrome/Edge with integrated graphics, and real macOS Safari when available. Use the normal hardware renderer for timing. Include 60Hz and higher-refresh devices, but evaluate against the browser's observed cadence rather than the panel's advertised refresh rate. Test phone portrait/landscape and desktop 1080p/large high-DPI windows.

**iPhone tooling:** native Safari remote inspection uses a connected Mac. This workspace runs on Windows; if no Mac is available, the next turn can add on-device timing export and use high-frame-rate video for presentation checks, with clearly reduced diagnostic coverage. Desktop Playwright WebKit cannot replace that hardware evidence. [WebKit remote inspection setup](https://webkit.org/web-inspector/enabling-web-inspector/).

**Graphs:** 5, 50, 150, 300 and 500 objects; flat siblings, many small groups, one large group, and nesting depths 1/5/10, with depth-30 validation-boundary tests separately. Use disconnected, sparse, hub and denser connection fixtures; vary edge count independently of node count. Add long multiline titles, large note bodies, empty/unnamed groups, selected objects and mixed selected nodes/groups. The current importer caps objects at 500; larger fixtures are future-capacity experiments, not claims of supported usage. Edge/text limits must be decided because the current object limit does not bound them.

**Glass:** normal three toolbar segments, context menu, one sheet, several moving controls, and a separate reusable-component stress fixture with 10/30/60 surfaces. Vary glass pixel area as well as surface count. Test high contrast, reduced transparency and reduced motion separately. These modes legitimately change rendering work and should not be mixed into the full-material baseline.

Use a small representative set routinely; use the larger matrix nightly/on release rather than a full Cartesian product on every change.

## Tests and measurements

### 1. Cold and warm startup

**Scenarios:** empty/new browser profile, small saved graph, 500-object saved graph, invalid-save quarantine; cold HTTP cache, repeat navigation, browser back/forward restoration; realistic mobile network and CPU conditions.

**Measure:** actual request bytes/compression and TTFB, HTML/JS parsing and evaluation, initial validation/engine setup, first React commit/layout, first useful graph paint, first shader compile/link, first correctly refracted frame, and the first input that can be handled normally. Record both graph-ready and glass-ready times; a black screen or first DOM paint is insufficient evidence of a ready editor. Test whether opening the first modal causes a second startup stall.

**Tools:** Chrome Network and Performance traces; Safari Web Inspector Timelines for JavaScript/layout/paint. Add a small set of proposed `performance.mark/measure` stages only in the next implementation turn. [Chrome Performance reference](https://developer.chrome.com/docs/devtools/performance/reference), [WebKit Timelines](https://webkit.org/web-inspector/timelines-tab/).

**Decisions informed:** separately cacheable app assets, library tree shaking, lazy panel/modal shader code, avoiding unrelated gallery builds and startup work. Lighthouse can provide a coarse loading check, but it does not exercise the graph or measure sustained rendering.

### 2. Interaction latency and frame pacing

**Scenarios:** drag note and child group, cross a group boundary and release during/after preview, long-press connection, draw to a group, shift-click and touch chord selection, box selection, pinch/wheel zoom, canvas pan, toolbar horizontal scroll, context-menu entrance/hover/press, sheet open/close/header drag and keyboard appearance.

**Measure:** event-to-state-update, state-update-to-presentation, input delay, frame-interval distribution, dropped/partially presented frames and longest stall. Track glass screen-coordinate sampling relative to its moving host: a smooth DOM transform with stale refraction pixels is still a failure. Track graph text bounds/camera while a sheet animates so performance work cannot reintroduce the previous background bounce/reflow.

Use browser trace interaction tracks for discrete actions. Event Timing excludes continuous moves/wheel/drag, so INP alone cannot establish drag or zoom quality; correlate raw input timestamps, frame commits and trace screenshots, with a high-frame-rate camera test on the phone where exact presentation latency matters. A rAF timestamp does not prove the GPU displayed a completed frame. [W3C Event Timing](https://www.w3.org/TR/event-timing/), [Chrome interaction tracing](https://developer.chrome.com/docs/devtools/performance/reference).

**Initial targets to agree on:** no routine stalls over 50ms; direct gesture feedback within roughly two refresh intervals at p95 for representative graphs; sheet/menu actions should visibly start within 100ms. At 60Hz a frame interval is 16.7ms; at 120Hz it is 8.3ms. These are proposed goals, not results or guaranteed limits. Preserve the intentional 30fps stationary glass-source budget separately from per-frame moving-surface geometry updates.

### 3. CPU stage isolation and graph scaling

Instrument coarse stages with sampled measurements, not marks inside every point/edge loop:

1. Input/hit testing and membership preview/projection.
2. Physics steps, number of steps per presentation, and raw/visual hull rebuild counts.
3. Ports/brackets, curve generation and endpoint-clearance searches.
4. DOM measurements and SVG/DOM writes.
5. Backdrop signature construction, graph 2D painting and persistence serialization.

Report elapsed CPU time, allocation/GC activity, call counts and scaling against node/edge count and nesting. Distinguish p95 frame cost from the time for a single solver step. Include a 500-sibling flat scene: pairwise work can dominate there even with no glass changes. Include a connected hub/dense scene to expose clearance/bracket costs. Include deeply nested child dragging to expose projection and repeated hierarchy traversals.

**A/B isolation:** full application; same fixture with the existing reduced-transparency mode; physics-only/no presentation; static geometry with active glass; and active physics with static glass source. Isolation runs identify costs and must be followed by a fully live run. Do not compare mock-physics screenshot fixtures to real simulation FPS.

**Decisions informed:** revisions instead of signatures, indexed hierarchy, redundant rebuild removal, cached endpoint geometry, spatial force acceleration, worker feasibility. A worker needs measured input/serialization overhead as well as solver throughput.

### 4. GPU, shader, upload and composition costs

**Scenarios:** static graph behind glass, moving graph behind static glass, moving glass across a static graph, both moving, sheet/progressive blur, all three at high DPR/large viewport, many target surfaces.

**Measure separately:** source-paint CPU time; texture-upload submission; linear conversion/mipmap GPU pass; material GPU pass; progressive blur GPU passes; tile-to-2D canvas transport; compositor work and total presentation pacing. Record source/atlas dimensions, total shaded pixels, number of uploads/draws/copies, and texture reallocations. Include warm and cold shader paths.

Use asynchronous disjoint timer queries where supported and discard samples marked disjoint. Record missing support; do not report CPU submission duration as GPU execution time. Avoid `gl.finish()` or synchronous pixel reads in ordinary timing runs. Browser traces and controlled A/B runs are the fallback when GPU timer queries are unavailable. [GPU timer query documentation](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query).

Cache capability queries outside the measured hot path. Inspect whether cross-canvas copies and DOM texture uploads create synchronization costs on each target browser rather than assuming their behavior is identical. [Mozilla WebGL guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).

**Decisions informed:** atlas layout/paging, persistent texture storage, source-region culling, alternative presentation transport, lazy modal programs and capability-based resolution budgets. Shader tap count/optical approximation changes come only after these costs are quantified and visual fidelity has an explicit acceptance test.

### 5. Memory and lifecycle reliability

**Scenarios:** repeated add/edit/duplicate/delete/import, deletion followed by ID reuse (new objects must not inherit deleted velocities/caches), 60-entry undo/redo history with large note bodies, 100 menu/sheet cycles, repeated resize/orientation changes, mount/unmount of one and two editors, and a 10-minute mixed editing session.

**Measure:** retained JS heap after idle/diagnostic GC, allocation rate, DOM nodes, detached elements, event listeners, active canvases/observers, WebGL resource creation/deletion counts and estimated texture bytes. Heap snapshots are diagnostic runs, not low-overhead timing runs. [Chrome Performance Monitor](https://developer.chrome.com/docs/devtools/performance-monitor), [WebKit memory timelines](https://webkit.org/web-inspector/timelines-tab/).

GPU allocation estimates must include full viewport source textures, the power-of-two linear texture and its mip chain, atlas, progressive blur buffers and per-target 2D backing stores. An RGBA8 texture's base level costs width × height × 4 bytes; a full mip chain adds about one third. For illustration, a 4096×2048 RGBA8 material texture is 32MiB before mipmaps. This is a lower-bound allocation estimate, not a browser-exposed exact VRAM reading.

**Acceptance:** resources plateau after warm-up and return after unmount; observer/listener/canvas counts do not grow with cycles. Set a history byte budget after real document distributions are measured, not just a fixed entry count.

### 6. Idle, background and sustained phone behavior

**Scenarios:** settled graph with no selection, selected animated dots, open sheet with live physics, reduced motion, hidden tab/app switching, screen lock/resume, and 20 minutes of repeated editing/dragging on a phone. Compare normal and low-power mode without conflating the two results.

**Measure:** CPU duty cycle, work per second, rAF/physics/render/save counts, thermal frame degradation and observed battery impact under repeatable conditions. Safari's CPU timeline helps identify persistent activity relevant to energy use; phone temperature/battery observations still need controlled real-device runs. [WebKit CPU Timeline](https://webkit.org/blog/8993/cpu-timeline-in-web-inspector/).

**Acceptance:** a settled unselected graph should approach idle after the intended sleep policy is implemented; visible selection may continue a lightweight contour animation. Hidden/resumed tabs must not produce an unbounded catch-up step, lose a draft or get stuck in a gesture. Avoid interpreting a browser-throttled hidden-tab frame rate as an application regression.

### 7. Failure, capacity and recovery behavior

Inject shader compile/link failure, context loss during initialization/drawing, extension absence, low texture limits, large atlas overflow, storage quota failure, malformed/oversized imports and pagehide during editing. Then restore valid conditions.

**Measure:** failure detection/recovery latency, cleanup counts, frame-loop continuity, whether the fallback leaves readable and usable controls, and whether graph/draft/history data survives. Specifically verify that removing an atlas-overflow target restores full glass without a page reload. Test a frame-stage exception separately: a React error boundary does not automatically catch rAF callback errors.

**Acceptance:** no silent loss of saved data or permanent invisible controls; recoverable failures recover; unsupported conditions produce an intentional fallback. Normal performance results should distinguish full shader rendering from fallback rendering.

### 8. Visual fidelity and reusable-library integration

Use the existing screenshot approach for correctness at fixed geometry/time. Verify optical silhouette, lighting/refraction consistency, width/height at 2r, text wrapping, progressive blur without grid/seams, screen-space dotted strokes and endpoint clearance. Include DPR 1/2/3 and browser zoom/viewport cases. Screenshot readback stays outside live timing runs.

Use a separate host application to mount two editors, many plain glass components and unrelated controls, with scoped themes/portals and repeated unmounts. Measure consumer bundle bytes and mount cost from a packed library, not just this all-in-one editor. Check style leakage, keyboard ownership, accessibility names/focus and reduced-motion/transparency behavior. Keyboard and VoiceOver validation are correctness gates alongside the performance measurements.

## Proposed reporting and release gates

A benchmark record should contain the build hash/environment/fixture metadata, raw samples and trace links, p50/p95/p99 frame and interaction timings, CPU-stage times, supported GPU timings, memory/resource counts, exceptions/fallback events and the visual-baseline identifier. Store results by build/device so a change has a real before/after comparison.

- **Every relevant change:** strict types and model regressions, focused Chromium/WebKit interactions/visuals, reproducible loading/bundle-size comparison and short stable-hardware benchmark smoke tests once established.
- **Before a release:** real iPhone Safari and Android gesture/material runs, representative 500-object stress, context/storage recovery and an extended lifecycle/thermal run.
- **Initial regression policy:** flag changes larger than roughly 10% that exceed normal run-to-run variation; investigate trace evidence before failing noisy hardware CI. Treat new data corruption, unrecoverable rendering failure, visual drift or input stalls as failures regardless of average FPS.

The first deliverable of the optimization turn should be a baseline report and ranked cost breakdown. That evidence determines whether the next change belongs in graph algorithms, DOM invalidation, loading, GPU bandwidth, or shader arithmetic.
