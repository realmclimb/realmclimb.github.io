// 三角面分格。沿每條格線射線取各自的實心高度區間，另外用面對面的穿越線段確認。
// 開口、單層薄片不靠奇偶補成立體；有交線才列為網格相交。
#include <vector>
#include <algorithm>
#include <cmath>
#include <cstdint>
using namespace std;
struct V{
 float x,y,z;
 V operator-(V b) const{return {x-b.x,y-b.y,z-b.z};}
 V operator+(V b) const{return {x+b.x,y+b.y,z+b.z};}
 V operator*(float f) const{return {x*f,y*f,z*f};}
 V cross(V b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
 float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
};
struct Face{V a,b,c;};
static bool pierce(V a,V b,const Face& f,V &p){
 V u=f.b-f.a,v=f.c-f.a,d=b-a,w=a-f.a,n=d.cross(v);
 float h=u.dot(n);if(abs(h)<1e-9f)return false;
 float x=w.dot(n)/h;if(x<0||x>1)return false;
 V m=w.cross(u);float y=d.dot(m)/h;if(y<0||x+y>1)return false;
 float t=v.dot(m)/h;if(t<=.00001f||t>=.99999f)return false;
 p=a+d*t;return true;
}
static bool test(const Face &a,const Face &b,V &p){
 return pierce(a.a,a.b,b,p)||pierce(a.b,a.c,b,p)||pierce(a.c,a.a,b,p);
}
struct Cell{vector<float> zs[2]; vector<Face> faces;};
extern "C" int intersect(V *a,unsigned *ia,int na,V *b,unsigned *ib,int nb,float *box,float pitch,float*res,float*grid){
 res[8]=-1e6;
 float x=box[0],y=box[1],bot=box[2],top=box[5];
 int w=1+int((box[3]-x)/pitch),h=1+int((box[4]-y)/pitch);
 if(w*h>500000)return -1;
 vector<Cell> cells(w*h);V low={1e6,1e6,1e6},high={-1e6,-1e6,-1e6};int hit=0;
 for(int s=0;s<2;++s){
  V* v=s?b:a;unsigned* ix=s?ib:ia;int n=s?nb:na;
  for(int i=0;i<n;i++,ix+=3){
   V A=v[ix[0]],B=v[ix[1]],C=v[ix[2]];
   float l=min({A.x,B.x,C.x}),r=max({A.x,B.x,C.x}),d=min({A.y,B.y,C.y}),u=max({A.y,B.y,C.y});
   if(r<x||u<y||l>box[3]||d>box[4])continue;
   int x0=max(0,int((l-x)/pitch)),x1=min(w-1,int((r-x)/pitch)),y0=max(0,int((d-y)/pitch)),y1=min(h-1,int((u-y)/pitch));
   V F=B-A,G=C-A;float det=F.x*G.y-G.x*F.y;
   bool overlap=min({A.z,B.z,C.z})<=top&&max({A.z,B.z,C.z})>=bot;
   for(int j=y0;j<=y1;j++)for(int k=x0;k<=x1;k++){
    Cell &c=cells[j*w+k];
    if(overlap){
     Face f={A,B,C};
     if(!s)c.faces.push_back(f);
     else for(auto &other:c.faces){
      V p;if(test(f,other,p)||test(other,f,p)){
       if(int((p.x-x)/pitch)!=k||int((p.y-y)/pitch)!=j)continue;
       float gx=clamp(p.x*.4f,0.f,479.999f),gy=clamp(p.y*.4f,0.f,439.999f);
       float*G=grid+int(gx)+481*int(gy);gx-=int(gx);gy-=int(gy);
       float ground=gx+gy<=1?G[0]+gx*(G[1]-G[0])+gy*(G[481]-G[0]):G[482]+(1-gx)*(G[481]-G[482])+(1-gy)*(G[1]-G[482]);
       res[8]=max(res[8],p.z-ground);
       low={min(low.x,p.x),min(low.y,p.y),min(low.z,p.z)};high={max(high.x,p.x),max(high.y,p.y),max(high.z,p.z)};hit++;
      }
     }
    }
    if(abs(det)<1e-10f)continue;
    float dx=x+(k+.5f)*pitch-A.x,dy=y+(j+.5f)*pitch-A.y;
    float t=(G.y*dx-G.x*dy)/det,q=(F.x*dy-F.y*dx)/det;
    if(t>=0&&q>=0&&t+q<=1)c.zs[s].push_back(A.z+t*F.z+q*G.z);
   }
  }
 }
 if(!hit)return 0;
 float depth=0,area=0;
 for(auto &c:cells){
  auto &p=c.zs[0],&q=c.zs[1];if(p.empty()||q.empty())continue;
  sort(p.begin(),p.end());sort(q.begin(),q.end());float best=0;
  for(size_t i=1;i<p.size();i+=2)for(size_t j=1;j<q.size();j+=2)
   best=max(best,min(p[i],q[j])-max(p[i-1],q[j-1]));
  depth=max(depth,best);if(best>.01f)area+=pitch*pitch;
 }
 res[0]=depth;res[1]=area;res[2]=low.x;res[3]=low.y;res[4]=low.z;res[5]=high.x;res[6]=high.y;res[7]=high.z;return hit;
}
// 植物矩陣是 Three.js 的欄優先排列。樹冠不拿來算樹幹相撞。
extern "C" void plant(int n,V*p,float*m,V*out){
 for(int i=0;i<n;i++){
 V a=p[i];auto f=[&](int j){return m[j]*a.x+m[j+4]*a.y+m[j+8]*a.z+m[j+12];};
 out[i]={600+f(0),550-f(2),f(1)};
 }}
extern "C" void floorGap(int n,V*p,float*g,float low,float *out){
 float a=1e9,b=-1e9;int k=0;
 for(int i=0;i<n;i++){
  V v=p[i];if(v.z>low)continue;float x=clamp(v.x*.4f,0.f,479.999f),y=clamp(v.y*.4f,0.f,439.999f);
  float*q=g+int(x)+481*int(y);x-=int(x);y-=int(y);
  float h=x+y<=1?q[0]+x*(q[1]-q[0])+y*(q[481]-q[0]):q[482]+(1-x)*(q[481]-q[482])+(1-y)*(q[1]-q[482]);
  if(v.z-h<a){a=v.z-h;k=i;} b=max(b,v.z-h);
 }
 out[0]=a;out[1]=b;out[2]=p[k].x;out[3]=p[k].y;out[4]=p[k].z;
}
// 物件上每個取樣點的最高交點（用於草尖出板與支撐面）。
extern "C" void top(V*p,unsigned*ix,int n,V*xy,int count,float*out){
 for(int i=0;i<n;i++){
  V a=p[ix[3*i]],b=p[ix[3*i+1]],c=p[ix[3*i+2]],u=b-a,v=c-a;
  float det=u.x*v.y-u.y*v.x;if(fabs(det)<1e-10)continue;
  for(int j=0;j<count;j++){
   V d=xy[j]-a; float s=(d.x*v.y-d.y*v.x)/det;
   if(s<0||s>1)continue;
   float t=(d.y*u.x-d.x*u.y)/det;
   if(t>=0&&s+t<=1)out[j]=max(out[j],a.z+s*u.z+t*v.z);
  }
 }
}
// 正交投影，深度測試。輸入螢幕座標和每三角形顏色。
extern "C" void draw(int w,int h,float* z,unsigned char*im,V*p,unsigned*ix,int n,unsigned char*rgb){
 for(int i=0;i<n;i++){
  V a=p[ix[3*i]],b=p[ix[3*i+1]],c=p[ix[3*i+2]],u=b-a,v=c-a;
  float det=u.x*v.y-u.y*v.x;if(fabs(det)<1e-6)continue;
  V normal=u.cross(v);
  float l=(normal.x*.34f-normal.y*.73f+normal.z*.59f)*(det>0?1:-1)/sqrt(normal.dot(normal));
  float light=.67f+.36f*l;
  int x0=max(0,(int)floor(min({a.x,b.x,c.x}))),x1=min(w-1,(int)ceil(max({a.x,b.x,c.x})));
  int y0=max(0,(int)floor(min({a.y,b.y,c.y}))),y1=min(h-1,(int)ceil(max({a.y,b.y,c.y})));
  if(x1<x0)continue;
  for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
   float s=((x-a.x)*v.y-(y-a.y)*v.x)/det,t=((y-a.y)*u.x-(x-a.x)*u.y)/det;
   if(s<0||t<0||s+t>1)continue;
   float d=a.z+s*u.z+t*v.z;int j=x+y*w;
   if(d<=z[j])continue;
   z[j]=d;
   for(int k=0;k<3;k++)im[j*3+k]=min(255.f,rgb[k]*light);
  }
 }
}
