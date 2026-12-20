// T188 · 天頂到地平線共用同一體積。烘焙資料來自 dev/build/cumulus.py。
// XZ 為可平鋪的水平面，Y 為高度。R 密度場，G、B 沿日光積分的晴／陰透射率。
export function unpackClouds(T, image, n = 256, depth = 32) {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  if (image.width !== 8*n || image.height !== depth*n/8) throw Error('積雲切片尺寸不符')
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const data = new Uint8Array(n * n * depth * 4)
  const src = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  for (let s = 0; s < depth; s++) {
    for (let y = 0; y < n; y++) {
      const offset = ((s >> 3) * n + y) * 32*n + (s % 8) * n*4
      data.set(src.subarray(offset, offset + n*4), (s * n + y) * n*4)
    }
  }
  const texture = new T.DataTexture3D(data, n, n, depth)
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  if (n === depth) texture.wrapR = T.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

// 從雲底往上積分，薄邊保留透光。近地平線限制視距，避免低仰角射線拉成白條。
// 回傳預乘的散射光和不透明度。烘焙全景與即時畫面走相同的取樣路徑。
export const march = `
uniform highp sampler3D volume, billow;
uniform vec2 drift;
vec2 traceCloud(vec3 dir, float cover, int samples){
  if(dir.y<.055) return vec2(0.);
  float nearD=39./dir.y;
  float farD=min(71./dir.y,540.);
  if(farD<=nearD) return vec2(0.);
  float stepD=(farD-nearD)/float(samples);
  // 固定交錯取樣，消除低仰角跨越等距切片時的水平條紋。不用逐幀亂數。
  float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 p=dir*(nearD+mix(.5,offset,samples<80?.84:0.)*stepD);
  p.xz+=vec2(116.,137.)+drift;
  p.y-=39.;
  float trans=1., light=0.;
  for(int i=0;i<96;i++){
    if(i>=samples||trans<.009) break;
    vec3 v=texture(volume,vec3(p.xz/256.,p.y/32.)).rgb;
    float rho=v.r*20.-13.+cover*9.;
    if(rho>-3.){
      vec3 uv=p*.047;
      float puff=texture(billow,uv).r-.5;
      float grain=texture(billow,p.zxy*.156).r-.5;
      float turbulence=(puff*4.3+grain*1.62)*clamp(2.-nearD*.006,.2,1.);
      rho+=turbulence;
      float h=p.y/32.;
      float density=smoothstep(-.55,1.9,rho)*smoothstep(0.,.14,h)*(1.-smoothstep(.88,1.,h));
      float a=1.-exp(-density*stepD*.44);
      float direct=mix(v.g,v.b,cover);
      float micro=(puff+.5-texture(billow,uv+vec3(-.009,.019,.008)).r)*.245;
      float scattering=.13+.50*direct+.29*h+(.028*grain+micro+.036*turbulence)*(.47+.53*direct);
      light+=trans*a*scattering;
      trans*=1.-a;
    }
    p+=dir*stepD;
  }
  return vec2(light,1.-trans)*smoothstep(.072,.165,dir.y);
}`

const quadVS = `
varying vec3 ray;
uniform mat3 rotation;
uniform vec2 azimuth;
uniform vec2 lens;
void main(){
  ray=rotation*vec3(position.xy*lens,-1.);
  ray.xz=mat2(azimuth.x,azimuth.y,-azimuth.y,azimuth.x)*ray.xz;
  gl_Position=vec4(position.xy,0.,1.);
}`

const domeVS = `
varying vec3 ray;
varying vec4 clip;
void main(){
  ray=position;
  clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
  gl_Position=clip;
}`

const domeFS = `
varying vec3 ray;
varying vec4 clip;
uniform float live, cover, overcast, rain, flash, angle;
uniform sampler2D panorama, bufferMap;
uniform vec3 sunDir,hz;
uniform vec2 texel;
void main(){
  vec3 d=normalize(ray);
  if(d.y<.055)discard;
  vec2 field;
  if(live>.5){
    vec2 uv=clip.xy/clip.w*.5+.5;
    vec2 a=texel*vec2(.45,.45),b=vec2(-a.x,a.y);
    field=.25*(texture2D(bufferMap,uv+a).rg+texture2D(bufferMap,uv-a).rg+
               texture2D(bufferMap,uv+b).rg+texture2D(bufferMap,uv-b).rg);
  }else{
    vec2 uv=vec2(atan(d.z,d.x)*.159154943+.5+angle,asin(min(1.,d.y))*.63661977);
    vec4 both=texture2D(panorama,uv);
    field=mix(both.rg,both.ba,cover);
  }
  if(field.y<.004)discard;
  float illumination=clamp(field.x/field.y,0.,1.);
  float lit=smoothstep(.08,.79,illumination);
  float facing=max(0.,dot(d,sunDir));
  vec3 shade=mix(vec3(.485,.587,.716),vec3(.39,.445,.525),overcast);
  vec3 top=mix(vec3(1.035,1.02,.978),vec3(.81,.84,.865),overcast);
  vec3 color=mix(shade,top,lit);
  color+=vec3(1.,.84,.60)*pow(facing,7.)*(1.-overcast)*(.38*(1.-field.y)+.13*lit);
  color=mix(color,hz,.55*(1.-smoothstep(.07,.33,d.y)));
  color*=1.-.36*rain;
  color+=vec3(.53,.59,.76)*flash*(.46+.54*lit);
  gl_FragColor=vec4(color,field.y);
}`

export function createCloudBanks(T, scene, { renderer, sunDir, horizon, overcast, volumeFirst = false }) {
  const cover = { value: 0 }
  const u = {
    sunDir: { value: sunDir }, hz: { value: horizon }, overcast, cover,
    texel: { value: new T.Vector2() }, rain: { value: 0 }, flash: { value: 0 }, angle: { value: 0 },
    panorama: { value: null }, bufferMap: { value: null }, live: { value: 0 },
  }
  const root = new T.Group()
  root.name = '雲帶'
  root.visible = false
  const dome = new T.Mesh(new T.SphereGeometry(7000, 32, 16), new T.ShaderMaterial({
    uniforms: u, vertexShader: domeVS, fragmentShader: domeFS,
    side: T.BackSide, transparent: true, depthWrite: false, toneMapped: false,
  }))
  dome.frustumCulled = false
  dome.renderOrder = -11
  root.add(dome)
  scene.add(root)

  const load = new T.TextureLoader()
  const version = new URL(import.meta.url).search
  let panoramaRequested = false
  function requestPanorama() {
    if (panoramaRequested) return
    panoramaRequested = true
    load.load(new URL('cumulus.webp', import.meta.url).href + version, tex => {
      tex.wrapS = T.RepeatWrapping
      tex.generateMipmaps = false
      tex.minFilter = T.LinearFilter
      u.panorama.value = tex
    }, undefined, () => console.warn('積雲全景未載入'))
  }

  const size = new T.Vector2()
  const m = {
    billow: { value: null }, volume: { value: null }, lens: { value: new T.Vector2() }, rotation: { value: new T.Matrix3() },
    azimuth: { value: new T.Vector2() }, cover, drift: { value: new T.Vector2() }, steps: { value: 0 },
  }
  const stage = new T.Scene(), view = new T.Camera()
  const quad = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({
    uniforms: m, vertexShader: quadVS, depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: march + `
      varying vec3 ray;
      uniform int steps;
      uniform float cover;
      void main(){gl_FragColor=vec4(traceCloud(normalize(ray),cover,steps),0.,1.);}`,
  }))
  quad.frustumCulled = false
  stage.add(quad)
  let target = null, requested = false
  function requestVolume() {
    requested = true
    load.load(new URL('billow.png', import.meta.url).href + version, tex => {
      try { m.billow.value = unpackClouds(T, tex.image, 64, 64) }
      finally { tex.dispose() }
    }, undefined, () => console.warn('雲緣未載入，使用預烘全景'))
    load.load(new URL('cumulus.png', import.meta.url).href + version, tex => {
      try { m.volume.value = unpackClouds(T, tex.image) }
      finally { tex.dispose() }
    }, undefined, () => console.warn('體積雲未載入，使用預烘全景'))
  }
  function draw(camera, extreme, lighter) {
    renderer.getDrawingBufferSize(size)
    const scale = Math.min(extreme ? .68 : .5, (extreme ? 1440 : 960) / size.x) * (lighter ? .8 : 1)
    const w = Math.max(1, Math.round(size.x*scale)), h = Math.max(1, Math.round(size.y*scale))
    if (!target) target = new T.WebGLRenderTarget(w, h, { depthBuffer: false })
    target.setSize(w,h)
    u.texel.value.set(1/w,1/h)
    m.rotation.value.setFromMatrix4(camera.matrixWorld)
    const p = camera.projectionMatrix.elements
    m.lens.value.set(1/p[0], 1/p[5])
    m.steps.value = extreme ? 56 : 32
    const previous = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    try { renderer.render(stage, view) }
    finally { renderer.setRenderTarget(previous) }
    u.bufferMap.value = target.texture
  }

  // 新角色在建圖時先載入本檔需要的體積。首幀尚未到齊或載入失敗才補全景。
  if (volumeFirst && renderer.capabilities.isWebGL2) requestVolume()
  else requestPanorama()

  const start = performance.now()
  return {
    root, lighting: m, requestPanorama,
    update(camera, q, weather, lighter = false) {
      const plus = (q === 'ultra' || q === 'extreme') && renderer.capabilities.isWebGL2
      if (plus && !requested) requestVolume()
      const live = plus && !!m.volume.value && !!m.billow.value
      if (!live && !panoramaRequested) requestPanorama()
      root.visible = live || !!u.panorama.value
      root.position.copy(camera.position)
      u.live.value = live ? 1 : 0
      u.rain.value = weather?.rain ?? 0
      u.flash.value = weather?.flash ?? 0
      cover.value = Math.min(1, Math.max(0, ((weather?.cloud ?? .12) - .12) / .88))
      const t = (performance.now() - start) * .001
      u.angle.value = t * .00006
      // 同步預烘全景的方位。體積只額外平移一小段，久玩切檔也不會整片換天。
      const a = u.angle.value * Math.PI * 2
      m.azimuth.value.set(Math.cos(a), Math.sin(a))
      m.drift.value.set(.5 * Math.sin(t * .012), .3 * Math.sin(t * .018))
      if (live) draw(camera, q === 'extreme', lighter)
      else if (target) {
        target.dispose()
        target = u.bufferMap.value = null
        m.steps.value = 0
      }
      root.userData.steps = m.steps.value
    },
  }
}
