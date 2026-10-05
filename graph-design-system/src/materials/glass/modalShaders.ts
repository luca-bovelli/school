import squircle from "../../shapes/squircle.glsl";
import { colourSpace } from "./commonShaders";
const field = `
float proximity(vec2 p){
  float phone=blurAxis;
  float horizontal=smoothstep(blurRectangle.x-min(240.,viewport.x*.18),blurRectangle.x+min(48.,blurRectangle.z*.1),p.x);
  float vertical=smoothstep(max(0.,blurRectangle.y-min(160.,viewport.y*.18)),min(viewport.y,blurRectangle.y+72.),p.y);
  return mix(horizontal,vertical,phone);
}`;
export const blurFragment = `precision highp float; varying vec2 uv;
uniform sampler2D scene; uniform vec2 viewport; uniform vec2 direction;
uniform float sigma; uniform float sampleStep;
${colourSpace}
void main(){
  vec3 colour=vec3(0.); float total=0.;
  // Dense texel-spaced taps: expanding the kernel never leaves gaps in the source.
  for(int i=-8;i<=8;i++){
    float offset=float(i)*sampleStep;
    float weight=exp(-.5*pow(offset/sigma,2.));
    colour+=linearColour(texture2D(scene,clamp(uv+direction*offset/viewport,vec2(0.),vec2(1.))).rgb)*weight;
    total+=weight;
  }
  gl_FragColor=vec4(displayColour(colour/total),1.);
}`;

export const modalFragment = `precision highp float;varying vec2 uv;uniform sampler2D scene;uniform sampler2D blur1;uniform sampler2D blur2;uniform sampler2D blur3;uniform vec2 viewport;uniform vec4 rectangle;uniform float radius;uniform float bottomSquare;uniform vec4 modalRectangle; uniform vec4 blurRectangle; uniform float blurProgress; uniform float blurAxis;
${field}
${colourSpace}
${squircle}
vec3 progressiveScene(vec2 screen){
  vec2 coord=clamp(screen/viewport,vec2(0.),vec2(1.));
  float sigma=12.*proximity(screen)*blurProgress,v=sigma*sigma;
  // Gaussian variances add. Blend neighboring densely convolved levels in linear light.
  vec3 a,b;float t;
  if(v<9.){a=linearColour(texture2D(scene,coord).rgb);b=linearColour(texture2D(blur1,coord).rgb);t=v/9.;}
  else if(v<36.){a=linearColour(texture2D(blur1,coord).rgb);b=linearColour(texture2D(blur2,coord).rgb);t=(v-9.)/27.;}
  else{a=linearColour(texture2D(blur2,coord).rgb);b=linearColour(texture2D(blur3,coord).rgb);t=clamp((v-36.)/108.,0.,1.);}
  return mix(a,b,t);
}
void main(){vec2 size=rectangle.zw,p=vec2(uv.x,1.-uv.y)*size;
    vec2 screen=rectangle.xy+p;
    // The panel itself stays native, sharp, and above this one shader backdrop.
    vec2 panelLocal=screen-(modalRectangle.xy+modalRectangle.zw*.5);
    float r=min(radius,min(modalRectangle.z,modalRectangle.w)*.5);
    float panelField=r>.001?squircleAxis(panelLocal.x,modalRectangle.z*.5,r,.5).x+squircleAxis(panelLocal.y,modalRectangle.w*.5,r,.5).x:2.;
    bool panelInside=panelField<1.;
    if(bottomSquare>.5 && panelLocal.y>=0.)
      panelInside=abs(panelLocal.x)<modalRectangle.z*.5 && panelLocal.y<modalRectangle.w*.5;
    if(panelInside) discard;
    vec3 colour=displayColour(progressiveScene(screen)*(1.-blurProgress*(.18+.12*proximity(screen))));
    gl_FragColor=vec4(colour,1.);return;
}
`;
