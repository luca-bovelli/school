vec2 displacement(vec2 p,vec3 normal,float z,out float tir,out vec3 inside,out vec3 exitPoint,out vec3 backNormal,out vec3 leaving,out float glassTravel,out float airTravel){
 inside=refract(vec3(0.,0.,-1.),normal,1./ior);
 exitPoint=vec3(p,z);backNormal=vec3(0.,0.,-1.);glassTravel=0.;airTravel=0.;
 if(corner<.001){leaving=vec3(0.,0.,-1.);tir=0.;airTravel=backgroundGap;return vec2(0.);}
 // One centre ray is intersected with the symmetric solid. Frosting does not retrace it per tap.
 vec3 entry=vec3(p,z);float low=.00001,high=length(vec3(rectangle.zw,corner*2.))+1.;
 for(int iteration=0;iteration<18;iteration++){
  float middle=(low+high)*.5;
  if(solidValue(entry+inside*middle)<=0.)low=middle;else high=middle;
 }
 glassTravel=(low+high)*.5;exitPoint=entry+inside*glassTravel;
 backNormal=solidNormal(exitPoint);
 leaving=refract(inside,-backNormal,ior);
 tir=dot(leaving,leaving)<.01||leaving.z>=-.00001?1.:0.;
 if(tir>.5)return vec2(0.);
 airTravel=max(0.,(-corner-backgroundGap-exitPoint.z)/leaving.z);
 return exitPoint.xy+leaving.xy*airTravel-p;
}

float dielectricFresnel(float cosine,float incidentIOR,float transmittedIOR){
 float c=clamp(abs(cosine),0.,1.),eta=incidentIOR/transmittedIOR;
 float k=1.-eta*eta*(1.-c*c);
 if(k<=0.)return 1.;
 float ct=sqrt(k);
 float rs=(incidentIOR*c-transmittedIOR*ct)/max(incidentIOR*c+transmittedIOR*ct,.000001);
 float rp=(transmittedIOR*c-incidentIOR*ct)/max(transmittedIOR*c+incidentIOR*ct,.000001);
 return .5*(rs*rs+rp*rp);
}
