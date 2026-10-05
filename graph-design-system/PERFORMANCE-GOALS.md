# Performance goals

Proposed 2026-10-05. These are acceptance targets, not achieved results. The approved material and graph interactions are correctness gates for every optimization.

## Reference workloads

- Phone: full glass, 150 objects and 300 edges, mixed groups up to depth 5, normal note text, portrait DPR 3. Benchmark on an actual supported iPhone in Safari and a midrange Android device in Chromium.
- Desktop: full glass, 500 objects and 1,000 edges, nesting up to depth 10, 1080p viewport and integrated graphics. Validate on actual Chromium and Safari hardware.
- Stress: 500 objects / 2,000 edges, large text bodies and depth 30. This is a capacity/recovery check, not the phone 60 fps target.
- Reusable controls: 30 visible glass surfaces, including moving surfaces and one progressive-blur sheet. Measure by shaded pixel area as well as surface count.

Record the actual device/browser/OS, observed refresh cadence, viewport, DPR, network, renderer, build hash, fixture and thermal state. Five repeated runs; keep raw samples. Headless software-renderer reports cannot establish the hardware goals.

## Targets

| Aspect | Ambitious target | Measurement |
| --- | --- | --- |
| Cold loading | Usable graph within 1.5 s; full glass within 2 s | Fresh cache, controlled 10 Mbps / 80 ms RTT; actual phone CPU; small saved graph |
| Warm loading | Usable graph within 500 ms | Warm HTTP cache, small saved graph |
| Large saved document | 500-object editor ready within 1 s warm | Validation, projection, first useful frame, controls responsive |
| Initial transfer | JS + CSS <=200 KB Brotli | Actual production response bytes; optional panels excluded until needed |
| Direct manipulation | p95 input-to-visible response <=33 ms; p99 <=50 ms | Drag, pan, zoom, chord selection and moving refraction; native presentation evidence |
| Frame pacing | >=95% of active frames within one refresh interval plus 2 ms; p99 <=33 ms at 60 Hz | Full live phone/desktop reference workloads; no screenshot capture during sampling |
| High refresh | 120 Hz on desktop for 150 objects / 300 edges where browser cadence permits | p95 main-thread work <=4 ms and frame intervals <=10.3 ms |
| Menus and sheets | Visible response <=50 ms; first use introduces no task >50 ms | Cold and repeated open/close, scroll and keyboard appearance |
| Main-thread work | p95 <=6 ms per frame at 60 Hz | Whole app CPU; graph physics/hulls <=3 ms, routing/DOM <=2 ms, remaining <=1 ms |
| Glass GPU cost | p95 <=4 ms per active frame, including progressive blur | Asynchronous GPU timers or native traces; CPU submission time is not GPU time |
| Scene uploads | No upload on unchanged pixels; moving surfaces never sample stale coordinates | Counters, traces and motion/optical comparisons |
| Undo/redo | p95 <=20 ms on phone, <=10 ms desktop | Mixed text/topology/drag history; 500-object graph; one gesture/session per event |
| Persistence | Typical write <=5 ms; no write/serialization for unchanged state; drafts durable within 2 s and on pagehide | Storage/serialization traces, failure injection and reload |
| JS memory | Reference workload <=64 MB above empty-page baseline; stress <=96 MB | Idle retained heap where available; history <=16 MB for 60 typical edits |
| GPU allocation | Estimated live textures <=64 MB phone, <=128 MB desktop | Include scene, mipmaps, atlas, blur buffers and per-surface backing stores |
| Lifecycle | No monotonic retained growth; <=2 MB residual after 100 menu/sheet cycles | Diagnostic GC only for comparable retained-heap runs; listener/canvas/observer counts return to baseline |
| Settled idle | No physics/routing/DOM/scene upload/save work for an unselected settled graph; <=1 ms JS per second | Keep only necessary selection animation; source pixels changing beneath glass may still refresh; resume without a catch-up burst |
| Background | No app simulation/render/save loop while hidden; bounded resume | Preserve drafts, gestures and camera on visibility/page lifecycle transitions |
| Sustained use | <10% frame-cost degradation over 20 minutes on phone | Same repeatable workload, record temperature/power state; separate low-power results |
| Recovery | Usable fallback in <=1 frame when rendering fails; restored glass within 1 s after context restoration | Context loss, unsupported texture limits, storage errors; no document loss |

The texture and history byte budgets apply to the stated reference workloads; oversized text or viewport stress must be reported separately. All capacity failures must remain atomic and understandable.

## Optimization order

1. Complete unified document/history migration and record its size/timing cost.
2. Establish a production baseline and rank CPU, GPU, upload and startup costs.
3. Remove proven redundant work and improve invalidation/scheduling before changing algorithms.
4. Reduce initial download/initialization and defer optional modules.
5. Optimize measured shader transport, graph geometry or solver costs; preserve optical and interaction baselines.
6. Verify on physical devices before marking hardware goals achieved.

A target that hardware cannot meet should produce a recorded bottleneck and an explicit tradeoff, never an unlabelled visual degradation or a claimed pass based on software rendering. See PERFORMANCE-PLAN.md for the full scenario matrix and diagnostics.
