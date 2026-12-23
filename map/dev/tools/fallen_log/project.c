#include <math.h>
void project(double *st,int count,int *ids,double *b){
 for(int i=0;i<count;i++,st+=6){
   double x=st[0]*1024-.5,y=st[1]*1024-.5,u=(st[2]-st[0])*1024,v=(st[3]-st[1])*1024,s=(st[4]-st[0])*1024,t=(st[5]-st[1])*1024;
   double det=u*t-v*s;
   if(fabs(det)<1e-10)continue;
   for(int j=fmax(0,y+fmin(0,fmin(v,t)));j<=fmin(1023,y+fmax(0,fmax(v,t)));j++)
   for(int k=fmax(0,x+fmin(0,fmin(u,s)));k<=fmin(1023,x+fmax(0,fmax(u,s)));k++){
    double a=((k-x)*t-(j-y)*s)/det,c=((j-y)*u-(k-x)*v)/det;
    if(a<0||c<0||a+c>1)continue;
    int h=j*1024+k;ids[h]=i;b[h*3]=1-a-c;b[h*3+1]=a;b[h*3+2]=c;
   }
 }
}
