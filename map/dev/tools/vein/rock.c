// 石頭與礦脈的形狀函式：大切面（多面體倒圓）＋鑿痕＋細裂；材質、切面編號、離礦脈距離一起算
#include <math.h>
#include <string.h>
#define MAXR 40
#define MAXP 40
typedef struct{float c[3];int n;float pl[MAXP][4];float k;int kind;int id;float rad;}Rock; // kind 0 岩石 1 鐵 2 鏽土
static Rock R[MAXR];static int NR=0;
void reset(){NR=0;}
void add(float*c,int n,float*pl,float k,int kind){Rock*r=&R[NR];memcpy(r->c,c,12);r->n=n;memcpy(r->pl,pl,n*16);r->k=k;r->kind=kind;r->rad=0;for(int i=0;i<n;i++)if(pl[i*4+3]>r->rad)r->rad=pl[i*4+3];r->rad*=1.3f;r->id=NR++;}
static inline unsigned h3(int x,int y,int z,int s){unsigned h=x*374761393u+y*668265263u+z*2147483647u+s*1274126177u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=2654435761u;return h^(h>>15);}
static inline float rf(unsigned*h){*h=*h*1664525u+1013904223u;return ((*h)>>8)*(1.f/16777216.f);}
// 鑿痕：四面體格子上的直線內插＝一片片接得起來的平切面，交界是稜或溝
static float chip(const float*p0,float c,int s,int*cell,float*edge){float p[3]={p0[0]/c,p0[1]/c,p0[2]/c};
 float w0=sinf(p[1]*1.9f+s)*.22f,w1=sinf(p[2]*1.7f+s*2)*.22f,w2=sinf(p[0]*2.1f+s*3)*.22f;p[0]+=w0;p[1]+=w1;p[2]+=w2;
 float k=(p[0]+p[1]+p[2])/3;int b[3]={(int)floorf(p[0]+k),(int)floorf(p[1]+k),(int)floorf(p[2]+k)};float g=(b[0]+b[1]+b[2])/6.f;float f[3]={p[0]-b[0]+g,p[1]-b[1]+g,p[2]-b[2]+g};
 int o[3]={0,1,2};for(int a=0;a<2;a++)for(int q=0;q<2-a;q++)if(f[o[q]]<f[o[q+1]]){int t=o[q];o[q]=o[q+1];o[q+1]=t;}
 // 單形內的重心座標（斜座標）
 float u[3];float sk=f[0]+f[1]+f[2];for(int a=0;a<3;a++)u[a]=f[o[a]]+sk/3;float t[3]={u[0],u[1],u[2]};
 float w[4]={1-t[0],t[0]-t[1],t[1]-t[2],t[2]};int v[3]={b[0],b[1],b[2]};float r=0,m=1;unsigned id=0;
 for(int a=0;a<4;a++){unsigned h=h3(v[0],v[1],v[2],s);r+=w[a]*((h&0xffff)/65535.f*2-1);if(w[a]<m)m=w[a];id=id*31+h;if(a<3)v[o[a]]++;}
 if(cell)*cell=(int)(id&0x7fffffff);if(edge)*edge=m*c*.8f;return r*c;}
static float vnoise(const float*p,float c,int s){float q[3],f[3];int b[3];for(int i=0;i<3;i++){q[i]=p[i]/c;b[i]=(int)floorf(q[i]);f[i]=q[i]-b[i];f[i]=f[i]*f[i]*(3-2*f[i]);}
 float r=0;for(int i=0;i<2;i++)for(int j=0;j<2;j++)for(int k=0;k<2;k++){unsigned h=h3(b[0]+i,b[1]+j,b[2]+k,s);r+=((h&0xffff)/65535.f*2-1)*(i?f[0]:1-f[0])*(j?f[1]:1-f[1])*(k?f[2]:1-f[2]);}return r;}
float noise1(float x,float y,float z,float c,int s){float p[3]={x,y,z};return vnoise(p,c,s);}
static inline float lbd(const Rock*r,const float*p){float a=p[0]-r->c[0],b=p[1]-r->c[1],c=p[2]-r->c[2];return sqrtf(a*a+b*b+c*c)-r->rad;}
static float poly(const Rock*r,const float*p,int*fac,float*gap){float m=-1e9,m2=-1e9;int mi=0;float d[MAXP];for(int i=0;i<r->n;i++){d[i]=(p[0]-r->c[0])*r->pl[i][0]+(p[1]-r->c[1])*r->pl[i][1]+(p[2]-r->c[2])*r->pl[i][2]-r->pl[i][3];if(d[i]>m){m2=m;m=d[i];mi=i;}else if(d[i]>m2)m2=d[i];}
 float s=0;for(int i=0;i<r->n;i++){float e=(d[i]-m)/r->k;if(e>-12)s+=expf(e);}if(fac)*fac=mi;if(gap)*gap=m-m2;return m+r->k*logf(s);}
// out: 距離；info[0]石頭編號 [1]大切面編號 [2]離大稜多遠 [3]離礦脈 [4]鑿痕格 [5]離鑿痕邊
static float veinD(const float*p,float*rust){float d=1e9,u=1e9;for(int i=0;i<NR;i++){if(R[i].kind==0)continue;{float b=lbd(&R[i],p);if(b>.12f){if(b<d)d=b;if(b<u)u=b;continue;}}float e=poly(&R[i],p,0,0);if(R[i].kind==1&&e<d)d=e;if(R[i].kind==2&&e<u)u=e;}if(rust)*rust=u;return d;}
float sdf(const float*p,int part,int detail,float*info){
 float best=1e9;int bi=-1,bf=0;float bg=0;
 if(part==0){
  float second=1e9;
  for(int i=0;i<NR;i++){if(R[i].kind)continue;{float b=lbd(&R[i],p);if(b>best)continue;if(b>.12f){best=b;bi=i;continue;}}int f;float g;float d=poly(&R[i],p,&f,&g);if(d<best){second=best;best=d;bi=i;bf=f;bg=g;}else if(d<second)second=d;}
  if(best>.2f&&!info)return best;
  float rust,v=veinD(p,&rust);float w=v<rust?v:rust;int cell=0;float ce=1;
  if(detail&&best<.12f){float q[3]={p[0]+bi*7.3f,p[1]+bi*3.1f,p[2]-bi*5.7f};float a=chip(q,.46f,3,&cell,&ce);float a2=chip(q,.20f,4,0,0);float c2=chip(q,.085f,7,0,0);
   // 靠近大稜的地方缺角多，大面中間較平
   float near=1-fminf(1,bg/.16f);best+=a*.110f+a2*(.045f+.10f*near)+c2*(.004f+.12f*near*near)+vnoise(q,.05f,5)*.0010f+vnoise(q,.018f,6)*.0006f;}
  // 礦脈挖出來的凹槽，邊緣崩口
  float rim=w-.018f+(detail?chip(p,.09f,21,0,0)*.35f:0);float cav=-(rim);
  if(info){info[0]=bi;info[1]=bf;info[2]=bg;info[3]=w;info[4]=(float)(cell%9973);info[5]=ce;info[6]=cav>best?1:0;}
  float k=.012f,h=fmaxf(0,k-fabsf(best-cav))/k;return fmaxf(best,cav)+h*h*k*.25f;
 }
 // 礦脈：鐵塊＋鏽土
 float iron=1e9,rust=1e9;int ii=0,ff=0;float gg=0;
 for(int i=0;i<NR;i++){if(!R[i].kind)continue;{float b=lbd(&R[i],p);if(b>.12f){if(R[i].kind==1){if(b<iron)iron=b;}else if(b<rust)rust=b;continue;}}int f;float g;float d=poly(&R[i],p,&f,&g);if(R[i].kind==1){if(d<iron){iron=d;ii=i;ff=f;gg=g;}}else{float k=.05f,h=fmaxf(0,k-fabsf(rust-d))/k;rust=fminf(rust,d)-h*h*k*.25f;}}
 int cell=0;float ce=1;
 if(detail&&fminf(iron,rust)<.09f){float a=chip(p,.105f,11,&cell,&ce),b=chip(p,.045f,12,0,0);iron+=a*.16f+b*.05f+vnoise(p,.016f,14)*.0008f;
  rust+=chip(p,.055f,15,0,0)*.24f+vnoise(p,.09f,16)*.012f+vnoise(p,.022f,17)*.006f;}
 if(info){info[0]=ii;info[1]=ff;info[2]=gg;info[3]=iron-rust;info[4]=(float)(cell%9973);info[5]=ce;info[6]=iron<rust?1:0;}
 return fminf(iron,rust);
}
void grid(float*o,float h,int nx,int ny,int nz,int part,int detail,float*out){for(int i=0;i<nx;i++)for(int j=0;j<ny;j++)for(int k=0;k<nz;k++){float p[3]={o[0]+i*h,o[1]+j*h,o[2]+k*h};out[(i*ny+j)*nz+k]=sdf(p,part,detail,0);}}
static void grad(const float*p,int part,float e,float*g){float a=0;for(int i=0;i<3;i++){float q[3]={p[0],p[1],p[2]};q[i]+=e;float u=sdf(q,part,1,0);q[i]-=2*e;g[i]=u-sdf(q,part,1,0);a+=g[i]*g[i];}a=1/sqrtf(a+1e-20f);for(int i=0;i<3;i++)g[i]*=a;}
static float scene(const float*p,int withOre){float a=sdf(p,0,1,0);if(withOre){float b=sdf(p,1,1,0);if(b<a)a=b;}float g=p[1]+.02f;return a<g?a:g;}
// 逐點烘焙：把貼圖點投到細節表面，算法線、凹凸（兩種尺度）、遮蔽
void bake(int n,float*P,float*N,int part,float*outN,float*curv,float*ao,float*info){
 for(int i=0;i<n;i++){float p[3]={P[i*3],P[i*3+1],P[i*3+2]},*nn=N+i*3;for(int t=0;t<6;t++){float d=sdf(p,part,1,0);if(d>.05f)d=.05f;if(d<-.05f)d=-.05f;for(int k=0;k<3;k++)p[k]-=nn[k]*d*.8f;}
  float g[3];grad(p,part,.0016f,g);memcpy(outN+i*3,g,12);sdf(p,part,1,info+i*7);
  // 凸稜為正：周圍取樣的平均距離
  float c=sdf(p,part,1,0);for(int s=0;s<2;s++){float r=s?.032f:.009f,a=0;float t1[3]={g[1],-g[0],0};if(fabsf(g[2])>.9f){t1[0]=0;t1[1]=g[2];t1[2]=-g[1];}float l=1/sqrtf(t1[0]*t1[0]+t1[1]*t1[1]+t1[2]*t1[2]);for(int k=0;k<3;k++)t1[k]*=l;float t2[3]={g[1]*t1[2]-g[2]*t1[1],g[2]*t1[0]-g[0]*t1[2],g[0]*t1[1]-g[1]*t1[0]};
   for(int m=0;m<8;m++){float co=cosf(m*.7853982f),si=sinf(m*.7853982f);float q[3];for(int k=0;k<3;k++)q[k]=p[k]+(t1[k]*co+t2[k]*si)*r;a+=sdf(q,part,1,0);}curv[i*2+s]=(a/8-c)/r;}
  float o=0,w=0;static const float D[14][3]={{0,0,1},{.7,0,.7},{-.7,0,.7},{0,.7,.7},{0,-.7,.7},{.5,.5,.7},{-.5,.5,.7},{.5,-.5,.7},{-.5,-.5,.7},{.92,0,.38},{-.92,0,.38},{0,.92,.38},{0,-.92,.38},{0,0,1}};
  float t1[3]={g[1],-g[0],0};if(fabsf(g[2])>.9f){t1[0]=0;t1[1]=g[2];t1[2]=-g[1];}float l=1/sqrtf(t1[0]*t1[0]+t1[1]*t1[1]+t1[2]*t1[2]);for(int k=0;k<3;k++)t1[k]*=l;float t2[3]={g[1]*t1[2]-g[2]*t1[1],g[2]*t1[0]-g[0]*t1[2],g[0]*t1[1]-g[1]*t1[0]};
  for(int m=0;m<13;m++){float d[3];for(int k=0;k<3;k++)d[k]=t1[k]*D[m][0]+t2[k]*D[m][1]+g[k]*D[m][2];float occ=0,t=.02f;for(int s=0;s<5;s++){float q[3];for(int k=0;k<3;k++)q[k]=p[k]+g[k]*.004f+d[k]*t;float e=scene(q,part);float x=1-e/(t*.8f);if(x>occ)occ=x;t*=1.9f;}if(occ>1)occ=1;o+=occ*D[m][2];w+=D[m][2];}
  ao[i]=1-o/w;memcpy(P+i*3,p,12);}
}
void render(int W,int H,const float*org,const float*rx,const float*uy,const float*fw,float sx,int which,float*out){ // out: hit, normal3, info7, part
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){float p0[3],*o=out+(y*W+x)*12;for(int k=0;k<3;k++)p0[k]=org[k]+rx[k]*(x-W/2)*sx+uy[k]*(H/2-y)*sx;float t=0;int hit=0,part=0;o[0]=0;
  for(int s=0;s<140&&t<8;s++){float p[3]={p0[0]+fw[0]*t,p0[1]+fw[1]*t,p0[2]+fw[2]*t};float a=sdf(p,0,1,0),b=which?sdf(p,1,1,0):1e9;float d=a<b?a:b;if(p[1]<0)d=fminf(d,1e9);part=a<b?0:1;if(d<.0015f){hit=1;break;}t+=d*.75f+.0004f;}
  if(hit){float p[3]={p0[0]+fw[0]*t,p0[1]+fw[1]*t,p0[2]+fw[2]*t};if(p[1]<-.02f)continue;o[0]=t+.001f;grad(p,part,.002f,o+1);sdf(p,part,1,o+4);o[11]=part;}}
}
// 展圖三角形 → 每個貼圖點的位置、法線、切線
void raster(int S,int nt,const int*F,const float*V,const float*NN,const float*UV,float*P,float*Nr,float*T,float*B,unsigned char*M){
 for(int t=0;t<nt;t++){const int*f=F+t*3;float u[3],v[3];for(int k=0;k<3;k++){u[k]=UV[f[k]*2]*S-.5f;v[k]=UV[f[k]*2+1]*S-.5f;}
  float D=(u[1]-u[0])*(v[2]-v[0])-(u[2]-u[0])*(v[1]-v[0]);if(fabsf(D)<1e-9f)continue;
  float tx[3],bx[3];for(int k=0;k<3;k++){float e1=V[f[1]*3+k]-V[f[0]*3+k],e2=V[f[2]*3+k]-V[f[0]*3+k];tx[k]=(e1*(v[2]-v[0])-e2*(v[1]-v[0]))/D;bx[k]=(e2*(u[1]-u[0])-e1*(u[2]-u[0]))/D;}
  int x0=(int)floorf(fminf(u[0],fminf(u[1],u[2])))-1,x1=(int)ceilf(fmaxf(u[0],fmaxf(u[1],u[2])))+1,y0=(int)floorf(fminf(v[0],fminf(v[1],v[2])))-1,y1=(int)ceilf(fmaxf(v[0],fmaxf(v[1],v[2])))+1;
  for(int y=y0<0?0:y0;y<=y1&&y<S;y++)for(int x=x0<0?0:x0;x<=x1&&x<S;x++){float a=((x-u[0])*(v[2]-v[0])-(u[2]-u[0])*(y-v[0]))/D,b=((u[1]-u[0])*(y-v[0])-(x-u[0])*(v[1]-v[0]))/D,c=1-a-b;float m=fminf(a,fminf(b,c));int i=y*S+x;float tol=1.2f/sqrtf(fabsf(D));if(m<-tol)continue;int inside=m>=-1e-4f;if(M[i]==2||(M[i]&&!inside))continue;M[i]=inside?2:1;
   for(int k=0;k<3;k++){P[i*3+k]=c*V[f[0]*3+k]+a*V[f[1]*3+k]+b*V[f[2]*3+k];Nr[i*3+k]=c*NN[f[0]*3+k]+a*NN[f[1]*3+k]+b*NN[f[2]*3+k];T[i*3+k]=tx[k];B[i*3+k]=bx[k];}}}
}
