// Pixel-centre coverage, independent of tessellation. UVs are top-left.
#include <math.h>
void raster(double *xy, int n, int w,int h,unsigned char *output, double *uv, unsigned char *alpha){
 for(int i=0;i<n;i++,xy+=6,uv+=6){
   double ax=xy[0],ay=xy[1],bx=xy[2]-ax,by=xy[3]-ay,cx=xy[4]-ax,cy=xy[5]-ay;
   double det=bx*cy-by*cx;
   if(fabs(det)<1e-10)continue;
   int x0=floor(ax+fmin(0,fmin(bx,cx))),x1=ceil(ax+fmax(0,fmax(bx,cx)));
   int y0=floor(ay+fmin(0,fmin(by,cy))),y1=ceil(ay+fmax(0,fmax(by,cy)));
   for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
     double u=((x-ax)*cy-(y-ay)*cx)/det,v=((y-ay)*bx-(x-ax)*by)/det;
     if(u<-1e-9||v<-1e-9||u+v>1.000000001)continue;
     if(uv[0]>=0){
       int a=(int)(uv[0]*(1-u-v)+uv[2]*u+uv[4]*v),b=(int)(uv[1]*(1-u-v)+uv[3]*u+uv[5]*v);
       if(alpha[b*1024+a]<95)continue;
     }
     output[y*w+x]=1;
   }
 }
}
