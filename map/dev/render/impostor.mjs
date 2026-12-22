// r128。矩陣須為 updTrees 的世界矩陣，原點是樹根，只含繞 Y 旋轉和正縮放。
// 兩端各留 4 m，涵蓋 updTrees 在同方向下跳過更新的最大位移。
// r128 不替 Lambert 上傳 cameraPosition。兩層都從 viewMatrix 還原鏡頭座標。
const fade = `
uniform vec2 treeBand;
float treeFade(mat4 m, float dead) {
  float h = mix((length(m[0].xyz)+length(m[2].xyz))*.5, length(m[1].xyz)*1.15,dead);
  vec3 delta=(-viewMatrix[3].xyz)*mat3(viewMatrix)-m[3].xyz;
  delta.y-=mix(.04*h,.3,dead);
  delta.y-=clamp(delta.y,0.,h);
  return smoothstep(treeBand.x,treeBand.y,length(delta));
}
`
const mask = `
float grain(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
`
const vertexShader = `
#include <fog_pars_vertex>
${fade}
#if defined(FOG_EXP2) && defined(CLIFF_HAZE)
uniform float fogDensity;
#endif
attribute float kind;
varying vec3 tint;
varying vec2 cell, pixel;
varying vec3 blend;
void main(){
  float dead=step(1.5,kind);
  vec3 center=(instanceMatrix*vec4(0.,mix(.5,.46,dead),0.,1.)).xyz;
  // 用矩陣逆變換的視線，在模型座標建平面，保留原樹的寬窄與朝向。
  vec3 eye=cameraPosition-center;
  vec3 x=instanceMatrix[0].xyz,y=instanceMatrix[1].xyz,z=instanceMatrix[2].xyz;
  vec3 n=normalize(vec3(dot(eye,x)/dot(x,x),dot(eye,y)/dot(y,y),dot(eye,z)/dot(z,z)));
  float az=dot(n.xz,n.xz)<1e-8?0.:atan(n.x,n.z);
  vec3 right=vec3(cos(az),0.,-sin(az)),up=cross(n,right);
  vec3 p=center+mat3(instanceMatrix)*(right*position.x+up*position.y)*mix(1.48,1.66,dead);
  vec4 mvPosition=viewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
  vec2 angle=vec2(mod(az*1.909859317,12.),clamp(1.+asin(clamp(n.y,-1.,1.))*1.909859317,0.,2.99999));
  cell=floor(angle)+vec2(0.,kind*4.);
  pixel=uv;
  // 只淡化投影落在惠斯崖前的霧白樹冠。沿相機到樹心的射線外推至
  // 崖面中線（地圖 Y 約 905、高約 74），以緩坡吸收 cliffY 的起伏。
  // 同一棵樹共用一個權重；只轉鏡頭不改變淡化量。
  float canopy=1.;
  #if defined(FOG_EXP2) && defined(CLIFF_HAZE)
    float gap=center.z+355.;
    if(eye.z>0. && gap>0.){
      vec2 hit=center.xy-eye.xy*(gap/max(eye.z,1.));
      float cliff=smoothstep(-515.,-470.,hit.x)*(1.-smoothstep(235.,275.,hit.x))
                 *smoothstep(-12.,4.,hit.y)*(1.-smoothstep(68.,83.,hit.y));
      float dist=length(eye);
      float haze=smoothstep(.96,1.22,fogDensity*dist);
      float endFade=max(375.,treeBand.y+110.);
      canopy-=cliff*haze*smoothstep(0.,50.,gap)*smoothstep(endFade-100.,endFade,dist);
    }
  #endif
  blend=vec3(smoothstep(vec2(.18),vec2(.82),fract(angle)),treeFade(instanceMatrix,dead)*canopy);
  tint=instanceColor;
}
`
const fragmentShader = `
#include <fog_pars_fragment>
${mask}
uniform sampler2D atlas;
varying vec3 tint;
varying vec2 cell,pixel;
varying vec3 blend;
vec4 tile(float dx,float dy){
  vec2 id=vec2(mod(cell.x+dx,12.),cell.y+dy);
  vec2 st=(id+vec2(pixel.x,1.-pixel.y))*(84./1024.);
  return texture2D(atlas,vec2(st.x,1.-st.y),-.5);
}
void main(){
  vec4 a=mix(tile(0.,0.),tile(1.,0.),blend.x);
  vec4 b=mix(tile(0.,1.),tile(1.,1.),blend.x);
  vec4 t=mix(a,b,blend.y);
  if(t.a<.32||grain()>=blend.z)discard;
  gl_FragColor=vec4(t.rgb/t.a*tint,1.);
  #include <fog_fragment>
}
`

// 只修改傳入的遠景材質，沿用 s1Fade。以相同的像素門檻交替顯示兩層，不需透明排序。
function transition(material, dead, band) {
  const hook = material.onBeforeCompile,
    key = material.customProgramCacheKey
  const cache = key.call(material)
  material.customProgramCacheKey = () => cache + '-trees-' + dead
  material.onBeforeCompile = function (sh, r) {
    hook.call(this, sh, r)
    sh.uniforms.treeBand = band
    sh.vertexShader =
      'varying float vTree;\n' +
      fade +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvTree=treeFade(instanceMatrix,' + (dead ? '1.' : '0.') + ');',
      )
    sh.fragmentShader =
      'varying float vTree;\n' +
      mask +
      sh.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif(grain()<vTree)discard;',
      )
  }
  material.needsUpdate = true
  return () => {
    material.onBeforeCompile = hook
    material.customProgramCacheKey = key
    material.needsUpdate = true
  }
}

export async function createTreeCards(T, scene, capacity, url = new URL('./trees.png', import.meta.url).href) {
  const texture = await new T.TextureLoader().loadAsync(url)
  if (texture.image.width !== 1024 || texture.image.height !== 1024) {
    texture.dispose()
    throw Error('樹圖集尺寸錯誤')
  }
  texture.premultiplyAlpha = true
  const geo = new T.PlaneGeometry(1, 1)
  const kind = new T.InstancedBufferAttribute(new Float32Array(capacity), 1)
  geo.setAttribute('kind', kind)
  const uniforms = T.UniformsUtils.clone(T.UniformsLib.fog)
  const band = { value: new T.Vector2(144, 156) }
  uniforms.treeBand = band
  uniforms.atlas = { value: texture }
  const material = new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, fog: true })
  const mesh = new T.InstancedMesh(geo, material, capacity)
  mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.name = '遠景樹看板'
  scene.add(mesh)
  const types = Object.create(null),
    restore = new Map(),
    white = new T.Color(0xffffff)
  return {
    mesh,
    range(high,q) {
      // 一般檔的樹只到 380 m。僅 520 / 650 m 遠景需要避免崖前霧白樹冠。
      const extended = q === 'ultra' || q === 'extreme'
      if (extended !== !!material.defines.CLIFF_HAZE) {
        if (extended) material.defines.CLIFF_HAZE = 1
        else delete material.defines.CLIFF_HAZE
        material.needsUpdate = true
      }
      if(q==='extreme')return band.value.set(300,335)
      if(q==='ultra')return band.value.set(230,255)
      band.value.set(high ? 192 : 144, high ? 212 : 156)
    },
    bind(type, key, source) {
      const id = key === 'TA' ? 0 : key === 'FR' ? 1 : key === 'dead' ? 2 : -1
      if (!source || id < 0) return false
      if (!restore.has(source.material)) restore.set(source.material, transition(source.material, id === 2, band))
      types[type] = id
      return true
    },
    begin() {
      mesh.count = 0
    },
    add(type, matrix, d, color = white) {
      const id = types[type]
      if (d < band.value.x - 4 || id === undefined) return false
      const i = mesh.count++
      if (i >= capacity) throw RangeError('樹看板容量小於樹數')
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
      kind.setX(i, id)
      return d >= band.value.y + 4
    },
    end() {
      mesh.visible = mesh.count > 0
      if (mesh.visible) kind.needsUpdate = mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
    },
    dispose() {
      for (const undo of restore.values()) undo()
      scene.remove(mesh)
      mesh.dispose()
      material.dispose()
      geo.dispose()
      texture.dispose()
    },
  }
}
