// Shared by glass geometry and the modal silhouette. Returns value and analytic derivative.
float squircleHinge(float q,float e){float root=sqrt(q*q+e*e);return q<0.?e*e/max(root-q,.00000001):q+root;}
vec2 squircleAxis(float x,float halfExtent,float r,float softness){
 if(abs(halfExtent-r)<.000001)return vec2(x*x/(r*r),2.*x/(r*r));
 float e=r*softness,c=halfExtent-r;
 float qp=x-c,qm=-x-c,rp=sqrt(qp*qp+e*e),rm=sqrt(qm*qm+e*e);
 float vp=squircleHinge(qp,e),vm=squircleHinge(qm,e),v0=squircleHinge(-c,e);
 float edgeP=squircleHinge(r,e),edgeM=squircleHinge(r-2.*halfExtent,e);
 float denominator=max((edgeP-v0)*(edgeP+v0)+(edgeM-v0)*(edgeM+v0),.00000001);
 return vec2(max(0.,((vp-v0)*(vp+v0)+(vm-v0)*(vm+v0))/denominator),2.*(vp*vp/max(rp,.00000001)-vm*vm/max(rm,.00000001))/denominator);
}
