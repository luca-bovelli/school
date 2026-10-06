import squircle from "../../geometry/squircle.glsl";
import { colourSpace } from "./commonShaders";
/** Spatial ramp and kernel support are shared by the shader and buffer bounds. */
export const progressiveBlurProfile = Object.freeze({
  maxSigma: 12,
  horizontalReach: 320,
  horizontalViewportFraction: 0.24,
  horizontalInset: 96,
  horizontalInsetFraction: 0.2,
  verticalReach: 200,
  verticalViewportFraction: 0.22,
  verticalInset: 108,
});
const p = progressiveBlurProfile;
const float = (value: number) => value.toFixed(4);
const field = `
float proximity(vec2 position){
  float horizontal=smoothstep(blurRectangle.x-min(${float(p.horizontalReach)},viewport.x*${float(p.horizontalViewportFraction)}),blurRectangle.x+min(${float(p.horizontalInset)},blurRectangle.z*${float(p.horizontalInsetFraction)}),position.x);
  float vertical=smoothstep(max(0.,blurRectangle.y-min(${float(p.verticalReach)},viewport.y*${float(p.verticalViewportFraction)})),min(viewport.y,blurRectangle.y+${float(p.verticalInset)}),position.y);
  return mix(horizontal,vertical,blurAxis);
}`;
/** An axis-dependent variable Gaussian is separable when the varying axis is filtered first.
 * The second pass samples neighbors with the exact same sigma as its output pixel.
 * Dense source-texel taps avoid the repeated grid from sparse, expanded kernels.
 */
export const blurFragment = `precision highp float; varying vec2 uv;
uniform sampler2D scene; uniform vec2 viewport; uniform vec2 direction;
uniform vec4 rectangle; uniform vec4 sourceRectangle; uniform vec4 blurRectangle;
uniform float blurAxis; uniform float blurProgress; uniform float maxRadius; uniform float sampleStep;
${field}
${colourSpace}
vec3 readScene(vec2 screen){
  vec3 colour=texture2D(scene,clamp((screen-sourceRectangle.xy)/sourceRectangle.zw,vec2(0.),vec2(1.))).rgb;
#ifdef LINEAR_BLUR
  return colour;
#else
  return linearColour(colour);
#endif
}
void main(){
  vec2 screen=rectangle.xy+uv*rectangle.zw;
  float sigma=maxRadius*proximity(screen)*blurProgress;
  if(sigma<.05){
#ifdef LINEAR_BLUR
    gl_FragColor=vec4(readScene(screen),1.);
#else
    gl_FragColor=vec4(displayColour(readScene(screen)),1.);
#endif
    return;
  }
  vec3 colour=readScene(screen); float total=1.;
  // Gaussian weights use a recurrence: only one exponential per output pixel.
  float factor=exp(-.5*sampleStep*sampleStep/(sigma*sigma));
  float ratio=factor*factor, weight=1.;
#ifdef LINEAR_BLUR
  // Pair adjacent texel taps using hardware linear interpolation. The Gaussian
  // weights and support remain identical to the dense kernel below.
  for(int pair=0;pair<36;pair++){
    float i=float(pair*2+1),offset=i*sampleStep;
    if(offset>3.*sigma) break;
    float first=weight*factor;factor*=ratio;
    float second=first*factor;factor*=ratio;weight=second;
    if(offset+sampleStep>3.*sigma)second=0.;
    float combined=first+second;
    float position=offset+sampleStep*second/combined;
    vec2 delta=direction*position;
    colour+=(readScene(screen+delta)+readScene(screen-delta))*combined;
    total+=2.*combined;
  }
  gl_FragColor=vec4(colour/total,1.);
#else
  for(int i=1;i<=72;i++){
    float offset=float(i)*sampleStep;
    if(offset>3.*sigma) break;
    weight*=factor; factor*=ratio;
    vec2 delta=direction*offset;
    colour+=(readScene(screen+delta)+readScene(screen-delta))*weight;
    total+=2.*weight;
  }
  gl_FragColor=vec4(displayColour(colour/total),1.);
#endif
}`;
export const modalFragment = `precision highp float; varying vec2 uv;
uniform sampler2D scene; uniform vec2 viewport; uniform vec4 rectangle;
uniform float radius; uniform float bottomSquare; uniform vec4 modalRectangle;
uniform vec4 blurRectangle; uniform vec4 sourceRectangle;
uniform float blurProgress; uniform float blurAxis; uniform float maxRadius;
${field}
${colourSpace}
${squircle}
void main(){
  vec2 screen=rectangle.xy+vec2(uv.x,1.-uv.y)*rectangle.zw;
  float sigma=maxRadius*proximity(screen)*blurProgress;
  if(sigma<=.001) discard;
  vec2 panelLocal=screen-(modalRectangle.xy+modalRectangle.zw*.5);
  float r=min(radius,min(modalRectangle.z,modalRectangle.w)*.5);
  float panelField=r>.001?squircleAxis(panelLocal.x,modalRectangle.z*.5,r,.5).x+squircleAxis(panelLocal.y,modalRectangle.w*.5,r,.5).x:2.;
  bool panelInside=panelField<1.;
  if(bottomSquare>.5 && panelLocal.y>=0.) panelInside=abs(panelLocal.x)<modalRectangle.z*.5 && panelLocal.y<modalRectangle.w*.5;
  if(panelInside) discard;
  vec2 coord=clamp((screen-sourceRectangle.xy)/sourceRectangle.zw,vec2(0.),vec2(1.));
  vec3 colour=texture2D(scene,coord).rgb;
#ifndef LINEAR_BLUR
  colour=linearColour(colour);
#endif
  colour*=1.-blurProgress*.30*proximity(screen);
  // Coverage only antialiases the zero-radius boundary; the kernel itself changes per pixel.
  gl_FragColor=vec4(displayColour(colour),smoothstep(0.,.5,sigma));
}`;
