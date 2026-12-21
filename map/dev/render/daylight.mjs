// 超高起用當幀日光陰影積分。低解析緩衝的 RGBA 依序為空氣散射、
// 柔影可見度、雲隙日照、壓縮眼深。雲圖 G/B 是晴／陰向太陽的透光率。
const field = `
#include <packing>
uniform highp sampler2D depth, sunZ;
uniform highp sampler3D clouds;
uniform mat4 lightFromEye;
uniform mat3 world;
uniform vec2 lens, clipRange, drift, azimuth;
uniform float solar, texel, cover, ready;
uniform vec3 origin, sunlight;
uniform vec2 front;
uniform float rain188;
// 同一座標採兩個尺度，連續內插。不重用上幀，轉鏡沒有歷史殘影。
float mistSeed(vec2 p){
 vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
 a+=dot(a,a.yzx+33.33);
 return fract((a.x+a.y)*a.z);
}
float curtain(vec2 p){
 vec2 ij=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(mistSeed(ij),mistSeed(ij+vec2(1.,0.)),f.x),
            mix(mistSeed(ij+vec2(0.,1.)),mistSeed(ij+1.),f.x),f.y);
}
varying vec2 coord;
float visibleAt(vec3 p){
 return step(p.z,unpackRGBAToDepth(texture2D(sunZ,p.xy)));
}
float cloudAt(vec3 p){
 if(ready<.5)return 1.;
 // 水平方向鎖定世界座標，鏡頭轉動時光斑不會跟著轉。
 vec2 xz=(p.xz-p.y*sunlight.xz/sunlight.y)*.12+39.*sunlight.xz/sunlight.y;
 xz=mat2(azimuth.x,azimuth.y,-azimuth.y,azimuth.x)*xz;
 vec2 light=texture(clouds,vec3((xz+vec2(116.,137.)+drift)/256.,.015625)).gb;
 return mix(light.x,light.y,cover);
}
void main(){
 float z=clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,texture2D(depth,coord).x);
 vec3 eye=vec3((coord*2.-1.)*lens,-1.);
 vec3 dir=world*eye;
 vec3 base=lightFromEye[3].xyz;
 vec3 stepEye=mat3(lightFromEye)*eye;
 float dist=min(40.,z);
 // 只在有近景深度時積分局部陰影。遠山和天空用連續的雲層透光，
 // 避免把 40 公尺內的 16 層塔影投在整片天空，亦省去背景查陰影圖。
 float local=1.-smoothstep(30.,90.,z);
 float path=0.;
 if(local>0.){
  for(int i=0;i<16;i++){
   float t=(float(i)+.5)/16.;
   vec3 p=base+stepEye*(t*dist);
   float border=max(abs(p.x-.5),abs(p.y-.5));
   path+=mix(visibleAt(p),1.,smoothstep(.46,.5,border));
  }
 }
 float forward=max(dot(normalize(dir),sunlight),0.);
 float trans=cloudAt(origin+dir*(.55*dist));
 float rays=mix(.24,path/16.,local)*(1.-exp(-.075*dist))*(.105+.895*pow(forward,4.))*(.30+.70*trans);
 vec3 pos=base+stepEye*z;
 float light=1.;
 if(z<60.&&max(abs(pos.x-.5),abs(pos.y-.5))<.49){
  pos.z-=.00031;
  vec3 offset=vec3(1.85*texel,1.85*texel,0.);
  light=.25*(visibleAt(pos+offset.xzz)+visibleAt(pos-offset.xzz)+visibleAt(pos+offset.zyz)+visibleAt(pos-offset.zyz));
 }
 float sunThrough=cloudAt(origin+dir*min(110.,z));
 float veil=0.;
 if(rain188>.001){
   vec3 p=origin+dir*min(38.,z);
   vec2 xz=p.xz-front;
   float folds=curtain(xz*.133)+.42*curtain(xz*.54+front*.13);
   veil=rain188*smoothstep(8.,60.,z)*(.18+.33*folds);
 }
 gl_FragColor=vec4(rays*solar,light,sunThrough,z/(z+12.));
 // 雨時雲影交給陰天照明，B 改存雨幕。
 if(rain188>.001)gl_FragColor.b=veil;
}`

// 極致的廣域光暈。亮部先濾出再擴散，避免單一高亮像素閃動。
const glow = `
uniform sampler2D image;
uniform vec2 stepUV;
uniform float extract;
varying vec2 coord;
vec3 readGlow(vec2 offset){
 vec3 c=texture2D(image,coord+stepUV*offset).rgb;
 if(extract>.5){
  float y=dot(c,vec3(.30,.59,.11));
  c*=smoothstep(.68,1.,y+.20*(max(max(c.r,c.g),c.b)-y));
 }
 return c;
}
void main(){
 vec3 c=readGlow(vec2(0.))*4.;
 c+=readGlow(vec2(-1.,-1.))+readGlow(vec2(-1.,1.))+readGlow(vec2(1.,-1.))+readGlow(vec2(1.,1.));
 gl_FragColor=vec4(c*.125,1.);
}`

export function daylight(T, renderer, u, vertexShader) {
  const stage = new T.Scene(), camera = new T.Camera()
  const f = {
    rain188:u.rain188,front:{value:new T.Vector2()},
    depth:u.depth, clipRange:u.clipRange, solar:u.solar,
    sunZ:{ value:null }, clouds:{ value:null }, ready:{ value:0 }, cover:{ value:0 },
    drift:{ value:new T.Vector2() }, azimuth:{ value:new T.Vector2(1,0) },
    lightFromEye:{ value:new T.Matrix4() }, world:{ value:new T.Matrix3() },
    origin:{ value:new T.Vector3() }, sunlight:{ value:new T.Vector3() },
    lens:{ value:new T.Vector2() }, texel:{ value:0 },
  }
  const b = { image:{ value:null }, stepUV:{ value:new T.Vector2() }, extract:{ value:0 } }
  const mat = (uniforms,fragmentShader)=>new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false,toneMapped:false,
  })
  const mist=mat(f,field), blur=mat(b,glow)
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),mist)
  quad.frustumCulled=false
  stage.add(quad)
  const buffers=[]
  function pass(i,w,h,material){
    if(!buffers[i])buffers[i]=new T.WebGLRenderTarget(w,h,{depthBuffer:false})
    const dst=buffers[i]
    dst.setSize(w,h)
    quad.material=material
    renderer.setRenderTarget(dst)
    renderer.render(stage,camera)
    return dst.texture
  }
  function trim(n){
    while(buffers.length>n)buffers.pop().dispose()
    b.image.value=u.glowNear.value=u.glowFar.value=null
  }
  let lastTime=0
  function draw(view,sun,cloud,wx,width,height,extra){
    const w=Math.ceil(width/4), h=Math.ceil(height/4)
    const p=view.projectionMatrix.elements
    f.lens.value.set(1/p[0],1/p[5])
    f.lightFromEye.value.multiplyMatrices(sun.shadow.matrix,view.matrixWorld)
    f.world.value.setFromMatrix4(view.matrixWorld)
    f.sunlight.value.subVectors(sun.position,sun.target.position).normalize()
    f.origin.value.setFromMatrixPosition(view.matrixWorld)
    f.sunZ.value=sun.shadow.map?.texture
    f.texel.value=1/sun.shadow.mapSize.x
    f.clouds.value=cloud?.volume.value??null
    f.ready.value=f.clouds.value?1:0
    if(cloud){
      f.drift.value.copy(cloud.drift.value)
      f.azimuth.value.copy(cloud.azimuth.value)
      f.cover.value=cloud.cover.value
    }
    u.rain188.value=wx?.rain??0
    u.rainTint.value.set(.46,.56,.67).multiplyScalar(Math.min(1,(sun.intensity+.48)*1.22)+.75*(wx?.flash??0))
    if(wx?.wind){
      const dt=Math.min(.1,Math.max(0,wx.time-lastTime))
      lastTime=wx.time
      const v=dt*wx.wind.strength*(3.8+wx.wind.gust)
      f.front.value.x+=wx.wind.x*v
      f.front.value.y-=wx.wind.y*v
    }
    u.solar.value=f.sunZ.value?(1-(wx?.rain??0))*(1-f.cover.value):0
    try {
      u.lightField.value=pass(0,w,h,mist)
      if(!extra){trim(1);return}
      b.image.value=u.image.value
      const px=globalThis.__filmPx||1   // 12-20 宣傳片超取樣時光暈半徑照倍數放大
      b.stepUV.value.set(1.35*px/width,1.35*px/height)
      b.extract.value=1
      u.glowNear.value=pass(1,w,h,blur)
      b.image.value=u.glowNear.value
      b.stepUV.value.set(1.65*px/w,1.65*px/h)
      b.extract.value=0
      u.glowFar.value=pass(2,Math.ceil(w/3),Math.ceil(h/3),blur)
    } finally { renderer.setRenderTarget(null) }
  }
  function release(){
    trim(0)
    f.clouds.value=f.sunZ.value=u.lightField.value=null
  }
  return {draw,release}
}
