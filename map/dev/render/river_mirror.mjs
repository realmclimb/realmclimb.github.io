// 在水面第一筆繪製前解析一次當幀的場景。畫面邊界、遮擋斷層和背向鏡頭
// 都漸退至原本的高度圖與天色。波紋調制反射方向，不動岸邊泡沫和高光。
const trace = `
uniform sampler2D bankScene;
uniform highp sampler2D bankZ;
uniform vec2 lens,nearFar;
uniform float mirrorTier,mirrorGamma;
vec2 projectBank(vec3 p){
 return .5+.5*lens*p.xy/max(.001,-p.z);
}
float gapBank(vec3 p){
 float z=texture2D(bankZ,projectBank(p)).x;
 return -p.z-nearFar.x*nearFar.y/mix(nearFar.y,nearFar.x,z);
}
vec3 riverMirror(vec3 water, vec3 V, vec3 N, float F, float dep){
 vec3 origin=(viewMatrix*vec4(vW,1.)).xyz;
 vec3 ray=mat3(viewMatrix)*reflect(-V,normalize(mix(vec3(0.,1.,0.),N,mirrorTier>1.5?.105:.19)));
 if(ray.z>-.05||origin.z< -125.)return water;
 vec2 uv=projectBank(ray);
 float weight=0.;
 float steps=mirrorTier>1.5?24.:12.;
 float lo=.08;
 for(int j=1;j<=24;j++){
  if(float(j)>steps)break;
  float f=float(j)/steps;
  float hi=.1+145.*f*f;
  vec3 pos=origin+ray*hi;
  vec2 at=projectBank(pos);
  if(any(greaterThan(abs(at-.5),vec2(.5))))return water;
  if(gapBank(pos)>=0.){
   for(int k=0;k<5;k++){
    float mid=(lo+hi)*.5;
    if(gapBank(origin+ray*mid)>0.)hi=mid;else lo=mid;
   }
   vec3 hit=origin+ray*hi;
   uv=projectBank(hit);
   weight=(1.-smoothstep(.65,2.5,gapBank(hit)))*smoothstep(.08,.55,hi);
   break;
  }
  lo=hi;
 }
 // 未碰到岸時，只接受天空或遠景，避免把前景人物拉成大片拖影。
 if(lo>145.)weight=smoothstep(145.,250.,-gapBank(ray));
 float edge=max(abs(uv.x-.5),abs(uv.y-.5));
 weight*=(1.-smoothstep(.43,.5,edge))*(1.-smoothstep(85.,125.,-origin.z));
 weight*=smoothstep(.0,.65,dep)*min(.84,.13+.22*mirrorTier+.32*F);
 vec3 c=texture2D(bankScene,uv).rgb;
 // 極致保留實際岸景，波紋在水平面散開高光，降低斷續的單像素反射。
 if(mirrorTier>1.5&&weight>.001){
   vec2 d=vec2(.00065+.0025*abs(N.x),.00035);
   c=c*.52+.24*(texture2D(bankScene,uv-d).rgb+texture2D(bankScene,uv+d).rgb);
   weight=min(.92,weight*1.27);
 }
 if(mirrorGamma>.5)c=sRGBToLinear(vec4(c,1.)).rgb;
 return mix(water,c*vec3(.76,.91,.98),weight);
}
`
export function mirrorShader(base) {
  return base
    .replace('void main(){', trace + 'void main(){')
    // 遠岸反射的射線會放大高頻水紋，細浪只保留一小部分，其餘仍用在高光與泡沫。
    .replace('vec2 gsum=vec2(0.);','vec2 gsum=vec2(0.),bankWaves=vec2(0.);')
    .replace('gsum+=n.yz*amp*frq*fade;', 'gsum+=n.yz*amp*frq*fade;if(o==1)bankWaves=gsum;')
    .replace('vec2 gw=gsum.x*nd+gsum.y*fd;', 'vec2 gw=gsum.x*nd+gsum.y*fd;bankWaves=bankWaves.x*nd+bankWaves.y*fd;')
    .replace(
      'float hl=smoothstep(.62',
      `if(mirrorTier>.5){
        vec3 broad=normalize(vec3(-bankWaves.x*str,1.,-bankWaves.y*str));
        col=riverMirror(col,V,mix(broad,N,.16),F,dep);
      }
      float hl=smoothstep(.62`,
    )
}

export function riverMirror(T, renderer, water, waters) {
  const gl = renderer.getContext()
  const u = water.uniforms
  Object.assign(u, {
    bankScene: { value: null },
    bankZ: { value: null },
    nearFar: { value: new T.Vector2() },
    lens: { value: new T.Vector2() },
    mirrorTier: { value: 0 },
    mirrorGamma: { value: 0 },
  })
  let active = null,
    tier = 0,
    installed = 0
  function resolve() {
    const target = active
    if (!target || renderer.getRenderTarget() !== target) return
    active = null
    // r128 的多重採樣寫入 renderbuffer，解析後的貼圖在另一個 FBO，
    // 所以水面可安全讀取。與 WebGLTextures.updateMultisampleRenderTarget 同步。
    const p = renderer.properties.get(target)
    const ms = p.__webglMultisampledFramebuffer,
      single = p.__webglFramebuffer
    if (!ms || !single || ms === single) return
    const { width: w, height: h } = target
    const state = renderer.state
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, ms)
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, single)
    try {
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST)
    } finally {
      state.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
      state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, ms)
    }
    u.mirrorTier.value = tier
  }
  return {
    begin(target, view, extra) {
      while (installed < waters.length) waters[installed++].m.onBeforeRender = resolve
      active = target
      tier = 1 + extra
      u.mirrorTier.value = 0
      u.mirrorGamma.value = target.texture.encoding === T.sRGBEncoding ? 1 : 0
      u.bankScene.value = target.texture
      u.bankZ.value = target.depthTexture
      const p = view.projectionMatrix.elements
      u.lens.value.set(p[0], p[5])
      u.nearFar.value.set(view.near, view.far)
    },
    release() {
      active = u.bankScene.value = u.bankZ.value = null
      u.mirrorTier.value = 0
      while (installed) waters[--installed].m.onBeforeRender = T.Object3D.prototype.onBeforeRender
    },
  }
}
