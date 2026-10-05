# First optimization results

Recorded 2026-10-05. This is a software-renderer comparison, **not an achieved physical-device budget**. The app now has shared native label layout and true progressive Gaussian blur. Their correctness tests are prerequisites for these measurements.

## Changes made

- Reuse translated body polygons once per simulation scope/step. Use exact analytic Euclidean box contact for node pairs; groups and other distance modes retain the convex solver. A seeded 10,000-case comparison checks gap and normal equality.
- Precompute clearance segments and use scalar distance arithmetic, removing temporary vectors and repeated square roots during connection trimming.
- Evaluate quadratic/cubic Beziers directly, preserving their equations.
- Cache browser-rasterized native text; camera/object translation does not recapture it. Retain fractional box dimensions to preserve wrapping.
- Compile modal programs only when needed, cache GPU limits and release every linked shader/resource on teardown or context recovery.
- Draw all glass into an atlas before making a single WebGL-to-Canvas2D transfer.
- Limit progressive convolution buffers to the affected strip plus kernel support.
- Where available, keep progressive intermediate pixels in linear half-float storage and pair adjacent Gaussian taps. This avoids repeated color conversions and reduces texture samples without changing weights or radius.

The optical preset, refraction, frosting tap count, interaction timing and physics solver cadence remain unchanged. The previous fixed blur pyramid is replaced by true variable convolution, so the modal comparison includes a quality change.

## Repeatable harness

Chromium 151 headless on Windows with software SwiftShader; editor viewport 880 × 800, DPR 1. Each steady-state fixture runs for approximately six seconds after the actual shader output is ready. No screenshots or other browser tests run concurrently. Each fixture here has one edge per object and no groups. This is one before/after sample set; variance across hardware and repeated runs still needs measurement.

| Fixture                          | Before p95 frame CPU | After p95 frame CPU | Reduction |
| -------------------------------- | -------------------: | ------------------: | --------: |
| 50 objects, reduced transparency |             264.7 ms |             51.3 ms |       81% |
| 50 objects, glass                |             284.3 ms |            195.5 ms |       31% |
| 150 objects, glass + modal       |            2063.3 ms |           1082.5 ms |       48% |

Frame CPU includes JavaScript, submission and any synchronous driver/transport work. It is not an asynchronous GPU execution measurement. With 150 objects and the modal, software-renderer p95 remains over one second; this workload is nowhere near the proposed 60fps hardware goal in this environment.

The isolated progressive storage optimization lowered the same modal fixture's p95 from 1544ms with dense display-space intermediates to 1083ms with paired linear half-float intermediates. Full glass remains the dominant software-renderer cost.

Raw local outputs: `preview/qa/performance/before-shared-rendering.json`, `dense-progressive-before-float.json` and `software-chromium.json`. Reproduce with the preview running and `npm run verify:performance`. The harness now asserts completed atlas transfers and real progressive-kernel work, rejecting measurements of CSS fallback or pending text capture.

## Next measurements and remaining targets

The [performance goals](PERFORMANCE-GOALS.md) remain targets. Next, profile physical iPhone Safari and Chromium hardware to separate GPU execution from atlas transfer, then measure startup/first glass, p95 input latency, repeated menu cycles, retained memory and texture allocation. Use five repeated runs and a sustained-use pass.

Likely next work: source-region/texture transport costs, settled simulation scheduling, source invalidation and broad-phase scaling. Optional module splitting and initial-load transfer remain unoptimized in this pass; existing production assets already have content-hashed cache names. Do not reduce material quality to conceal a bottleneck.

See [rendering](RENDERING-PIPELINE.md) for architecture, numeric blur checks and native label screenshot comparisons.
