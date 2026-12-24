import { staticShrubs } from './shadow206.mjs'
import { skinVisibility } from './skin_visibility.mjs'
import { grassView, shrubView, quayView, ramparts } from './visibility206.mjs'
import { surfaces, surfaceKind } from './surfaces.mjs'
import { landscape } from './landscape.mjs'
// three r128。A 完整沿用原版，其他方案直接在既有材質輸出，不另建畫面緩衝。
const tone = '#include <tonemapping_fragment>'
const encode = '#include <encodings_fragment>'
const fog = '#include <fog_fragment>'
const grade = `
{
 vec3 c=gl_FragColor.rgb;
 float y=dot(c,vec3(.2126,.7152,.0722));
 vec3 split=mix(vec3(.937,1.002,1.095),vec3(1.075,1.014,.923),smoothstep(.19,.8,y));
 vec2 q=gl_FragCoord.xy*lookInvSize*2.-1.;
 c=mix(vec3(y),c,1.035);
 gl_FragColor.rgb=clamp(c*split*(1.-.098*smoothstep(.31,1.91,dot(q,q))),0.,1.);
}
`

function compile(T, m, sh, graded, inv, rain) {
  let s = sh.fragmentShader
  let horizon = ''
  const terrain = !!sh.uniforms.tGr
  if (m.isShaderMaterial) {
    // 自訂材質手動取樣，不會經過 r128 的 mapTexelToLinear。
    const u = sh.uniforms
    if (u.tW) {
      // 波紋、泡沫遮罩與水深仍是資料。水色進入線性空間後才加反射、日光和泡沫。
      s = s
        .replace(
          'vec3 V=normalize(cameraPosition-vW);',
          'col=sRGBToLinear(vec4(col,1.)).rgb; vec3 V=normalize(cameraPosition-vW);',
        )
        .replace('vec3(.80,.89,.95)', 'sRGBToLinear(vec4(.80,.89,.95,1.)).rgb')
        .replace('vec3(.96,.98,1.)', 'sRGBToLinear(vec4(.96,.98,1.,1.)).rgb')
    } else if (u.sd) {
      // 天空漸層是手繪色，太陽是額外的發光量。
      s = s
        .replace('c+=vec3(1.,.9,.7)', 'c=sRGBToLinear(vec4(c,1.)).rgb;c+=vec3(1.,.9,.7)')
        .replace('if(vP.y<0.)c=vec3(.81,.88,.92);', 'if(vP.y<0.)c=sRGBToLinear(vec4(.81,.88,.92,1.)).rgb;')
    } else if (u.fogK) {
      s = s.replace('mix(c.rgb,hz,fogK)', 'mix(sRGBToLinear(c).rgb,sRGBToLinear(vec4(hz,1.)).rgb,fogK)')
    } else if (u.atlas) {
      // T25 先還原預乘 alpha，再解碼，最後乘每棵樹的明暗倍率。
      s = s.replace(/t\.rgb\s*\/\s*t\.a\s*\*\s*tint/, 'sRGBToLinear(vec4(t.rgb/t.a,1.)).rgb*tint')
    } else return
    s = s.replace(fog, '')
    const i = s.lastIndexOf('}')
    s = s.slice(0, i) + '\n' + tone + '\n' + encode + '\n}'
  } else {
    if (!s.includes(tone)) return
    // 創角材質的 ccSRGB 已手動輸出，B～D 統一交給 renderer，不能再套第二次。
    s = s.replace(/gl_FragColor\s*=\s*LinearTosRGB\(\s*gl_FragColor\s*\);/, encode)
    if (terrain) {
      // 區域筆觸、地表權重和顏色比值是美術混色，完成後一次轉入線性照明。
      s = s.replace(
        'diffuseColor.rgb=mix(c,vColor,uZone*0.8);',
        'diffuseColor.rgb=sRGBToLinear(vec4(mix(c,vColor,uZone*0.8),1.)).rgb;',
      )
    } else if (m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshBasicMaterial) {
      // 草、頂點色與舊版十六進位常數使用顯示色。已貼圖的 instanceColor 則是明暗倍率。
      if (!m.map)
        s = s.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor=sRGBToLinear(diffuseColor);',
        )
      else s = s.replace('vec4( diffuse, opacity )', 'sRGBToLinear(vec4(diffuse,opacity))')
      // triMat 取代了內建的 map_fragment。
      s = s.replace('diffuseColor*=tx;', 'diffuseColor*=sRGBToLinear(tx);')
    }
    // 地圖外層山腳即使關霧也要接上天空。
    const edge = 'gl_FragColor.rgb=mix(gl_FragColor.rgb,hz,smoothstep(1300.,1950.,length(vXZ)));'
    if (s.includes(edge)) horizon = edge.replace(',hz,', ',sRGBToLinear(vec4(hz,1.)).rgb,') + '\n'
    s = s.replace(fog, '').replace(edge, '')
  }
  // 霧色和天空共用一條線性混合、ACES、輸出管線，調色在色調映射之後。
  let linearFog = m.fog
    ? T.ShaderChunk.fog_fragment
        .replace('fogColor,', 'sRGBToLinear(vec4(fogColor,1.)).rgb,')
        // 原本直接混顯示色。改為線性後降低中距白霧，保留遠端遮蔽。
        .replace('fogFactor );', 'fogFactor*mix(.42,1.,fogFactor) );')
    : ''
  // 遠崖的指數霧在橋頭已接近 1。只在高處保留一部分受光岩面，谷底與平地仍吃原霧。
  // 沿兩個垂直面取既有崖壁圖，橫向折脊與層理使用世界座標，轉鏡時不漂移。
  if (terrain && linearFog) {
    linearFog = `#ifdef USE_FOG
      vec3 cliffLight=gl_FragColor.rgb;
#endif
` + linearFog + `
#ifdef USE_FOG
      float relief=fogFactor*smoothstep(140.,360.,fogDepth);
      if(relief>.001 && vWp.y>0.){
        vec3 axis=abs(normalize(vWn));
        vec2 uv=vWp.xz;
        float bend=sin(dot(uv,vec2(.031,.053)))*5.+sin(dot(uv,vec2(.091,-.075)))*2.;
        float h=vWp.y+bend;
        float side=axis.x/max(.001,axis.x+axis.z);
        // 疊上不同尺度的破裂面，避免直立岩壁被拉成單調直紋或重複橫線。
        vec2 reliefUV=vec2(dot(uv,vec2(.83,.79))+.19*h,h);
        float crack=texture2D(tRk,reliefUV*.0071).g-.47;
        vec3 faceX=texture2D(tCl,vec2(vWp.z,h+crack*24.)*vec2(.009,.013)).rgb;
        vec3 faceZ=texture2D(tCl2,vec2(vWp.x,h+crack*24.)*vec2(.009,.013)).rgb;
        vec3 stone=mix(faceZ,faceX,side);
        float seam=clamp((dot(stone,vec3(.32,.55,.13))-.44)*4.+crack*3.,-.68,.62);
        float scarp=1.-smoothstep(.36,.93,axis.y);
        vec3 detail=cliffLight*vec3(1.06,1.03,.98)*(1.+seam*scarp);
        float haze=mix(.20,.49,smoothstep(280.,1050.,fogDepth));
        vec3 distant=mix(detail,gl_FragColor.rgb*vec3(.66,.74,.82),haze);
        float above=smoothstep(4.,69.,vWp.y+(bend+crack*32.)*smoothstep(5.,30.,vWp.y));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,distant,relief*above*(.39+.55*scarp));
      }
#endif
`
  }
  // 暴雨時近山的指數霧已飽和，遠山模型卻只吃固定淡色。兩邊沿同一視線
  // 混合谷底散射，山脊上方逐漸顯出原色；保留地形自身的受光起伏。
  const ring = sh.uniforms.fogK && !m.isShaderMaterial
  if (rain && (ring || linearFog)) {
    sh.uniforms.rainDepth188 = rain
    s = 'uniform float rainDepth188;\n' + s
    const slope = terrain || horizon || ring
    if (slope && !terrain) {
      sh.vertexShader = 'varying vec3 rainRay188;\n' + sh.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nrainRay188=(modelMatrix*vec4(transformed,1.)).xyz-cameraPosition;',
      )
      s = 'varying vec3 rainRay188;\n' + s
    }
    const valley = slope ? `
      vec3 ray188=normalize(${terrain ? "vWp-cameraPosition" : "rainRay188"});
      float valley188=1.-smoothstep(-.025,.305,ray188.y);
      vec3 air188=mix(vec3(.114,.139,.163),vec3(.195,.229,.254),valley188);
    ` : 'vec3 air188=vec3(.153,.184,.21);'
    if (ring) {
      linearFog = `if(rainDepth188>0. && fogK>0.){
        ${valley}
        gl_FragColor.rgb=mix(gl_FragColor.rgb,air188,rainDepth188*(.31+.54*valley188));
      }`
    } else {
      linearFog = '#ifdef USE_FOG\nvec3 lit188=gl_FragColor.rgb;\n#endif\n' + linearFog + `
#ifdef USE_FOG
      if(rainDepth188>0. && fogFactor>.01){
        ${valley}
        float mist188=smoothstep(.01,1.,fogFactor);
        vec3 wet188=mix(min(lit188,vec3(.62)),air188,.78+.16*smoothstep(210.,750.,fogDepth));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,wet188,rainDepth188*mist188);
      }
#endif`
    }
  }
  if (graded) {
    sh.uniforms.lookInvSize = inv
    s = 'uniform vec2 lookInvSize;\n' + s
  }
  sh.fragmentShader = s.replace(tone, horizon + linearFog + '\n' + tone + '\n' + (graded ? grade : ''))
}

// 色彩在輸出 sRGB 後微調，光照、霧與反射仍在線性空間混合。
function finish(sh, m, land, level, style, hero, world, sun, kind) {
  let s = sh.fragmentShader
  if (!s.includes(encode)) return
  const u = sh.uniforms
  if (u.tGr) {
    u.hero79 = hero
    if (land.ao) u.ao79 = { value: land.ao }
    s =
      'uniform vec3 hero79;' +
      (land.ao ? 'uniform sampler2D ao79;' : '') +
      s.replace(
        'diffuseColor.rgb=sRGBToLinear(vec4(mix(c,vColor',
        `
    vec3 dh=vWp-hero79;
    float contact=1.-.45*exp(-dot(dh*vec3(1.85,3.,1.85),dh*vec3(1.85,3.,1.85)));
    ${land.ao ? 'contact*=1.-.48*texture2D(ao79,(vec2(vWp.x,-vWp.z)+vec2(600.,550.))/1200.).r;' : ''}
    float fine79=texture2D(tG,vWp.xz*.17).r-.69;
    float broad79=texture2D(tG,vWp.xz*.0021).r-.69;
    c*=contact*(1.+fine79*.55+broad79*vec3(.68,.44,.26));
    diffuseColor.rgb=sRGBToLinear(vec4(mix(c,vColor`,
      )
  } else if (u.tW) {
    s = s
      .replace(
        'col=mix(col,mix(sRGBToLinear(vec4(.80,.89,.95,1.)).rgb,vec3(.52,.57,.6),uWc),F*.55);',
        `
    vec3 reflected=reflect(-V,N);
    vec3 sky79=mix(vec3(.59,.75,.88),vec3(.07,.28,.63),sqrt(clamp(reflected.y,0.,1.)));
    sky79=mix(sky79,vec3(.225,.28,.34),uWc);
    col=mix(col*vec3(.72,1.07,1.09),sky79,.1+.69*F);
    col+=vec3(1.,.91,.7)*1.7*(1.-uWc)*pow(max(dot(reflected,uSun),0.),130.);
    `,
      )
      .replace('float foam=', 'float crest=dist-.63-.28*sin(uT*2.+fm*5.);float foam=')
      .replace(
        'col=mix(col,sRGBToLinear(vec4(.96',
        'foam=max(foam,.52*smoothstep(.24,.62,fm2)*exp(-crest*crest*35.));col=mix(col,sRGBToLinear(vec4(.96',
      )
  } else if (m.userData.farProp && m.isMeshPhongMaterial) {
    s = s.replace(
      'vec4 diffuseColor =',
      `
      if(fract(dot(floor(gl_FragCoord.xy),vec2(.75488,.56984)))<smoothstep(${level === 2 ? '200.,234.' : '148.,174.'},length(vViewPosition)))discard;
      vec4 diffuseColor =`,
    )
  }
  // 山脊隨高程保留一點冷色；海平線仍和天空同色。
  if (u.tGr || s.includes('varying vec2 vXZ;')) {
    if (level === 2) {
      u.relief188 = land.relief188
      s = 'uniform float relief188;\n' + s
      if (!u.tGr) {
        // 地圖外的山腳原本依半徑混入單一顏色，改用實際海拔和受光面。
        sh.vertexShader = 'varying vec2 slope188;\n' + sh.vertexShader.replace('vXZ=(modelMatrix',
          'slope188=vec2(transformed.y,dot(normal,vec3(-.74,.18,.61)));vXZ=(modelMatrix')
        s = 'varying vec2 slope188;\n' + s
      }
    }
    const height = u.tGr ? 'vWp.y' : 'max(0.,length(vXZ)-620.)*.14'
    const ridge =
      level !== 2 ? 'vec3(.165,.255,.34)' : u.tGr ? 'ridge91(vWp,normalize(vWn),nLo,value83,relief188,fogDensity)' : `mix(vec3(.23,.36,.47),
          mix(vec3(.34,.46,.57),vec3(.095,.20,.315)+vec3(.15,.15,.135)*slope188.y,
              smoothstep(12.,115.,slope188.x)),relief188)`
    // 遠山與海面的霧色是照白天調的固定值；入夜後跟著天色一起暗，海平線才不會剩一條發白的亮帶。
    const nightHaze = 'min(1.,pow(dot(sRGBToLinear(vec4(fogColor,1.)).rgb,vec3(.2126,.7152,.0722))*3.33,1.1))'
    s = s.replace(
      'sRGBToLinear(vec4(fogColor,1.)).rgb,',
      `mix(sRGBToLinear(vec4(fogColor,1.)).rgb,${ridge}*${nightHaze},${level === 2 ? '(.86+.105*relief188)*smoothstep(4.,82.-35.*relief188,' : '.8*smoothstep(5.,65.,'}${height})),`,
    )
  }
  if (level === 2) s = surfaces(sh, s, sun, kind, land, m)
  applyColor(sh, s, style)
}

// low 只共用輸出調色，不載入地景細節、陰影與反射。
function applyColor(sh, s, style) {
  const color =
    style === 'b'
      ? 'mix(vec3(y),c,.81)*vec3(.942,1.,1.05)+vec3(.017,.018,.022)*(1.-y)'
      : style === 'c'
        ? '(mix(vec3(y),c,1.15)-.45)*1.09+.45'
        : 'mix(vec3(y),c,.97)*mix(vec3(.95,1.,1.10),vec3(1.042,1.012,.958),smoothstep(.16,.81,y))'
  sh.fragmentShader = s.replace(
    encode,
    encode +
      `
    {vec3 c=gl_FragColor.rgb;float y=dot(c,vec3(.2126,.7152,.0722));
     gl_FragColor.rgb=clamp(${color},0.,1.);}
  `,
  )
}

export function createLook(
  T,
  renderer,
  scene,
  sun = scene.children.find((o) => o.isDirectionalLight && o.castShadow),
  world = null,
) {
  const hemi = scene.children.find((o) => o.isHemisphereLight)
  if (!sun || !hemi || T.REVISION !== '128') throw Error('需要 r128、太陽與半球光')
  const orig = {
    sky: hemi.color.clone(),
    ground: hemi.groundColor.clone(),
    power: hemi.intensity,
    direct: sun.intensity,
    daylight: sun.color.clone(),
    encoding: renderer.outputEncoding,
    tone: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
  }
  const mats = new Map(),
    maps = new Map(),
    inv = { value: new T.Vector2() }
  const draw = renderer.renderBufferDirect,
    before = scene.onBeforeRender
  let mode = 'A',
    land = null,
    level = 0
  // 12-16 製作人選定光色 C（鮮明高對比）為預設；?look=a／b 仍可切換
  const style = new URLSearchParams(location.search).get('look') || 'c'
  const hero = { value: new T.Vector3() },
    filters = new Map()
  const maxA = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  function filter(t) {
    if (
      (!t?.generateMipmaps && !t?.isCompressedTexture) ||
      t.isDataTexture ||
      t.isCanvasTexture ||
      !t.image ||
      filters.has(t) ||
      t.anisotropy >= maxA
    )
      return
    filters.set(t, t.anisotropy)
    t.addEventListener('dispose', restore)
    t.anisotropy = maxA
    t.needsUpdate = true
  }
  function restore() {
    this.anisotropy = filters.get(this)
    this.removeEventListener('dispose', restore)
    this.needsUpdate = true
    filters.delete(this)
  }
  let tier, lightingPending = false
  function quality(q) {
    tier = q
    if ((tier === 'extreme'||tier==='ultra') && mode === 'C')shrubs.enable(tier==='ultra')
    else shrubs.disable()
    const hq = q === 'high' || q === 'ultra' || q === 'extreme'
    const next = mode !== 'C' || !world ? 0 : hq ? 2 : q === 'mid' ? 1 : 0
    // 切檔可能發生在兩幀之間。等晝夜、天氣先撤回上一幀，再套用新基準。
    // 高以上共用材質程式，換檔仍須更新霧距。
    lightingPending = mode === 'C' && !!world
    if (next && !land) {
      land = landscape(T, world)
      land.relief188 = { value: 0 }
    }
    if (land) land.relief188.value = q === 'extreme' ? 1 : q === 'ultra' ? .88 : 0
    if (next === level) return
    level = next
    if (!level) {
      world.cvBand.value.set(1e5, 1e5 + 1)
      land.update(0)
    }
    if (level !== 2) for (const t of filters.keys()) restore.call(t)
    for (const [m, rec] of mats) {
      // r128 命中舊程式時會沿用上一檔的 uniform 表。先換回該檔編譯時的參數。
      const uniforms = rec.levels[level]
      if (uniforms) renderer.properties.get(m).uniforms = uniforms
      if (level === 2) {
        filter(m.map)
        filter(m.normalMap)
      }
      m.needsUpdate = true
    }
  }
  // 日光固定，沿光源的右、上軸對齊陰影貼圖像素，走動時細枝和牆角不會跟著滑動。
  const cameraUp = new T.Vector3(0, 1, 0),
    right = new T.Vector3(),
    up = new T.Vector3(),
    light = new T.Vector3()
  const rain = { get value() { return globalThis.RC_WEATHER?.rain || 0 } }
  function update() {
    if (lightingPending) {
      lightingPending = false
      sun.color.copy(orig.daylight)
      world.fog.density = tier === 'extreme' ? .0028 : tier === 'ultra' ? .00325 :
        !level ? .005 : style === 'b' ? .00465 : level === 1 ? .00325 : .00376
      const soft = style === 'b',
        rich = style === 'c'
      hemi.color.setHex(!level ? 0xcaddff : soft ? 0xd8eaff : 0xbfdcff)
      hemi.groundColor.setHex(level ? 0x997961 : 0x777688)
      hemi.intensity = !level ? 0.76 : soft ? 0.83 : 0.68
      // 12-22 超高、極限日光更強、天光更收，陰影裡改由環境光反彈補亮，明暗層次才拉得開。
      const drama = tier === 'extreme' ? 1.17 : tier === 'ultra' ? 1.08 : 1
      sun.intensity = (!level ? 0.78 : soft ? 0.73 : rich ? 1.08 : 1.02) * drama
      renderer.toneMappingExposure = !level ? 0.89 : soft ? 0.9 : 0.93
    }
    if (!level) return
    land.toSun.value.subVectors(sun.position, sun.target.position).normalize()
    if (level === 2) {
      // 八分鐘內從柔暖過渡到晴朗再回來，方向維持原值，保留陰影穩定性。
      const warm = 0.5 + 0.5 * Math.cos(land.seconds.value * (Math.PI / 240))
      land.warmth.value = warm
      sun.color.copy(orig.daylight)
      sun.color.g *= 1 - 0.085 * warm
      sun.color.b *= 1 - 0.18 * warm
      hemi.intensity = (style === 'b' ? 0.83 : 0.68) * (1 - 0.08 * warm) * (tier === 'extreme' ? .90 : tier === 'ultra' ? .95 : 1)
      const center = sun.target.position,
        shadow = sun.shadow
      const step = (shadow.camera.right - shadow.camera.left) / shadow.mapSize.x
      light.subVectors(sun.position, center).normalize()
      right.crossVectors(cameraUp, light).normalize()
      up.crossVectors(light, right)
      const x = center.dot(right),
        y = center.dot(up)
      right.multiplyScalar(Math.round(x / step) * step - x).addScaledVector(up, Math.round(y / step) * step - y)
      center.add(right)
      sun.position.add(right)
    }
    land.update(level, tier)
    const p = world.player,
      b = land.band
    hero.value.set(p.X - 600, p.y, 550 - p.Y)
    if (b.ready) world.cvBand.value.set(b.value.x, b.value.y)
  }
  function tag(t) {
    if (!t?.isTexture || t.encoding === T.sRGBEncoding) return
    if (!maps.has(t)) {
      maps.set(t, t.encoding)
      t.addEventListener('dispose', forgetTexture)
    }
    t.encoding = T.sRGBEncoding
  }
  function forgetTexture() {
    this.encoding = maps.get(this)
    maps.delete(this)
    this.removeEventListener('dispose', forgetTexture)
  }
  function forgetMaterial() {
    this.removeEventListener('dispose', forgetMaterial)
    mats.delete(this)
    this.needsUpdate = true
  }
  function prepare(m) {
    const u = m.uniforms
    if (m.isShaderMaterial && !u.sd && !u.fogK && !u.tW && !u.atlas) return
    if (level === 2) {
      filter(m.map)
      filter(m.normalMap)
    }
    tag(m.map)
    tag(m.emissiveMap)
    if (u) {
      tag(u.atlas?.value)
      tag(u.tW?.value)
      if (u.fogK) tag(u.map?.value)
    }
    const rec = { levels: [], hook: m.onBeforeCompile, key: m.customProgramCacheKey, map: m.map, emit: m.emissiveMap }
    const id = rec.key.call(m)
    const kind = surfaceKind(m)
    rec.lookKey = () =>
      id + (level === 2 ? kind : '') + '|look' + mode + level + (m.userData.farProp ? 'far' : '')
    rec.apply = function (sh, r) {
      // 地圖會在編譯時重建草的風場時鐘和地形分區開關，切方案時沿用當格狀態。
      const previous = this.userData.sh?.uniforms
      rec.hook.call(this, sh, r)
      if (previous && this.userData.sh === sh) {
        if (previous.uT && sh.uniforms.uT) sh.uniforms.uT = previous.uT
        if (previous.uZone && sh.uniforms.uZone) sh.uniforms.uZone = previous.uZone
      }
      if (sh.uniforms.tGr)
        for (const name of ['tGr', 'tDi', 'tRk', 'tCl', 'tCl2', 'tSa', 'tMu', 'tLi', 'tCo']) {
          const t = sh.uniforms[name]?.value
          tag(t)
          if (level === 2) filter(t)
        }
      rec.levels[level] = sh.uniforms
      compile(T, this, sh, mode === 'D', inv, rain)
      if (level) finish(sh, this, land, level, style, hero, world, sun, kind)
      else if (mode === 'C') applyColor(sh, sh.fragmentShader, style)
      // r128 Phong 同時傳 fogDepth = -mvPosition.z 和 vViewPosition = -mvPosition.xyz。
      // 沿用同一個插值，連雨霧也讀同一個 z，無須另外傳一個浮點數。
      if (this.rcFull !== undefined && this.isMeshPhongMaterial)
        sh.fragmentShader = sh.fragmentShader.replace(/\bfogDepth\b/g, 'vViewPosition.z')
    }
    mats.set(m, rec)
    m.addEventListener('dispose', forgetMaterial)
    m.needsUpdate = true
    return rec
  }
  // r128 compile 會遍歷隱藏物件。只取常用材質的代表與目前光源，
  // 暫借參考，不改 parent。使用和實繪相同的 hook 與程式快取鍵。
  // only：只編這幾個網格（還沒放進場景的，例如背包裡的另一把武器）
  function warm(camera, only) {
    if (mode === 'A' && !only) return
    const stage = new T.Scene(), hooks = new Map(), kinds = new Set()
    stage.fog = scene.fog
    stage.environment = scene.environment
    try {
      scene.traverseVisible(o => {
        if (o.isLight) { stage.children.push(o); return }
        const m = o.material
        if (only || !o.isMesh || o.children.length || !m?.toneMapped || m.isShaderMaterial || m.isRawShaderMaterial || hooks.has(m)) return
        const kind = m.type + (o.isInstancedMesh ? 'i' : o.isSkinnedMesh ? 's' : '') +
          (m.map ? 'm' : '') + (m.normalMap ? 'n' : '') + (m.vertexColors ? 'c' : '')
        if (kinds.has(kind)) return
        kinds.add(kind)
        const rec = mats.get(m) || prepare(m)
        hooks.set(m, rec)
        m.onBeforeCompile = rec.apply
        m.customProgramCacheKey = rec.lookKey
        stage.children.push(o)
      })
      for (const o of only || []) {
        const m = o.material
        if (mode !== 'A' && m.toneMapped && !m.isShaderMaterial && !m.isRawShaderMaterial && !hooks.has(m)) {
          const rec = mats.get(m) || prepare(m)
          if (rec) {
            hooks.set(m, rec)
            m.onBeforeCompile = rec.apply
            m.customProgramCacheKey = rec.lookKey
          }
        }
        stage.children.push(o)
      }
      renderer.compile(stage, camera)
    } finally {
      for (const [m, rec] of hooks) {
        m.onBeforeCompile = rec.hook
        m.customProgramCacheKey = rec.key
      }
      stage.children.length = 0
    }
  }
  // 天空在 8 km 外、只讀深度。超高和極致先讓不透明近景寫深度，
  // 再補天空，讓被城牆與地形蓋住的像素可提早跳過。透明雲、山與水仍在後。
  const skyMesh = scene.children.find(o => o.renderOrder === -10 && o.material?.uniforms?.sd)
  const grass=grassView(T), near=shrubView(T), heath=shrubView(T)
  const actors=skinVisibility(T,ramparts(T))
  const quay=quayView(T)
  let extra=false,coast=false
  const shrubs=staticShrubs(T,renderer,scene,sun,world)
  function sizeHook(r,s,c) {
    extra=level===2&&c===world.camera&&(tier==='ultra'||tier==='extreme')&&
      !scene.userData.before206b&&!scene.userData.test188k
    coast=extra&&tier==='ultra'&&!scene.userData.before206c
    if(coast)quay.update(c,scene)
    else quay.reset()
    if(extra)actors.begin(c,globalThis.__v6)
    if(extra&&!scene.userData.noView206)heath.update(world.cvM?.ht?.h,c,3)
    else heath.reset()
    if(world&&c===world.camera&&(tier==='extreme'||extra)&&!scene.userData.before206&&!scene.userData.noView206)
      near.update(world.cvM?.sb?.h,c)
    else near.reset()
    if(world&&c===world.camera)grass.update(c,level===2&&!scene.userData.before206&&!scene.userData.noGrass206)
    if (skyMesh) {
      const test=scene.userData.test188k
      skyMesh.renderOrder = (tier==='extreme'||extra) && (!test || test==='after') ? 10 : -10
    }
    r.getDrawingBufferSize(inv.value)
    inv.value.set(1 / inv.value.x, 1 / inv.value.y)
  }
  function start() {
    // 12-18：地圖提供掛鉤清單時加進清單，不覆蓋別人的（披肩修正也掛在這裡）；沒有清單才沿用舊寫法
    if (Array.isArray(scene.userData.pre)) {
      if (!scene.userData.pre.includes(sizeHook)) scene.userData.pre.push(sizeHook)
    } else
      scene.onBeforeRender = function (r, s, c, target) {
        before.call(this, r, s, c, target)
        sizeHook(r,s,c)
      }
    // 僅初次送畫時處理，涵蓋非同步載入、可見性切換、合批與角色換裝。
    renderer.renderBufferDirect = function (c, s, g, m, o, group) {
      if(coast&&s===scene&&o.isInstancedMesh&&o.userData.loc)quay.track(o)
      if(extra&&o.isSkinnedMesh&&((s===scene&&c===world.camera)||(!s&&c===sun.shadow.camera))&&
         actors.hidden(o,c,!s))return
      if(!s&&shrubs.handle(c,g,m,o,draw))return
      if(level===2&&s===scene&&o.isInstancedMesh&&m.userData?.sh?.uniforms?.grassBand)grass.track(o)
      if (s !== scene || m.isMeshDepthMaterial || m.isMeshDistanceMaterial || !m.toneMapped)
        return draw.call(this, c, s, g, m, o, group)
      // 改畫質或還原 WebGL 時，three 可能已經換了一張陰影圖。
      if (level === 2 && m.uniforms?.tW) {
        land.bankDepth.value = sun.shadow.map?.texture
        const pixel = renderer.properties.get(m).uniforms?.bankPixel
        if (pixel) pixel.value = 1 / sun.shadow.mapSize.x
      }
      // 僅主鏡頭的精模。整批無交接才拿掉 discard，讓 GPU 能提早做深度測試。
      if ((tier === 'extreme'||extra) && m.rcSolidFor && g.attributes.position.count > (extra?50000:140000)) {
        const test = scene.userData.test188k
        if (test !== 'before' && test !== 'box' && !(test === 'solid' && g.attributes.detailCut))
          m = m.rcSolidFor(g, o)
      }
      let rec = mats.get(m)
      if (
        !rec ||
        m.onBeforeCompile !== rec.hook ||
        m.customProgramCacheKey !== rec.key ||
        m.map !== rec.map ||
        m.emissiveMap !== rec.emit
      )
        rec = prepare(m)
      if (!rec) return draw.call(this, c, s, g, m, o, group)
      // 釋放 GPU 副本會撤銷色域和過濾，材質與貼圖身分卻沒變。原著色器仍預期 sRGB。
      if (m.map && m.map.encoding !== T.sRGBEncoding) tag(m.map)
      // 法線和底色可以在不同格完成解碼。
      if (level === 2) {
        if (m.map && m.map.anisotropy < maxA) filter(m.map)
        if (m.normalMap && m.normalMap.anisotropy < maxA) filter(m.normalMap)
      }
      // r128 重用著色程式時可能保留上一方案的 uniform 表（尤其 D → A → D）。
      if (mode === 'D' && rec.version !== m.version) {
        const u = renderer.properties.get(m).uniforms
        if (u) u.lookInvSize = inv
        rec.version = m.version
      }
      // 只在這一次 draw 內包裝，避免換裝或 T25 切畫質時把舊掛鉤帶回來。
      m.onBeforeCompile = rec.apply
      m.customProgramCacheKey = rec.lookKey
      const n=o.count
      if(o.isInstancedMesh)o.count=coast&&o.userData.loc?quay.limit(o):o===world?.cvM?.ht?.h?heath.limit(o):near.limit(o)
      try {
        return draw.call(this, c, s, g, m, o, group)
      } finally {
        if(o.isInstancedMesh)o.count=n
        m.onBeforeCompile = rec.hook
        m.customProgramCacheKey = rec.key
      }
    }
  }
  function set(next) {
    if (!['A', 'B', 'C', 'D'].includes(next)) throw RangeError('畫面方案須為 A、B、C 或 D')
    if (next === mode) return
    const old = mode
    mode = next
    if (mode === 'A') {
      if (skyMesh) skyMesh.renderOrder = -10
      renderer.renderBufferDirect = draw
      extra=coast=false
      quay.reset()
      heath.reset()
      grass.reset()
      near.reset()
      shrubs.disable()
      if (Array.isArray(scene.userData.pre)) {
        const i = scene.userData.pre.indexOf(sizeHook)
        if (i >= 0) scene.userData.pre.splice(i, 1)
      } else scene.onBeforeRender = before
      for (const m of mats.keys()) forgetMaterial.call(m)
      for (const t of maps.keys()) forgetTexture.call(t)
      renderer.outputEncoding = orig.encoding
      renderer.toneMapping = orig.tone
      renderer.toneMappingExposure = orig.exposure
      hemi.color.copy(orig.sky)
      hemi.groundColor.copy(orig.ground)
      hemi.intensity = orig.power
      sun.color.copy(orig.daylight)
      sun.intensity = orig.direct
      return
    }
    if (old === 'A') start()
    const soft = mode !== 'B'
    renderer.outputEncoding = T.sRGBEncoding
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.89
    hemi.intensity = soft ? 0.76 : 0.65
    hemi.color.setHex(soft ? 0xcaddff : 0xdfeeff)
    hemi.groundColor.setHex(soft ? 0x777688 : 0x5a4a34)
    sun.intensity = soft ? 0.78 : 0.9
    if (old !== 'A') for (const m of mats.keys()) m.needsUpdate = true
  }
  return {
    set,
    warm,
    warmTexture(t) {
      // 和 prepare 共用過濾設定，避免首次實繪再上傳一次同一張貼圖。
      if (level === 2) filter(t)
    },
    quality,
    update,
    get mode() {
      return mode
    },
    dispose() {
      set('A')
    },
  }
}
