float axisValue(float x,float halfExtent,out float derivative){
 vec2 axis=squircleAxis(x,halfExtent,corner,shapeSoftness);derivative=axis.y;return axis.x;
}
float verticalHeight(float value){
 // The z axis has halfExtent=r, so this is the exact inverse of the same axis equation.
 return corner*sqrt(max(0.,value));
}
float solidValue(vec3 p){
 float dx,dy,dz;
 float s=axisValue(p.x,rectangle.z*.5,dx)+axisValue(p.y,rectangle.w*.5,dy);
 if(capFlatness>=1.)return max(s,abs(p.z)/corner)-1.;
 if(abs(p.z)>corner)return max(abs(p.z)/corner-1.,.000001);
 float a=axisValue(p.z,corner,dz),q=1.-capFlatness;
 return s+q*a/max(.0000001,1.-capFlatness*a)-1.;
}
vec3 solidNormal(vec3 p){
 float dx,dy,dz;float ax=axisValue(p.x,rectangle.z*.5,dx),ay=axisValue(p.y,rectangle.w*.5,dy);
 if(capFlatness>=1.){
  if(abs(p.z)/corner>=ax+ay)return vec3(0.,0.,sign(p.z));
  return normalize(vec3(dx,dy,0.));
 }
 float a=axisValue(p.z,corner,dz),denominator=max(.0000001,1.-capFlatness*a);
 return normalize(vec3(dx,dy,(1.-capFlatness)*dz/(denominator*denominator)));
}
void surface(vec2 p,out float distance,out vec3 optical,out vec3 lighting,out float z,out float bevel){
 vec2 halfSize=rectangle.zw*.5;
 if(corner<.001){distance=max(abs(p.x)-halfSize.x,abs(p.y)-halfSize.y);optical=vec3(0.,0.,1.);lighting=optical;z=0.;bevel=0.;return;}
  float dx,dy;float sum=axisValue(p.x,halfSize.x,dx)+axisValue(p.y,halfSize.y,dy);
  // This estimate controls antialiasing only. It does not generate height or normals.
  distance=(sum-1.)/max(length(vec2(dx,dy)),.00001);
  float remaining=clamp(1.-sum,0.,1.),q=1.-capFlatness;
  if(capFlatness>=1.){z=corner;optical=vec3(0.,0.,1.);lighting=optical;}
  else{
   float denominator=q+capFlatness*remaining;
   float vertical=remaining/max(denominator,.00000001);
   z=verticalHeight(vertical);
   float dz;float unused=axisValue(z,corner,dz);
   float slope=q/max(denominator*denominator,.00000001);
   vec3 g=vec3(slope*dx,slope*dy,dz);
   optical=normalize(g);
   lighting=normalize(vec3(g.xy,g.z/lightScale));
  }
  bevel=1.;

}
