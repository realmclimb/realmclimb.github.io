// 武器與身體的真實網格穿插（touch.py 用）。全部在武器座標裡算：武器細長，外框小，要比的三角面很少，一格約 1 毫秒。
#include <math.h>
#include <stdlib.h>
#include <string.h>
#define X(a,b,c) { c[0]=a[1]*b[2]-a[2]*b[1]; c[1]=a[2]*b[0]-a[0]*b[2]; c[2]=a[0]*b[1]-a[1]*b[0]; }
#define D(a,b) (a[0]*b[0]+a[1]*b[1]+a[2]*b[2])
static int seg(const float*p,const float*q,const float*a,const float*b,const float*c){ // 線段穿過三角面
  float d[3]={q[0]-p[0],q[1]-p[1],q[2]-p[2]},e[3]={b[0]-a[0],b[1]-a[1],b[2]-a[2]},f[3]={c[0]-a[0],c[1]-a[1],c[2]-a[2]},h[3],s[3],k[3]; X(d,f,h) float det=D(e,h); if(fabsf(det)<1e-12f) return 0; det=1/det;
  for(int i=0;i<3;i++) s[i]=p[i]-a[i]; float u=det*D(s,h); if(u<0||u>1) return 0; X(s,e,k) float v=det*D(d,k); if(v<0||u+v>1) return 0; float t=det*D(f,k); return t>=0&&t<=1; }
static float near2(const float*p,const float*a,const float*b,const float*c){ // 點到三角面的距離平方
  float ab[3],ac[3],ap[3]; for(int i=0;i<3;i++){ab[i]=b[i]-a[i];ac[i]=c[i]-a[i];ap[i]=p[i]-a[i];}
  float d1=D(ab,ap),d2=D(ac,ap),v,w; if(d1<=0&&d2<=0){v=w=0;goto end;}
  float bp[3]={p[0]-b[0],p[1]-b[1],p[2]-b[2]},d3=D(ab,bp),d4=D(ac,bp); if(d3>=0&&d4<=d3){v=1;w=0;goto end;}
  float vc=d1*d4-d3*d2; if(vc<=0&&d1>=0&&d3<=0){v=d1/(d1-d3);w=0;goto end;}
  float cp[3]={p[0]-c[0],p[1]-c[1],p[2]-c[2]},d5=D(ab,cp),d6=D(ac,cp); if(d6>=0&&d5<=d6){v=0;w=1;goto end;}
  float vb=d5*d2-d1*d6; if(vb<=0&&d2>=0&&d6<=0){v=0;w=d2/(d2-d6);goto end;}
  float va=d3*d6-d5*d4; if(va<=0&&d4-d3>=0&&d5-d6>=0){w=(d4-d3)/((d4-d3)+(d5-d6));v=1-w;goto end;}
  { float q=1/(va+vb+vc); v=vb*q; w=vc*q; }
  end:; float r=0; for(int i=0;i<3;i++){ float x=ap[i]-v*ab[i]-w*ac[i]; r+=x*x; } return r; }
// V 身體頂點（已轉到武器座標）、T 三角面、G 每面的部位；P 武器頂點、Q 三角面；S 武器表面取樣點。cnt／deep 依部位累計相交對數與插入深度，tip 記最深那點
void touch(int nv,const float*V,int nt,const int*T,const int*G,int ng,int np,const float*P,int nq,const int*Q,int ns,const float*S,int*cnt,float*deep,float*tip,const int*skip){
  float lo[3]={9,9,9},hi[3]={-9,-9,-9}; for(int i=0;i<np;i++)for(int k=0;k<3;k++){float x=P[3*i+k]; if(x<lo[k])lo[k]=x; if(x>hi[k])hi[k]=x;}
  for(int i=0;i<ng;i++){cnt[i]=0;deep[i]=0;}
  float h0[3]={9,9,9},h1[3]={-9,-9,-9}; // 相交處的框：深度只量這附近的取樣點
  int*C=malloc(nt*sizeof(int)),nc=0,any=0; float pad=.1f;
  for(int t=0;t<nt;t++){ int ok=1; for(int k=0;k<3&&ok;k++){float a=V[3*T[3*t]+k],b=V[3*T[3*t+1]+k],c=V[3*T[3*t+2]+k],mn=fminf(a,fminf(b,c)),mx=fmaxf(a,fmaxf(b,c)); if(mx<lo[k]-pad||mn>hi[k]+pad)ok=0;} if(ok)C[nc++]=t; }
  if(!nc){free(C);return;}
  float*B=malloc(nc*6*sizeof(float)); for(int i=0;i<nc;i++)for(int k=0;k<3;k++){float a=V[3*T[3*C[i]]+k],b=V[3*T[3*C[i]+1]+k],c=V[3*T[3*C[i]+2]+k];B[6*i+k]=fminf(a,fminf(b,c));B[6*i+3+k]=fmaxf(a,fmaxf(b,c));}
  int L=0; for(int k=1;k<3;k++) if(hi[k]-lo[k]>hi[L]-lo[L]) L=k; // 沿武器長軸切 64 格，三角面只和同格的比
  enum{NB=128}; float cell=(hi[L]-lo[L])/NB+1e-6f; int*head=calloc(NB+1,sizeof(int)),*list=0,tot=0; 
  #define SLOT(x) ((x)<lo[L]?0:(x)>=hi[L]?NB-1:(int)(((x)-lo[L])/cell))
  for(int pass=0;pass<2;pass++){ if(pass){int a=0;for(int b=0;b<=NB;b++){int c=head[b];head[b]=a;a+=c;}tot=a;list=malloc((tot+1)*sizeof(int));}
    for(int i=0;i<nc;i++){ float*o=B+6*i; int ok=!skip[G[C[i]]]; for(int k=0;k<3;k++) if(o[3+k]<lo[k]||o[k]>hi[k]) ok=0; if(!ok)continue; for(int b=SLOT(o[L]);b<=SLOT(o[3+L]);b++) if(pass) list[head[b]++]=i; else head[b]++; }
    if(pass) for(int b=NB;b>0;b--) head[b]=head[b-1]; if(pass) head[0]=0; }
  int*seen=malloc(nc*sizeof(int)); memset(seen,255,nc*sizeof(int));
  if(tot) for(int q=0;q<nq;q++){ const float*a=P+3*Q[3*q],*b=P+3*Q[3*q+1],*c=P+3*Q[3*q+2]; float mn[3],mx[3]; for(int k=0;k<3;k++){mn[k]=fminf(a[k],fminf(b[k],c[k]));mx[k]=fmaxf(a[k],fmaxf(b[k],c[k]));}
    for(int w=SLOT(mn[L]);w<=SLOT(mx[L]);w++) for(int z_=head[w];z_<head[w+1];z_++){ int i=list[z_]; if(seen[i]==q)continue; seen[i]=q; float*o=B+6*i; if(o[3]<mn[0]||o[0]>mx[0]||o[4]<mn[1]||o[1]>mx[1]||o[5]<mn[2]||o[2]>mx[2])continue; int t=C[i]; const float*x=V+3*T[3*t],*y=V+3*T[3*t+1],*z=V+3*T[3*t+2];
      if(seg(a,b,x,y,z)||seg(b,c,x,y,z)||seg(c,a,x,y,z)||seg(x,y,a,b,c)||seg(y,z,a,b,c)||seg(z,x,a,b,c)){cnt[G[t]]++;any=1;for(int k=0;k<3;k++){if(mn[k]<h0[k])h0[k]=mn[k];if(mx[k]>h1[k])h1[k]=mx[k];}} } }
  int*E_=malloc(nc*sizeof(int)),ne=0; if(any) for(int i=0;i<nc;i++){ float*o=B+6*i; int ok=1; for(int k=0;k<3;k++) if(o[3+k]<h0[k]-.17f||o[k]>h1[k]+.17f) ok=0; if(ok)E_[ne++]=i; } // 取樣點離相交處 5 公分、最近面 12 公分以內，更遠的不用比
  int*RH[3]={0,0,0},*RL[3]={0,0,0}; float r0[3],rc[3]; enum{NR=512}; // 射線只和同一條窄帶裡的三角面比
  if(any) for(int s=0;s<ns;s++){ const float*p=S+3*s; int far=0; for(int k=0;k<3;k++) if(p[k]<h0[k]-.05f||p[k]>h1[k]+.05f) far=1; if(far)continue; // 先看在不在身體裡（便宜），在裡面才量離表面多遠
    int vote=0; for(int ax=0;ax<3;ax++){ int u=(ax+1)%3,v=(ax+2)%3,n=0; float px=p[u]+1.3e-5f,py=p[v]+2.1e-5f; // 三個軸向各射一條線數奇偶
      if(!RH[ax]){ float m0=1e9f,m1=-1e9f; for(int t=0;t<3*nt;t++){float x=V[3*T[t]+u]; if(x<m0)m0=x; if(x>m1)m1=x;} r0[ax]=m0; rc[ax]=(m1-m0)/NR+1e-6f; int*h=RH[ax]=calloc(NR+1,sizeof(int));
        #define BAND(x) ({int z_=(int)floorf(((x)-r0[ax])/rc[ax]); z_<0?0:z_>=NR?NR-1:z_;})
        for(int pass=0;pass<2;pass++){ if(pass){int q=0;for(int b=0;b<=NR;b++){int c=h[b];h[b]=q;q+=c;}RL[ax]=malloc((q+1)*sizeof(int));}
          for(int t=0;t<nt;t++){float a=V[3*T[3*t]+u],b=V[3*T[3*t+1]+u],c=V[3*T[3*t+2]+u]; int e=BAND(fmaxf(a,fmaxf(b,c))); for(int k=BAND(fminf(a,fminf(b,c)));k<=e;k++) if(pass)RL[ax][h[k]++]=t; else h[k]++;}
          if(pass){for(int b=NR;b>0;b--)h[b]=h[b-1];h[0]=0;} } }
      if(px<r0[ax]||px>r0[ax]+rc[ax]*NR) continue;
      for(int z=RH[ax][BAND(px)],ze=RH[ax][BAND(px)+1];z<ze;z++){ int t=RL[ax][z]; const float*a=V+3*T[3*t],*b=V+3*T[3*t+1],*c=V+3*T[3*t+2]; if(a[ax]<p[ax]&&b[ax]<p[ax]&&c[ax]<p[ax])continue;
        float d1=(b[u]-a[u])*(py-a[v])-(b[v]-a[v])*(px-a[u]),d2=(c[u]-b[u])*(py-b[v])-(c[v]-b[v])*(px-b[u]),d3=(a[u]-c[u])*(py-c[v])-(a[v]-c[v])*(px-c[u]); if((d1<0||d2<0||d3<0)&&(d1>0||d2>0||d3>0))continue; float w=d1+d2+d3; if(w==0)continue; if((d2*a[ax]+d3*b[ax]+d1*c[ax])/w>p[ax])n++; }
      vote+=n&1; }
    if(vote<2)continue; float best=.0144f; int who=-1;
    for(int e_=0;e_<ne;e_++){ int i=E_[e_]; float*o=B+6*i,g=0; for(int k=0;k<3;k++){float e=p[k]<o[k]?o[k]-p[k]:p[k]>o[3+k]?p[k]-o[3+k]:0;g+=e*e;} if(g>=best)continue; int t=C[i]; float r=near2(p,V+3*T[3*t],V+3*T[3*t+1],V+3*T[3*t+2]); if(r<best){best=r;who=G[t];} }
    if(who<0||best<9e-6f||best<=deep[who]*deep[who]) continue;
    {deep[who]=sqrtf(best); memcpy(tip+3*who,p,12);} }
  free(C);free(B);free(head);free(list);free(seen);free(E_); for(int k=0;k<3;k++){free(RH[k]);free(RL[k]);}
}
// 蒙皮（四根骨頭加權，A 每根 3x4）與座標轉換，numpy 做同一件事要慢十幾倍
void skin(int n,const float*v,const int*ix,const float*w,const float*A,float*o){ for(int i=0;i<n;i++,v+=4,ix+=4,w+=4,o+=3){ float m[12]; for(int k=0;k<12;k++) m[k]=w[0]*A[12*ix[0]+k]+w[1]*A[12*ix[1]+k]+w[2]*A[12*ix[2]+k]+w[3]*A[12*ix[3]+k];
  for(int r=0;r<3;r++) o[r]=m[4*r]*v[0]+m[4*r+1]*v[1]+m[4*r+2]*v[2]+m[4*r+3]; } }
void move(int n,const float*v,const float*A,float*o){ for(int i=0;i<n;i++,v+=3,o+=3) for(int r=0;r<3;r++) o[r]=A[4*r]*v[0]+A[4*r+1]*v[1]+A[4*r+2]*v[2]+A[4*r+3]; }
