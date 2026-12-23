// 植物量測與遠景卡烘焙：正投影、含遠近縮圖的透明裁切，算不透明像素數，也能輸出彩色圖
#include <stdlib.h>
#include <math.h>
#include <string.h>
typedef unsigned char u8;
static float *mip[12];static int ms[12],nm=0;
void tex(const u8*t,int S){for(int i=0;i<nm;i++)free(mip[i]);nm=0;float*m=malloc(S*S*16);for(int i=0;i<S*S*4;i++)m[i]=t[i];mip[0]=m;ms[0]=S;nm=1;
 while(S>1){int H=S/2;float*n=malloc(H*H*16);for(int y=0;y<H;y++)for(int x=0;x<H;x++)for(int c=0;c<4;c++)n[(y*H+x)*4+c]=.25f*(m[(2*y*S+2*x)*4+c]+m[(2*y*S+2*x+1)*4+c]+m[((2*y+1)*S+2*x)*4+c]+m[((2*y+1)*S+2*x+1)*4+c]);mip[nm]=n;ms[nm++]=H;m=n;S=H;}}
static void bil(int l,float u,float v,float*o){int S=ms[l];float*m=mip[l];float x=u*S-.5f,y=v*S-.5f;int x0=floorf(x),y0=floorf(y);float fx=x-x0,fy=y-y0;for(int c=0;c<4;c++)o[c]=0;
 for(int j=0;j<2;j++)for(int i=0;i<2;i++){int X=x0+i,Y=y0+j;X=X<0?0:X>=S?S-1:X;Y=Y<0?0:Y>=S?S-1:Y;float w=(i?fx:1-fx)*(j?fy:1-fy);for(int c=0;c<4;c++)o[c]+=w*m[(Y*S+X)*4+c];}}
// tris: n*3*8 (x,y,z,u,v,nx,ny,nz) 已轉到畫面座標（像素；z 越大越近）；img: W*H*4 float
int draw(const float*t,int n,int W,int H,float at,float*img,float*zb){
 for(int i=0;i<W*H;i++)zb[i]=-1e9;memset(img,0,W*H*16);
 for(int k=0;k<n;k++,t+=24){const float*a=t,*b=t+8,*c=t+16;float A=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);if(fabsf(A)<1e-6f)continue;
  float ux=((b[3]-a[3])*(c[1]-a[1])-(c[3]-a[3])*(b[1]-a[1]))/A,uy=((c[3]-a[3])*(b[0]-a[0])-(b[3]-a[3])*(c[0]-a[0]))/A,vx=((b[4]-a[4])*(c[1]-a[1])-(c[4]-a[4])*(b[1]-a[1]))/A,vy=((c[4]-a[4])*(b[0]-a[0])-(b[4]-a[4])*(c[0]-a[0]))/A;
  float S=ms[0],l1=hypotf(ux,vx)*S,l2=hypotf(uy,vy)*S,mx=fmaxf(l1,l2),mn=fminf(l1,l2),r=fminf(4,mx/fmaxf(mn,1e-3f)),L=log2f(fmaxf(mx/r,1e-3f));if(L<0)L=0;if(L>nm-1)L=nm-1;int l0=(int)L,l_=l0+1<nm?l0+1:l0;float f=L-l0;int as=(int)ceilf(r);float dx=l1>l2?ux:uy,dy=l1>l2?vx:vy;
  int x0=floorf(fminf(a[0],fminf(b[0],c[0]))),x1=ceilf(fmaxf(a[0],fmaxf(b[0],c[0]))),y0=floorf(fminf(a[1],fminf(b[1],c[1]))),y1=ceilf(fmaxf(a[1],fmaxf(b[1],c[1])));if(x0<0)x0=0;if(y0<0)y0=0;if(x1>W)x1=W;if(y1>H)y1=H;
  for(int y=y0;y<y1;y++)for(int x=x0;x<x1;x++){float px=x+.5f,py=y+.5f,w1=((px-a[0])*(c[1]-a[1])-(c[0]-a[0])*(py-a[1]))/A,w2=((b[0]-a[0])*(py-a[1])-(px-a[0])*(b[1]-a[1]))/A,w0=1-w1-w2;if(w0<0||w1<0||w2<0)continue;
   float z=w0*a[2]+w1*b[2]+w2*c[2];if(z<=zb[y*W+x])continue;float u=w0*a[3]+w1*b[3]+w2*c[3],v=w0*a[4]+w1*b[4]+w2*c[4],o[4]={0,0,0,0},p[4],q[4];
   for(int s=0;s<as;s++){float d=((s+.5f)/as-.5f);bil(l0,u+dx*d,v+dy*d,p);bil(l_,u+dx*d,v+dy*d,q);for(int i=0;i<4;i++)o[i]+=(p[i]*(1-f)+q[i]*f)/as;}
   if(o[3]<at*255)continue;zb[y*W+x]=z;float nx=w0*a[5]+w1*b[5]+w2*c[5],ny=w0*a[6]+w1*b[6]+w2*c[6],nz=w0*a[7]+w1*b[7]+w2*c[7];
   float*I=img+(y*W+x)*4;I[0]=o[0];I[1]=o[1];I[2]=o[2];I[3]=fmaxf(.05f,(nx*.35f+ny*-.25f+nz*.9f)/fmaxf(1e-3f,sqrtf(nx*nx+ny*ny+nz*nz)));}}
 int cnt=0;for(int i=0;i<W*H;i++)cnt+=zb[i]>-1e8;return cnt;}
