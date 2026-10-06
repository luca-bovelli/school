# Rendering pipeline

The HTML/SVG graph remains the visible, interactive and accessible renderer. The glass and modal shaders sample an app-owned texture derived from that same presentation. There is no separate text layout engine and opening a sheet never switches the visible graph renderer.

## One layout, two presentation targets

- `GraphPresentation.ts` measures fractional native border-box dimensions after React commits document changes. Measurements are independent of camera transforms and overlay animation. It presents the live SVG paths, camera, anchors and object press transforms.
- `GraphLabels.ts` captures node text with its native HTML layout and group/connection text with its native SVG layout. Curved group labels retain their actual textPath, font and offset. It never estimates glyph widths, baselines or line breaks.
- `NativeTextCache` stores browser-rasterized label tiles by content, style and shape. Translation and camera movement reuse the tiles. Curved labels share the last completed curve layout with the visible SVG while a changed shape is being captured, so both targets agree. Captures are coalesced and bounded; removed labels and unmounted editors release their tiles.
- `CanvasPrimitives` translates the actual SVG path data and computed paint into Canvas2D primitives. It shares arrowheads, brackets, contours, screen-space strokes and dotted-selection phases with SVG. `paintGraphBackdrop.ts` supplies their stacking order and transforms.
- One screen-space texture feeds all glass controls and the modal. The unaffected graph stays native underneath the transparent modal output. The shader does not move, resize, wrap or replace native labels.

The public root exports `CanvasPrimitives`, `NativeTextCache`, `rasterizeText` and `layoutBox`. Another app can provide a small scene adapter and reuse the material; it does not have to write a second typography implementation. This is an explicit primitive/label adapter, rather than an automatic capture of arbitrary third-party HTML. Custom webfonts must be embedded in standalone label SVGs by that adapter. Style changes outside the adapter's cache keys must explicitly invalidate its caches.

Text tiles use up to 3 device pixels per CSS pixel; final material output retains the existing 1.5 cap. Minor rasterization/antialiasing differences are expected. Text positioning, wrapping and curved layout are shared.

## Glass

The optical preset remains in `src/rendering/glass/preset.ts`. Add `class="glass-material"` or `data-material="glass"` within a scoped provider. Native width, height and uniform radius define the shape; `--glass-lighting-brightness` adjusts the rim. [Material API and math](src/rendering/glass/README.md) documents reuse.

1. Paint the shared native primitives and label tiles, and upload only a changed scene.
2. Decode to linear light and generate the material mip pyramid.
3. Evaluate the approved analytic squircle solid: n=2, cap flatness=.8 and cap height equal to radius. Analytic derivatives provide the normals.
4. Trace refraction through both interfaces at IOR=1.46, including Fresnel transmission and the rear intersection.
5. Propagate micro-slope covariance, roughness=.01, through the ray differentials. A 24-tap elliptical footprint frosts the refracted transmission.
6. Apply the #4C4C4C/42% coating and the separate sharp rim: `0.14 × brightness × abs(Ny) × (1 − abs(Nx))`, using lighting-only z scale=.04.
7. Draw all controls into one shared GPU atlas. Transfer that atlas to Canvas2D once, then copy its regions into the native control canvases. Text, icons, focus and hover pills remain native and sharp.

No frosting blur is applied to the rim or foreground DOM text. The optical approximation still omits internal reflection bounces. The approved material quality and tap count have not been reduced for performance.

## True progressive modal blur

`modalShaders.ts` computes a Gaussian whose standard deviation changes at each output pixel:
`sigma(position) = 12 CSS px × proximity(position) × panelProgress`.
Proximity is a smooth field along x for desktop or y for mobile. The ramp is defined once in `progressiveBlurProfile` and shared with buffer cropping. Desktop starts at most 320px left of the final panel (capped at 24% of viewport width), reaching full strength up to 96px inside it. Mobile starts at most 200px above its final sheet (capped at 22% of viewport height), reaching full strength 108px inside it. This spreads the radius increase over a wider region while retaining the 12px maximum. Entry, exit and header dragging animate the radius and dimming through the panel's measured progress.

For an axis-dependent field, this Gaussian is exactly separable **when the varying axis is filtered first**. The second pass's neighbors then all have the same sigma as its output pixel. Desktop filters horizontally then vertically; mobile reverses that order. Each kernel uses normalized source-texel taps over ±3 sigma. This is a variable convolution, not interpolation between fixed blurry images or an opacity fade over a duplicate background.

The renderer feature-tests renderable, linearly filterable half-float textures. Where supported, it decodes the source once into a pixel-aligned linear-light buffer and combines adjacent Gaussian taps using hardware bilinear interpolation. Their weights and support remain unchanged. Otherwise it uses the dense kernel with display-space intermediate storage and linear-light sampling. Both paths have a numeric reference check.

The blur buffers cover only the active region plus its convolution support. The final output is transparent where sigma is zero and inside the native panel. Its small alpha ramp antialiases only the zero-radius boundary. The canvas is fixed in the dialog top layer; the sheet panel alone translates. No toolbar, viewport, camera or label layout is modified by blur. The toolbar independently slides off screen with the panel transition.

WebGL loss or Reduce transparency uses the existing dark scrim/CSS material fallback. Before the first complete capture, the native CSS fallback remains readable. Later text captures retain the last complete GPU texture and swap atomically when ready, so editing never flashes a fallback. Texture caches use the uploaded scene revision, not the pending revision; `data-glass-source-pending` identifies the warmup state for diagnostics. Restoration rebuilds all GPU resources on the recovered context.

## Shared geometry and interaction

Native control and matte graph silhouettes use the same analytic squircle contour. Group visual padding, nested radii and membership geometry remain separate. One `DottedContour` defines node, group and marquee selection; SVG primitives carry that same fitted repeat and animated phase into the texture. Nested groups have no fill.

Connections keep 4 graph units of clearance. Arrowhead geometry follows zoom, while its 1.4px stroke stays in screen space. Brackets, previews and selected outlines use their actual native SVG paths.

Opening/closing a sheet does not stop physics. Native app bounds stay stable through keyboard/viewport changes; mobile sheets retain square bottom corners. The strong sheet shadow remains; control shadows are softer.

## Verification

Run the preview, then:

```sh
npm run build
npm run build:library
npm run verify
npm run verify:performance
```

The main suite includes shared-rendering tests and the 10,000-case analytic contact comparison. `verify:rendering` can run the rendering checks alone.

`preview/qa/shared-rendering/` contains desktop/phone screenshots, native-versus-texture comparisons, wrapped labels and four paused modal phases in Chromium/WebKit. Test-only magenta text isolates glyphs for measuring their visible bounds; it is not the application palette. Native label and canvas geometry must remain unchanged through every modal phase. A separate impulse fixture compares both blur storage paths against a directly calculated Gaussian, within 4 display channel values. Label ink bounds allow 1.5 CSS pixels for rasterization, with native layout required to remain exactly stable.

Automated WebKit phone viewports are not physical iPhone Safari testing. Software SwiftShader profiles also cannot establish mobile GPU frame-rate budgets. See [performance results](PERFORMANCE-RESULTS.md) for the measured optimization pass and remaining device work.
