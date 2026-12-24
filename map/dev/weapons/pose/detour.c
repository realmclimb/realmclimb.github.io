// 避讓求解用：K 個候選各用一個 3x4 轉換把 M 個身體頂點移到劍座標，查劍的有號距離格，數有幾個點在劍裡、最深多少（detour.py）
#include <math.h>
void probe(int K,const float*A,int M,const float*V,const float*G,const int*dim,const float*lo,float cell,float*cnt,float*deep){
  float inv=1/cell; int sy=dim[2],sx=dim[1]*dim[2];
  for(int k=0;k<K;k++){ const float*a=A+12*k; int n=0; float d=0; const float*v=V;
    for(int m=0;m<M;m++,v+=3){ float x=(a[0]*v[0]+a[1]*v[1]+a[2]*v[2]+a[3]-lo[0])*inv; if(!(x>=0&&x<dim[0]))continue; float y=(a[4]*v[0]+a[5]*v[1]+a[6]*v[2]+a[7]-lo[1])*inv; if(!(y>=0&&y<dim[1]))continue; float z=(a[8]*v[0]+a[9]*v[1]+a[10]*v[2]+a[11]-lo[2])*inv; if(!(z>=0&&z<dim[2]))continue;
      float g=G[(int)x*sx+(int)y*sy+(int)z]; if(g<-.001f){n++; if(-g>d)d=-g;} }
    cnt[k]=n; deep[k]=d; } }
