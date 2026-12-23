#include <cmath>
#include <algorithm>
#include <vector>
using namespace std;
struct V{double x,y,z; V operator-(V b){return {x-b.x,y-b.y,z-b.z};} V operator+(V b){return {x+b.x,y+b.y,z+b.z};} V operator*(double a){return {x*a,y*a,z*a};}double dot(V a){return x*a.x+y*a.y;}};
int clip(V *a,int n,V*b,double z,int s){int k=0;for(int i=0;i<n;i++){auto p=a[i],q=a[(i+1)%n];bool f=s*(p.z-z)>=0;if(f)b[k++]=p;if(f!=(s*(q.z-z)>=0))b[k++]=p+(q-p)*((z-p.z)/(q.z-p.z));}return k;}
extern "C" void dist(V*t,int nt,V*p,int np,double*out,double lo,double hi){
 for(int j=0;j<nt;j++,t+=3){
 double x0=min({t[0].x,t[1].x,t[2].x}),x1=max({t[0].x,t[1].x,t[2].x}),y0=min({t[0].y,t[1].y,t[2].y}),y1=max({t[0].y,t[1].y,t[2].y}),z0=min({t[0].z,t[1].z,t[2].z}),z1=max({t[0].z,t[1].z,t[2].z});
 for(int i=0;i<np;i++){V q=p[i];double d=out[i];if(q.z+hi<z0||q.z+lo>z1||q.x+d<x0||q.x-d>x1||q.y+d<y0||q.y-d>y1)continue;
 V a[8],b[8];int k=clip(t,3,b,q.z+lo,1);k=clip(b,k,a,q.z+hi,-1);int l=0,r=0;
 for(int u=0;u<k;u++){V v=a[u]-q,e=a[(u+1)%k]-a[u];double cross=v.x*e.y-v.y*e.x;l+=cross>0;r+=cross<0;V f=v+e*clamp(-v.dot(e)/(1e-30+e.dot(e)),0.,1.);double m=f.dot(f);if(m<d*d)d=sqrt(m);}
 out[i]=(k>=3&&(l==k||r==k))?0:d;
 }}}
