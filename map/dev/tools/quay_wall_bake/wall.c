// 石頭與礦脈的形狀函式：大切面（多面體倒圓）＋鑿痕＋細裂；材質、切面編號、離礦脈距離一起算
#include <math.h>
#include <string.h>
#define MAXR 200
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

typedef struct{float x0,x1,y0,y1,z0,z1;}Box;static Box BX[MAXR];
static float ZT[16],YT[17];static int NC=0;           // 每層：牆面深度、上緣
static float PERIOD=0;static float SALT=-5.1f;static int TOWER=0;
static int RT[MAXR];void setrot(int i,int r){RT[i]=r;}
static float BN[128][6];static int NB=0;               // 藤壺：位置、朝外、半徑
void setup(int nc,float*y,float*z,float period,int tower){NC=nc;for(int i=0;i<=nc;i++)YT[i]=y[i];for(int i=0;i<nc;i++)ZT[i]=z[i];PERIOD=period;TOWER=tower;NB=0;memset(RT,0,sizeof RT);}
void setbox(int i,float*b){memcpy(&BX[i],b,24);}
void barn(float*b){memcpy(BN[NB++],b,16);}
static inline float bd(const Box*b,const float*p){float a=fmaxf(b->x0-p[0],p[0]-b->x1),c=fmaxf(b->y0-p[1],p[1]-b->y1),d=fmaxf(b->z0-p[2],p[2]-b->z1);a=fmaxf(a,0);c=fmaxf(c,0);d=fmaxf(d,0);return sqrtf(a*a+c*c+d*d);}
static inline float sst(float a,float b,float x){x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);}
// info：[0]石頭 [1]大面 [2]離大稜 [3]青苔量 [4]切面格 [5]離切面邊 [6]種類 0石 1縫 2苔 3藤壺 [7]離縫多近
float sdf(const float*p,int part,int detail,float*info){
 float best=1e9,second=1e9,bg=0;int bi=-1,bf=0;
 for(int i=0;i<NR;i++){float b=bd(&BX[i],p);if(b>best&&b>second)continue;if(b>.10f){if(b<best){second=best;best=b;bi=i;}else if(b<second)second=b;continue;}
  int f;float g;float d=poly(&R[i],p,&f,&g);if(d<best){second=best;best=d;bi=i;bf=f;bg=g;}else if(d<second)second=d;}
 if(best>.25f&&!info){float zm=0;int c=0;while(c<NC-1&&p[1]<YT[c+1])c++;zm=TOWER?fmaxf(fabsf(p[0]),fabsf(p[2])):p[2];float m=zm-(ZT[c<NC-1?c+1:c]+.02f);if(best>.25f&&m>.25f)return fminf(best,m)*.9f;}
 int cell=0;float ce=1;float stone=best;
 float de=1;if(bi>=0){const Box*B=&BX[bi];de=fminf(fminf(p[0]-B->x0,B->x1-p[0]),fminf(p[1]-B->y0,B->y1-p[1]))-.07f;if(TOWER&&RT[bi]){float dz=fminf(p[2]-B->z0,B->z1-p[2])-.07f,dx=fminf(p[0]-B->x0,B->x1-p[0])-.07f;de=fminf(fmaxf(dx,dz),fminf(p[1]-B->y0,B->y1-p[1])-.07f);}}
 if(detail&&best<.12f){float px=p[0],pz=p[2];int sd=bi;if(RT[bi]){sd=RT[bi]>>2;if((RT[bi]&3)==2){px=p[2];pz=-p[0];}}float q[3]={px+sd*7.3f,p[1]*1.35f+px*.25f+sd*3.1f,pz-sd*5.7f};float a=chip(q,.42f,3,0,0),b=chip(q,.17f,4,&cell,&ce),c=chip(q,.062f,7,0,0);
  float near=1-fminf(1,fmaxf(0,de)/.15f);near*=near;stone+=a*.060f+b*(.058f+.085f*near)+c*(.007f+.13f*near)+vnoise(q,.045f,5)*.0010f+vnoise(q,.016f,6)*.0006f;}
 // 灰縫：每層一個深度，往內縮
 int c=0;while(c<NC-1&&p[1]<YT[c+1])c++;float zz=TOWER?fmaxf(fabsf(p[0]),fabsf(p[2])):p[2];
 float zc=ZT[c];if(c<NC-1){float t=sst(YT[c+1]+.05f,YT[c+1]-.02f,p[1]);zc+=(ZT[c+1]-ZT[c])*t;}
 float nz=detail?vnoise(p,.11f,31)*.012f+vnoise(p,.03f,32)*.006f:0;
 float mort=zz-(zc-.150f+nz);if(p[1]>-.2f)mort=fmaxf(mort,p[1]+.045f+nz);
 // 青苔：長在橫縫與台階上，往下掛一點
 float mk=vnoise(p,.55f,41)*.6f+vnoise(p,.21f,42)*.4f;float dj=1e9;for(int k=1;k<NC;k++){float d=p[1]-YT[k];float e=d>0?d*2.2f:-d;if(e<dj)dj=e;}
 float wet=sst(SALT+.3f,SALT-2.2f,p[1]);float mo=sst(.20f-.16f*wet,.52f-.14f*wet,mk+.10f*vnoise(p,.07f,43))*sst(.17f+.10f*wet,.02f,dj);
 float moss=1e9;if(mo>.02f){moss=mort-(.105f*mo+.012f);if(detail)moss-=(vnoise(p,.035f,44)*.5f+.5f)*.020f+(vnoise(p,.014f,45))*.006f;float on=stone-.022f*sst(.35f,.8f,mo)*sst(.10f,.0f,dj)+(detail?.006f-(vnoise(p,.030f,46)*.5f+.5f)*.010f:.0f);moss=fminf(moss,on);}
 float d=fminf(stone,mort);int kd=stone<mort?0:1;{float k=.05f,h=fmaxf(0,k-fabsf(stone-mort))/k;d-=h*h*k*.25f;}
 if(moss<d){d=moss;kd=2;}
 for(int i=0;i<NB;i++){float x=p[0]-BN[i][0],y=p[1]-BN[i][1],z=p[2]-BN[i][2],r=BN[i][3];if(fabsf(x)>r*2.2f||fabsf(y)>r*2.2f||fabsf(z)>r*2.4f)continue;float rr=sqrtf(x*x+y*y);float an=atan2f(y,x);float rib=detail?cosf(an*9+i)*.07f*r:0;float rad=r*(1-.42f*sst(-.2f*r,1.0f*r,z))+rib;float s=rr-rad;float top=z-r*.95f-rib*.5f;float b=fmaxf(s,top)*.8f;float hole=.42f*r-rr;b=fmaxf(b,-fmaxf(rr-.44f*r,-(z-r*.35f))*.8f);if(b<d){d=b;kd=3;bi=i;}}
 if(info){info[0]=bi;info[1]=bi>=0?(p[1]-BX[bi].y0-.07f)/(BX[bi].y1-BX[bi].y0-.14f):0;info[2]=de;info[3]=mo;info[4]=(float)(cell%9973);info[5]=ce;info[6]=kd;info[7]=second-best;}
 return d;}
static void grad(const float*p,int part,float e,float*g){float a=0;for(int i=0;i<3;i++){float q[3]={p[0],p[1],p[2]};q[i]+=e;float u=sdf(q,part,1,0);q[i]-=2*e;g[i]=u-sdf(q,part,1,0);a+=g[i]*g[i];}a=1/sqrtf(a+1e-20f);for(int i=0;i<3;i++)g[i]*=a;}
static float scene(const float*p,int w){return sdf(p,0,1,0);}
// 逐點烘焙：把貼圖點投到細節表面，算法線、凹凸（兩種尺度）、遮蔽
void bake(int n,float*P,float*N,int part,float*outN,float*curv,float*ao,float*info){
 for(int i=0;i<n;i++){float p[3]={P[i*3],P[i*3+1],P[i*3+2]},*nn=N+i*3;float g[3];grad(p,part,.0016f,g);memcpy(outN+i*3,g,12);sdf(p,part,1,info+i*8);
  // 凸稜為正：周圍取樣的平均距離
  float c=sdf(p,part,1,0);for(int s=0;s<2;s++){float r=s?.032f:.009f,a=0;float t1[3]={g[1],-g[0],0};if(fabsf(g[2])>.9f){t1[0]=0;t1[1]=g[2];t1[2]=-g[1];}float l=1/sqrtf(t1[0]*t1[0]+t1[1]*t1[1]+t1[2]*t1[2]);for(int k=0;k<3;k++)t1[k]*=l;float t2[3]={g[1]*t1[2]-g[2]*t1[1],g[2]*t1[0]-g[0]*t1[2],g[0]*t1[1]-g[1]*t1[0]};
   for(int m=0;m<8;m++){float co=cosf(m*.7853982f),si=sinf(m*.7853982f);float q[3];for(int k=0;k<3;k++)q[k]=p[k]+(t1[k]*co+t2[k]*si)*r;a+=sdf(q,part,1,0);}curv[i*2+s]=(a/8-c)/r;}
  float o=0,w=0;static const float D[14][3]={{0,0,1},{.7,0,.7},{-.7,0,.7},{0,.7,.7},{0,-.7,.7},{.5,.5,.7},{-.5,.5,.7},{.5,-.5,.7},{-.5,-.5,.7},{.92,0,.38},{-.92,0,.38},{0,.92,.38},{0,-.92,.38},{0,0,1}};
  float t1[3]={g[1],-g[0],0};if(fabsf(g[2])>.9f){t1[0]=0;t1[1]=g[2];t1[2]=-g[1];}float l=1/sqrtf(t1[0]*t1[0]+t1[1]*t1[1]+t1[2]*t1[2]);for(int k=0;k<3;k++)t1[k]*=l;float t2[3]={g[1]*t1[2]-g[2]*t1[1],g[2]*t1[0]-g[0]*t1[2],g[0]*t1[1]-g[1]*t1[0]};
  for(int m=0;m<13;m++){float d[3];for(int k=0;k<3;k++)d[k]=t1[k]*D[m][0]+t2[k]*D[m][1]+g[k]*D[m][2];float occ=0,t=.02f;for(int s=0;s<5;s++){float q[3];for(int k=0;k<3;k++)q[k]=p[k]+g[k]*.004f+d[k]*t;float e=scene(q,part);float x=1-e/(t*.8f);if(x>occ)occ=x;t*=1.9f;}if(occ>1)occ=1;o+=occ*D[m][2];w+=D[m][2];}
  ao[i]=1-o/w;memcpy(P+i*3,p,12);}
}

// 沿斜上方往牆面打光線：每格一個距離（高度場，沒有背面、不會重疊）
static float TMAX=9;void settmax(float t){TMAX=t;}
void field(int W,int H,const float*o,const float*r,const float*u,const float*fw,float su,float sv,int detail,float*T,const float*T0){
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){float a=(x+.5f)*su,b=(y+.5f)*sv;float q[3];for(int k=0;k<3;k++)q[k]=o[k]+r[k]*a-u[k]*b;float t=T0?T0[y*W+x]-.03f:0,d=1;for(int s=0;s<220;s++){float p[3]={q[0]+fw[0]*t,q[1]+fw[1]*t,q[2]+fw[2]*t};d=sdf(p,0,detail,0);if(d<.0006f)break;t+=d*.7f;if(t>TMAX)break;}T[y*W+x]=t;}}
// 展圖三角形 → 每個貼圖點的位置、法線、切線
void raster(int S,int nt,const int*F,const float*V,const float*NN,const float*UV,float*P,float*Nr,float*T,float*B,unsigned char*M){
 for(int t=0;t<nt;t++){const int*f=F+t*3;float u[3],v[3];for(int k=0;k<3;k++){u[k]=UV[f[k]*2]*S-.5f;v[k]=UV[f[k]*2+1]*S-.5f;}
  float D=(u[1]-u[0])*(v[2]-v[0])-(u[2]-u[0])*(v[1]-v[0]);if(fabsf(D)<1e-9f)continue;
  float tx[3],bx[3];for(int k=0;k<3;k++){float e1=V[f[1]*3+k]-V[f[0]*3+k],e2=V[f[2]*3+k]-V[f[0]*3+k];tx[k]=(e1*(v[2]-v[0])-e2*(v[1]-v[0]))/D;bx[k]=(e2*(u[1]-u[0])-e1*(u[2]-u[0]))/D;}
  int x0=(int)floorf(fminf(u[0],fminf(u[1],u[2])))-1,x1=(int)ceilf(fmaxf(u[0],fmaxf(u[1],u[2])))+1,y0=(int)floorf(fminf(v[0],fminf(v[1],v[2])))-1,y1=(int)ceilf(fmaxf(v[0],fmaxf(v[1],v[2])))+1;
  for(int y=y0<0?0:y0;y<=y1&&y<S;y++)for(int x=x0<0?0:x0;x<=x1&&x<S;x++){float a=((x-u[0])*(v[2]-v[0])-(u[2]-u[0])*(y-v[0]))/D,b=((u[1]-u[0])*(y-v[0])-(x-u[0])*(v[1]-v[0]))/D,c=1-a-b;float m=fminf(a,fminf(b,c));int i=y*S+x;float tol=1.2f/sqrtf(fabsf(D));if(m<-tol)continue;int inside=m>=-1e-4f;if(M[i]==2||(M[i]&&!inside))continue;M[i]=inside?2:1;
   for(int k=0;k<3;k++){P[i*3+k]=c*V[f[0]*3+k]+a*V[f[1]*3+k]+b*V[f[2]*3+k];Nr[i*3+k]=c*NN[f[0]*3+k]+a*NN[f[1]*3+k]+b*NN[f[2]*3+k];T[i*3+k]=tx[k];B[i*3+k]=bx[k];}}}
}
float probe(float x,float y,float z){float p[3]={x,y,z};return sdf(p,0,1,0);}
