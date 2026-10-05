void tangentFrame(vec3 n,out vec3 a,out vec3 b){
 a=normalize(cross(abs(n.z)<.95?vec3(0.,0.,1.):vec3(0.,1.,0.),n));
 b=cross(n,a);
}
// Analytic Snell differential for tangent variations of unit incident direction and normal.
vec3 refractionDifferential(vec3 i,vec3 n,float eta,vec3 di,vec3 dn){
 float c=-dot(n,i),root=sqrt(max(.00000001,1.-eta*eta*(1.-c*c)));
 float dc=-dot(dn,i)-dot(n,di);
 return eta*di+(eta-eta*eta*c/root)*dc*n+(eta*c-root)*dn;
}
vec2 backgroundDifferential(vec3 dp,vec3 direction,vec3 dd,float travel){
 vec3 v=dp+travel*dd;
 return (v-direction*(v.z/direction.z)).xy;
}
vec2 frontFootprint(vec3 n,vec3 dn,vec3 inside,vec3 backNormal,vec3 leaving,float glassTravel,float airTravel){
 vec3 di=refractionDifferential(vec3(0.,0.,-1.),n,1./ior,vec3(0.),dn);
 // The rear interface is locally its tangent plane; its macro normal remains fixed.
 float denominator=dot(backNormal,inside);
 vec3 dp=glassTravel*(di-inside*(dot(backNormal,di)/denominator));
 vec3 dd=refractionDifferential(inside,-backNormal,ior,di,vec3(0.));
 return backgroundDifferential(dp,leaving,dd,airTravel);
}
vec3 frostingCovariance(vec3 n,vec3 inside,vec3 backNormal,vec3 leaving,float glassTravel,float airTravel){
 vec3 a,b,c,d;tangentFrame(n,a,b);tangentFrame(-backNormal,c,d);
 vec2 j0=frontFootprint(n,a,inside,backNormal,leaving,glassTravel,airTravel);
 vec2 j1=frontFootprint(n,b,inside,backNormal,leaving,glassTravel,airTravel);
 vec2 j2=backgroundDifferential(vec3(0.),leaving,refractionDifferential(inside,-backNormal,ior,vec3(0.),c),airTravel);
 vec2 j3=backgroundDifferential(vec3(0.),leaving,refractionDifferential(inside,-backNormal,ior,vec3(0.),d),airTravel);
 // Independent, isotropic Gaussian micro-slope variance on each interface: xx, xy, yy.
 return roughness*roughness*vec3(
  j0.x*j0.x+j1.x*j1.x+j2.x*j2.x+j3.x*j3.x,
  j0.x*j0.y+j1.x*j1.y+j2.x*j2.y+j3.x*j3.y,
  j0.y*j0.y+j1.y*j1.y+j2.y*j2.y+j3.y*j3.y);
}
vec2 footprintEigenvalues(vec3 c){
 float delta=sqrt(max(0.,(c.x-c.z)*(c.x-c.z)+4.*c.y*c.y));
 return max(vec2(0.),vec2(c.x+c.z+delta,c.x+c.z-delta)*.5);
}
vec2 gaussianPoint(int i){
 if(i==0)return vec2(0.33750937,-0.00245606);
 if(i==1)return vec2(-0.44082223,0.32246998);
 if(i==2)return vec2(0.06913158,-0.62326308);
 if(i==3)return vec2(0.58453843,0.59851096);
 if(i==4)return vec2(-1.10445364,-0.14641375);
 if(i==5)return vec2(1.08086325,-0.55143875);
 if(i==6)return vec2(-0.37513737,1.10598773);
 if(i==7)return vec2(-0.74678748,-1.13134559);
 if(i==8)return vec2(1.70581467,0.48009137);
 if(i==9)return vec2(-1.89399865,0.63187538);
 if(i==10)return vec2(0.99992733,-1.69659187);
 return vec2(0.87287273,2.19373729);
}
vec3 linearSceneSample(vec2 pixel,float level){
 if(panelPresent>.5&&pixel.x>=modalRectangle.x&&pixel.y>=modalRectangle.y&&pixel.x<=modalRectangle.x+modalRectangle.z&&pixel.y<=modalRectangle.y+modalRectangle.w) return linearColour(panelColour);
 vec2 coord=clamp(pixel/viewport,vec2(0.),vec2(1.));
 #ifdef HAS_EXPLICIT_LOD
 return texture2DLodEXT(sceneLinear,coord,level).rgb;
 #else
 return texture2D(sceneLinear,coord,level).rgb;
 #endif
}
vec3 frostedBackground(vec2 pixel,vec3 covariance){
 vec2 eigenvalues=footprintEigenvalues(covariance);
 if(eigenvalues.x<.01)return linearSceneSample(pixel,0.);
 // Linear-light mip levels fill the gaps between sparse taps, preventing repeated-edge/grid artifacts.
 // Reserve part of the minor-axis variance for that isotropic prefilter, then subtract its variance.
 vec2 texelSize=viewport/sceneSize;
 float baseVariance=eigenvalues.y*.30;
 float level=.5*log2(1.+12.*baseVariance/max(texelSize.x*texelSize.x,texelSize.y*texelSize.y));
 level=min(level,log2(min(sceneSize.x,sceneSize.y)));
 float low=floor(level),fraction=level-low;
 float mipVariance=(mix(exp2(2.*low),exp2(2.*(low+1.)),fraction)-1.)/12.;
 vec3 residual=vec3(max(.000001,covariance.x-mipVariance*texelSize.x*texelSize.x),covariance.y,max(.000001,covariance.z-mipVariance*texelSize.y*texelSize.y));
 float a=sqrt(residual.x),b=residual.y/a,c=sqrt(max(0.,residual.z-b*b));
 vec3 sum=vec3(0.);
 for(int i=0;i<12;i++){
  vec2 q=gaussianPoint(i),offset=vec2(a*q.x,b*q.x+c*q.y);
  sum+=linearSceneSample(pixel+offset,level)+linearSceneSample(pixel-offset,level);
 }
 return sum/24.;
}
