# Rendering pipeline — CSS glass material

The editor now uses the approved glass-lab material. The single optical preset is in `src/materials/glass/preset.ts`; CSS supplies each object’s rendered width, height, uniform radius and lighting brightness. See [the material API and math](src/materials/glass/README.md) for usage and the source layout.

## Glass pipeline

1. **Live scene.** Paint graph geometry and text into one app-owned screen-space texture. Nodes and groups remain matte. A scene version caches unchanged content. Browsers cannot give WebGL arbitrary DOM backdrop pixels; the graph provides its own scene.
2. **Linear-light source.** Convert the scene from sRGB once per changed scene into a power-of-two linear-light texture with mipmaps. There is no fixed Gaussian glass preblur.
3. **Analytic geometry.** Resolve CSS dimensions and radius, then evaluate the same smooth symmetric axis equation in x, y and z. Shape n is 2 and cap flatness is 0.8. Cap height equals the CSS radius, making centre thickness twice that radius. Analytic derivatives produce surface normals. Opposing smooth hinges remove the centre crease and reduce exactly to a quadratic when an axis half-extent equals the radius.
4. **Two-interface refraction.** Trace the centre viewing ray into index-1.46 glass and out through the curved rear interface. Eighteen bisection steps locate the rear crossing. The gap to the background is zero CSS pixels. Exact dielectric Fresnel terms at both interfaces attenuate transmission.
5. **Ray-based frosting.** Independent Gaussian micro-slope distributions at both interfaces have standard deviation 0.01. Analytic Snell ray differentials propagate their covariance to the backdrop. A symmetric 24-tap elliptical footprint filters the linear-light background; mipmap prefilter variance is accounted for. This local approximation changes the refracted sampling footprint rather than blurring the finished glass.
6. **Coating and sharp rim.** Apply the measurement-derived dark coating, #4C4C4C at 42%, in display-space alpha. Decode it back to linear light before adding the lighting. This is a UI coating, separate from optical absorption. Scale only the lighting geometry along z by 0.04, using inverse-transpose normal transformation. Add `0.14 × brightness × abs(Ny) × (1 - abs(Nx))` after transmission. The rim is intentionally stylized, fixed to the shape, and never frosted. Brightness is the inherited CSS property `--glass-lighting-brightness`, initially 1.
7. **Native composition.** Encode the output for display, render surfaces in one shared WebGL atlas and copy each region to its DOM canvas. The opaque interior replaces the backdrop once; alpha is limited to analytic edge coverage. DOM text, icons, focus and hover feedback remain sharp. Active material disables CSS backdrop blur and painted pseudo-element highlights.

One `.glass-material` class or `data-material="glass"` attribute opts a native element in. The provider detects additions and removals, including portals; geometry and brightness changes update the existing registration. Existing controls share this material. The shader owns the silhouette, so material canvases do not inherit a rounded-rectangle clip.

## Progressive modal blur

A modal registers one viewport-sized shader canvas in the native dialog's top layer, behind its sharp content. Its input includes the graph and rendered toolbar surfaces and icons. The panel is excluded by a rounded distance field. The canvas is fixed at the viewport origin, outside `.sheet-panel`. Only that inner panel translates during entry, exit or header dragging; the shader mask follows its measured bounds, while backdrop pixels never inherit its transform.

The underlay is filtered into an **isotropic Gaussian pyramid**. Three successive levels have nominal standard deviations of 3, 6 and 12 CSS pixels, at resolutions of 1, 0.5 and 0.25 pixels per CSS pixel. Each level applies a normalized 17-tap convolution along each axis. Taps stay one source texel apart. Incremental variance is the difference between the squared standard deviations of adjacent levels. Both axes are filtered before downsampling.

One final fragment shader evaluates a smooth proximity field, toward the right-side panel on desktop and toward the bottom sheet on phones. That field chooses a sigma from 0 to 12 CSS pixels. Desktop blur starts at most 240px left of the panel; phone blur starts at most 160px above the sheet. Areas farther away use the original sharp texture. It interpolates neighboring filtered textures in linear light using Gaussian variance. This approximates the intermediate Gaussian kernel without sparse, stretched tap grids. These are GPU-convolved textures sampled by one compositor, with no stacked CSS blur layers or blurred DOM copies.

The pyramid has a separate cache. Movement of the panel does not rerun convolution of an unchanged underlay. Decorative dot motion beneath an open panel does not invalidate it; changes to the live graph layout do. The panel's native backdrop has no CSS blur. With unavailable WebGL or Reduce transparency, a simple dark scrim is used.

## Verification and limits

The focused material checks and desktop/phone screenshots are in `preview/qa/glass-material/`. Their manifests record the exact notebook build hash. The editor browser suite also verifies that a real graph node moving behind a control changes its sampled glass pixel, and checks transparency fallback and native interactions.

The earlier `preview/qa/visual-audit/` catalogue documents the preceding shader; its older build hash must not be treated as evidence for this material. Current reproduction: build the package, run the preview, then run `npm run verify:glass` and the editor browser verification.

This renderer retains the approved locally planar ray-differential approximation and omits internal reflection bounces. Output is capped at 1.5 device pixels per CSS pixel and aligned with presentation frames when a surface moves; stationary surfaces retain their 30fps scene budget. Unchanged scenes and surfaces are reused. These are rendering choices, not hardware performance measurements. Physical-device performance and actual iOS Safari gesture verification remain separate follow-up work.

## Shared matte geometry and selection

The native rounded boxes in the editor use the same n=2 normalized axis equation as glass. `src/shapes/squircle.ts` traces the contour with adaptive geometric subdivision (0.025-unit chord error), then shares it between CSS clipping, graph node geometry and SVG/canvas rendering. CSS dimensions and radius still control component shape. `binding.ts` observes inserted and resized controls, cards and panels. The modal clips only its native surface, leaving its progressive backdrop at viewport size; its two drop shadows live outside the silhouette.

Nodes and groups use `DottedContour.tsx` for one dotted SVG treatment and one matching canvas painter. Dot length, spacing, width and animation come from a single configuration. Both are drawn inside SVG world transforms with non-scaling strokes; node contours no longer inherit an HTML/CSS scaling transform. Nested groups have no fill.

Connection trimming measures Euclidean distance from those actual node contours or bracket paths, leaving **4 graph units** at either end. Arrowheads use an **8-unit length and 4-unit half-width**, independent of connection stroke width, so they shrink with the graph when zooming out. The dot grid is world-aligned with screen-sized dots and doubles its world interval at small zooms to avoid an excessively dense background.

Modal opening translates only the panel; its opacity stays constant. Blur sigma and dimming scale continuously with panel progress, around a fixed final-position field. The host containing the viewport backdrop is never translated. Focus is applied after the dialog opens with `preventScroll: true`, and editor inputs do not focus prematurely during mounting.

`arrowhead.ts` defines one explicit arrowhead path for SVG and canvas. It does not use SVG markers; this avoids the WebKit marker disappearance observed after zoom changes. Its stroke is 1.4 screen pixels in both SVG and canvas. The 8-unit geometry still follows graph zoom; a zoom-adjusted half-stroke inset keeps the rounded tip inside the connection clearance envelope.

Moving control bounds are measured every frame before the unchanged-signature check. The shader receives the current screen rectangle during toolbar scrolling, whole-control press scaling, context-menu entrance and sheet translation. The modal canvas stays fixed; only its exclusion mask follows the separate animated panel. Geometry measurements include ancestor scale, and the native mask respects each CSS corner independently, including square mobile-sheet bottom corners.

Closed dotted contours fit the screen-space perimeter to an integral number of repeats. A shared presentation clock advances the SVG and texture-painter phase continuously, without a CSS dash-animation seam or a second independent pattern. Native node labels are measured with DOM Ranges once per text/layout/style change; the backdrop painter uses those line positions rather than performing its own wrapping.

Context-loss listeners are installed before shader compilation. A loss during the initial link can therefore recover, reusing the original canvas/context and rebuilding GPU resources before clearing the fallback. Control press and pill transitions use native CSS; glass bounds include their live ancestor scale.
