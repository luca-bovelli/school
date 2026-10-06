void main(){
 vec2 p=vec2(uv.x,1.-uv.y)*rectangle.zw-rectangle.zw*.5;
 vec2 screen=rectangle.xy+rectangle.zw*.5+p;
 vec3 normal,lightingNormal;float distance,height,bevel;
 surface(p,distance,normal,lightingNormal,height,bevel);
 if(distance>.7)discard;
 float tir,glassTravel,airTravel;vec3 inside,exitPoint,backNormal,leaving;
 vec2 bend=displacement(p,normal,height,tir,inside,exitPoint,backNormal,leaving,glassTravel,airTravel);
 float frontReflection=dielectricFresnel(normal.z,1.,ior);
 float rearReflection=tir>.5?1.:dielectricFresnel(dot(inside,-backNormal),ior,1.);
 vec3 covariance=vec3(0.);
 if(tir<.5&&roughness>0.&&corner>.001)
  covariance=frostingCovariance(normal,inside,backNormal,leaving,glassTravel,airTravel);
 vec3 transmission=vec3(0.);
 if(tir<.5)transmission=(1.-frontReflection)*(1.-rearReflection)*transmissionTint*frostedBackground(screen+bend,covariance);
 // Figma-style coating uses display-space alpha; optics and rim remain linear-light.
 transmission=linearColour(mix(displayColour(transmission),overlayColour,overlayOpacity));
 // Approved normal-based rim: added after transmission, never blurred.
 float rim=abs(lightingNormal.y)*(1.-abs(lightingNormal.x));
 vec3 illumination=vec3(rimGain*lightingBrightness*rim);
 gl_FragColor=vec4(displayColour(transmission+illumination),1.-smoothstep(-.65,.65,distance));
}
