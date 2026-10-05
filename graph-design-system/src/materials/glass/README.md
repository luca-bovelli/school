# Glass material

The approved material is defined in `preset.ts`. Runtime objects supply only their rendered CSS width, height, uniform corner radius and lighting brightness. Cap height is the resolved radius, so centre thickness is twice that radius.

## Use in Graph Notes

The existing provider binds CSS materials automatically, including portals:

```html
<button class="glass-material my-control">My control</button>
```

```css
.my-control {
  width: 160px;
  height: 40px;
  border-radius: 20px;
  --glass-lighting-brightness: 1;
}
```

`data-material="glass"` is an equivalent opt-in. Existing `material-glass` and `material-glass-active` classes and `GlassButton`/`ContextMenu` components use this renderer too. Plain elements need no canvas, per-element JavaScript or shader properties.

Set `--glass-lighting-brightness` on the document root to tune all controls, or on a container/element to override it. It is a nonnegative multiplier; zero removes only the rim lighting. Fonts, icons, focus states, hover pills and content remain native DOM above the material.

Use one uniform circular CSS radius. The resolver handles pixels, percentages and uniform scaling, and clamps the radius to half the smaller rendered dimension. Zero radius produces a flat square film. The analytic shader owns the silhouette; avoid CSS overflow/clip masks on the material host that would force a different contour. An outer wrapper may still clip a scrolling toolbar.

## Use with another scene

Import `glass.css` and create one shared adapter, then bind a root:

```ts
import {
  GlassBackdrop,
  attachGlassMaterials,
} from "@graph-notes/design-system/glass";
import "@graph-notes/design-system/glass.css";

const backdrop = new GlassBackdrop();
const detach = attachGlassMaterials(backdrop, document);

// In your scene's existing render loop. Paint CSS-pixel screen coordinates.
backdrop.update(
  viewportWidth,
  viewportHeight,
  now,
  (ctx) => {
    paintYourScene(ctx);
  },
  sceneVersion,
);

// On teardown:
detach();
backdrop.dispose();
```

With React, `GlassBackdropProvider` performs the CSS binding and preserves explicit `GlassRefraction` canvases. It shares the same scene adapter. Change `sceneVersion` when graph content or camera geometry changes.

The scene must be supplied by the app: browsers cannot directly sample arbitrary DOM pixels into a WebGL shader. Graph Notes already supplies its graph texture. Without a provider/adapter, the CSS material remains a conventional translucent fallback.

## Frozen preset

| Parameter                      | Value            |
| ------------------------------ | ---------------- |
| Shape n                        | 2                |
| Cap flatness                   | 0.8              |
| Lighting z scale               | 0.04             |
| Index of refraction            | 1.46             |
| Micro-slope standard deviation | 0.01             |
| Gap to background              | 0 CSS px         |
| Rim gain                       | 0.14             |
| Initial brightness multiplier  | 1                |
| Display-space coating          | #4C4C4C at 42%   |
| Transmission tint, linear RGB  | 0.88, 0.89, 0.91 |

Brightness is intentionally editable; all other optical values come from the one frozen preset. The lab remains the visual/math reference with these values as its defaults. The darker coating is derived from observed black/white endpoints; Apple documents an adaptive regular material, without a fixed RGBA recipe.

## Source layout and pipeline

- `preset.ts`: approved optical values and units.
- `geometry.ts`: CSS box/radius/brightness resolution.
- `binding.ts`: discovery, lifecycle and native DOM canvases.
- `../../shapes/squircle.glsl`: shared smooth symmetric axis and analytic derivative for glass and modal masks.
- `shaders/geometry.glsl`: cap inversion, three-dimensional solid and analytic normals.
- `shaders/optics.glsl`: front/rear intersection, Snell refraction and dielectric Fresnel.
- `shaders/frosting.glsl`: analytic local ray differentials, covariance and symmetric 24-tap elliptical filtering.
- `shaders/material.glsl`: transmission and the approved normal-based rim.
- `shaderSources.ts`: GLSL assembly from the preset.
- `GlassBackdrop.ts`: one WebGL context/atlas, cached live scene and linear-light mip pyramid.
- `modalShaders.ts`: true axis-dependent variable Gaussian blur and dialog composition.
- `linearBlur.ts`: capability-tested half-float storage for exact paired Gaussian taps.
- `webglProgram.ts`: shader compilation and temporary-resource ownership.
- `../../rendering/`: reusable native-label cache and SVG primitive adapter.
- `primitives/GlassRefraction.tsx`: thin React bindings.

For an axis half-extent a and c=a-r, let H(t)=t+sqrt(t²+(r/n)²). The normalized axis is
`A(x) = [H(x-c)² + H(-x-c)² - 2H(-c)²] / D`, where D makes A(a)=1.
Opposing smooth hinges remove the centre crease. At a=r, A(x)=x²/r² exactly. The same axis equation defines x, y and z; normals use analytic derivatives, not pixel differences.

The shape is `Ax + Ay + Bf(Az) = 1`, with `Bf(v)=(1-f)v/(1-fv)`. Z cap height is r. Optical normals are unscaled; only the lighting normal uses inverse-transpose z scaling. The rim formula remains `abs(Ny)*(1-abs(Nx))`.

The renderer converts the scene to linear light, propagates micro-slope covariance through locally planar interfaces and filters the refracted background with an elliptical footprint. Both Fresnel interfaces attenuate transmission. It composites the #4C4C4C/42% display-space coating, decodes to linear light, then adds the sharp, intentionally stylized rim and encodes the output for display. No frosting blur is applied to lighting or DOM text.

This is the approved local optical approximation. Internal reflection bounces remain untraced. Rendering uses one shared GPU context, lazy shader programs, cached scene textures and a single atlas transfer per frame. The notebook scene adapter translates native primitives and browser-rasterized text, preserving label layout. [The rendering pipeline](../../../RENDERING-PIPELINE.md) covers progressive blur and cache ownership. Software profiling is recorded; physical-device GPU benchmarking remains necessary.

## Build

Bundlers must load `.glsl` as text. The project build and verification scripts already configure this for esbuild. Package sources remain editable; the generated offline HTML notebook includes all shader and CSS assets.

## Verification

With the preview running, use `npm run verify:glass` to exercise CSS discovery, live geometry and brightness, native clicks, content replacement, removal, reduced transparency and desktop/phone material rendering in Chromium and WebKit. Build-hashed manifests and screenshots are saved in `preview/qa/glass-material/`. Use `npm run verify:polish` for the coating, palette, measured arrow clearance and localized progressive blur, with screenshots in `preview/qa/material-polish/`. Run the existing editor browser suite for graph interaction and live backdrop checks.
