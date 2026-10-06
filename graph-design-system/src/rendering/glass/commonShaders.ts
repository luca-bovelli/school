export const vertex = `attribute vec2 position; varying vec2 uv; void main(){ uv=position*.5+.5; gl_Position=vec4(position,0.,1.); }`;
export const colourSpace = `
vec3 linearColour(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
vec3 displayColour(vec3 c){c=max(c,vec3(0.));return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));}
`;

export const linearSceneFragment = `precision highp float; varying vec2 uv; uniform sampler2D scene;
${colourSpace}
void main(){gl_FragColor=vec4(linearColour(texture2D(scene,uv).rgb),1.);}`;
