// 離線繪圖（共用庫）：頂點 pos/nor/uv、三角、貼圖、相機；地面小格＋影子
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
typedef float F;
static F L3[256];static int init=0;
void ren(const F*P,const F*N,const F*U,const uint32_t*I,int nv,int nf,const uint8_t*T,int tw,int th,const F*cam,int W,int H,uint8_t*out,int ground,F gy,F gsx,F gsz,int flat,int cull){
 if(!init){for(int i=0;i<256;i++)L3[i]=powf(i/255.f,2.2f);init=1;}
 // cam: eye3 right3 up3 fwd3 foc(px) ortho scale(0=透視)
 const F*e=cam,*R=cam+3,*Up=cam+6,*D=cam+9;F foc=cam[12],os=cam[13];
 F*z=malloc(W*H*4);uint8_t*sh=calloc(W*H,1);F*C=malloc(W*H*12);F*S=malloc(nv*12);F sun[3]={-.35f*R[0]+.75f*0-.45f*D[0],.85f,-.35f*R[2]-.45f*D[2]};F sl=sqrtf(sun[0]*sun[0]+sun[1]*sun[1]+sun[2]*sun[2]);for(int i=0;i<3;i++)sun[i]/=sl;
 for(int i=0;i<W*H;i++)z[i]=1e9;
 #define PRJ(x,y,q,o) {F a=(x)-e[0],b=(y)-e[1],c=(q)-e[2];F X=a*R[0]+b*R[1]+c*R[2],Y=a*Up[0]+b*Up[1]+c*Up[2],Zz=a*D[0]+b*D[1]+c*D[2];if(os>0){o[0]=W*.5f+X*os;o[1]=H*.5f-Y*os;o[2]=Zz;}else{o[0]=W*.5f+foc*X/Zz;o[1]=H*.5f-foc*Y/Zz;o[2]=Zz;}}
 for(int pass=ground?0:1;pass<2;pass++){
  for(int i=0;i<nv;i++){F x=P[3*i],y=P[3*i+1],q=P[3*i+2];if(!pass){F h=y-gy-gsx*x-gsz*q;if(h<0)h=0;F k=h/(sun[1]-gsx*sun[0]-gsz*sun[2]);x-=sun[0]*k;q-=sun[2]*k;y=gy+gsx*x+gsz*q;}PRJ(x,y,q,(S+3*i));}
  if(pass)for(int y=0;y<H;y++)for(int x=0;x<W;x++){F*c=C+3*(y*W+x);F dx=(x+.5f-W*.5f),dy=-(y+.5f-H*.5f),o[3],d[3];for(int m=0;m<3;m++){if(os>0){o[m]=e[m]+(R[m]*dx+Up[m]*dy)/os;d[m]=D[m];}else{o[m]=e[m];d[m]=D[m]+(R[m]*dx+Up[m]*dy)/foc;}}
    c[0]=.60f;c[1]=.63f;c[2]=.70f;if(!ground)continue;F den=d[1]-gsx*d[0]-gsz*d[2];if(den>-1e-4f)continue;F t=(gy+gsx*o[0]+gsz*o[2]-o[1])/den;if(t<0)continue;F X=o[0]+d[0]*t,Q=o[2]+d[2]*t;F b=.50f;F lx=fabsf(X*10-roundf(X*10)),lz=fabsf(Q*10-roundf(Q*10));if(lx<.04f||lz<.04f)b*=.8f;lx=fabsf(X*2-roundf(X*2));lz=fabsf(Q*2-roundf(Q*2));if(lx<.012f||lz<.012f)b*=.62f;if(sh[y*W+x])b*=.5f;c[0]=b*.98f;c[1]=b;c[2]=b*.86f;z[y*W+x]=t+1e-4f;}
  for(int k=0;k<nf;k++){const uint32_t*i=I+3*k;F*A=S+3*i[0],*B=S+3*i[1],*G=S+3*i[2];if(os<=0&&(A[2]<.02f||B[2]<.02f||G[2]<.02f))continue;F ar=(B[0]-A[0])*(G[1]-A[1])-(B[1]-A[1])*(G[0]-A[0]);if(fabsf(ar)<1e-9f)continue;if(pass&&cull&&ar>0)continue;
   int x0=ceilf(fminf(A[0],fminf(B[0],G[0]))-.5f),x1=floorf(fmaxf(A[0],fmaxf(B[0],G[0]))-.5f),y0=ceilf(fminf(A[1],fminf(B[1],G[1]))-.5f),y1=floorf(fmaxf(A[1],fmaxf(B[1],G[1]))-.5f);if(x0<0)x0=0;if(y0<0)y0=0;if(x1>=W)x1=W-1;if(y1>=H)y1=H-1;
   for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){F px=x+.5f,py=y+.5f,w1=((px-A[0])*(G[1]-A[1])-(py-A[1])*(G[0]-A[0]))/ar,w2=((B[0]-A[0])*(py-A[1])-(B[1]-A[1])*(px-A[0]))/ar,w0=1-w1-w2;if(w0<-1e-5f||w1<-1e-5f||w2<-1e-5f)continue;int q=y*W+x;if(!pass){sh[q]=1;continue;}
    F d;if(os>0)d=w0*A[2]+w1*B[2]+w2*G[2];else{w0/=A[2];w1/=B[2];w2/=G[2];d=1/(w0+w1+w2);w0*=d;w1*=d;w2*=d;}if(d>=z[q])continue;z[q]=d;
    F n[3];for(int m=0;m<3;m++)n[m]=w0*N[3*i[0]+m]+w1*N[3*i[1]+m]+w2*N[3*i[2]+m];F l=1/sqrtf(n[0]*n[0]+n[1]*n[1]+n[2]*n[2]+1e-12f);for(int m=0;m<3;m++)n[m]*=l;
    F u=w0*U[2*i[0]]+w1*U[2*i[1]]+w2*U[2*i[2]],v=w0*U[2*i[0]+1]+w1*U[2*i[1]+1]+w2*U[2*i[2]+1];u-=floorf(u);v-=floorf(v);int tx=u*tw,ty=v*th;if(tx>=tw)tx=tw-1;if(ty>=th)ty=th-1;const uint8_t*t=T+3L*(ty*(long)tw+tx);
    F nl=n[0]*sun[0]+n[1]*sun[1]+n[2]*sun[2];if(nl<0)nl=0;F nv2=-(n[0]*D[0]+n[1]*D[1]+n[2]*D[2]);if(nv2<0)nv2=0;F s=.34f+.14f*n[1]+.75f*nl+.18f*nv2;F*c=C+3*q;for(int m=0;m<3;m++)c[m]=(flat?.35f:L3[t[m]])*s;}}}
 for(int i=0;i<W*H*3;i++){F v=C[i];v=v<0?0:v>1?1:v;out[i]=(uint8_t)(255*powf(v,1/2.2f)+.5f);}
 free(z);free(sh);free(C);free(S);}
