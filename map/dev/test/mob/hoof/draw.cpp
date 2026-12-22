// 離線正交取景，使用實際 UV、底色材質與重建的頂點法線。
#include <cmath>
#include <algorithm>
using namespace std;
extern "C" void paint(int w,int h,int nt,int *tri,float *p,float *n,float *uv,int sw,int sh,unsigned char *src,unsigned char *rgb,float *dep){
 for(int f=0;f<nt;f++){
  int ia=tri[3*f],ib=tri[3*f+1],ic=tri[3*f+2];
  float *a=p+ia*3,*b=p+ib*3,*c=p+ic*3;
  float x1=b[0]-a[0],x2=c[0]-a[0],y1=b[1]-a[1],y2=c[1]-a[1],d=x1*y2-x2*y1;
  if(fabs(d)<1e-5)continue;
  int xmin=max(0,(int)min({a[0],b[0],c[0]})),xmax=min(w-1,(int)max({a[0],b[0],c[0]}));
  int ymin=max(0,(int)min({a[1],b[1],c[1]})),ymax=min(h-1,(int)max({a[1],b[1],c[1]}));
  for(int y=ymin;y<=ymax;y++)for(int x=xmin;x<=xmax;x++){
   float u=((x-a[0])*y2-(y-a[1])*x2)/d,v=((y-a[1])*x1-(x-a[0])*y1)/d,k=1-u-v;
   if(u<-.00001||v<-.00001||k<-.00001)continue;
   float z=a[2]*k+b[2]*u+c[2]*v;int o=y*w+x;
   if(z<dep[o])continue;
   dep[o]=z;
   int tx=clamp(int((uv[ia*2]*k+uv[ib*2]*u+uv[ic*2]*v)*sw),0,sw-1),ty=clamp(int((uv[ia*2+1]*k+uv[ib*2+1]*u+uv[ic*2+1]*v)*sh),0,sh-1);
   for(int i=0;i<3;i++){
    float lum=n[ia*3+i]*k+n[ib*3+i]*u+n[ic*3+i]*v;
    rgb[o*3+i]=min(255.f,src[(ty*sw+tx)*3+i]*lum+9.f);
   }
  }
 }
}
