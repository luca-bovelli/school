import squircle from "../../geometry/squircle.glsl";
import { colourSpace } from "./commonShaders";
import { GLASS_PRESET as preset } from "./preset";
import frosting from "./shaders/frosting.glsl";
import geometry from "./shaders/geometry.glsl";
import material from "./shaders/material.glsl";
import optics from "./shaders/optics.glsl";

const float = (value: number) =>
  Number.isInteger(value) ? value.toFixed(1) : String(value);
const constants = [
  ["shapeSoftness", 1 / preset.shapeN],
  ["capFlatness", preset.capFlatness],
  ["lightScale", preset.lightingZScale],
  ["ior", preset.indexOfRefraction],
  ["roughness", preset.surfaceRoughness],
  ["backgroundGap", preset.backgroundGap],
  ["rimGain", preset.rimGain],
  ["overlayOpacity", preset.overlayOpacity],
] as const;

/** The renderer supplies only the CSS geometry, live scene, and lighting brightness. */
export const materialFragment = [
  "precision highp float; varying vec2 uv;",
  "uniform sampler2D sceneLinear; uniform vec2 viewport; uniform vec2 sceneSize;",
  "uniform vec4 rectangle; uniform float corner; uniform float lightingBrightness;",
  "uniform vec4 modalRectangle; uniform float panelPresent; uniform vec3 panelColour;",
  ...constants.map(
    ([name, value]) => "const float " + name + " = " + float(value) + ";",
  ),
  "const vec3 transmissionTint = vec3(" +
    preset.transmissionTint.map(float).join(",") +
    ");",
  "const vec3 overlayColour = vec3(" +
    preset.overlayColour.map(float).join(",") +
    ");",
  colourSpace,
  squircle,
  geometry,
  optics,
  frosting,
  material,
].join("\n");
