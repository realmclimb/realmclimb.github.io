// 固定鏡頭逐格錄影用。Playwright 讀入本檔後執行一次，換鏡位、時段或角色時重建背景。
//   p.evaluate(Path('dev/test/hero/skill_background.js').read_text())
//   p.evaluate('window.paintSkill = skillBackground(__dbg, () => [m.g])')
//   p.evaluate('paintSkill()')  // 在每次 d.frame 之後、畫布取圖之前呼叫
() => {
  window.skillBackground = (d, targets) => {
    const {scene, camera, renderer:r} = d, T = d.gfx.THREE
    const ring = scene.children.find(o => o.geometry?.type === 'RingGeometry'
      && o.renderOrder === 4 && o.material.color.getHex() === 0xff7a50)
    if (!ring) throw Error('找不到鎖定圈，停止快取以免將提示烙在地面')
    const {width, height} = r.domElement
    const rt = new T.WebGLRenderTarget(width, height, {depthTexture:new T.DepthTexture(width, height)})
    rt.texture.encoding = r.outputEncoding
    const quad = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({
      uniforms:{colorTex:{value:rt.texture}, dep:{value:rt.depthTexture}},
      vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'varying vec2 st;uniform sampler2D colorTex,dep;void main(){gl_FragColor=texture2D(colorTex,st);gl_FragDepth=texture2D(dep,st).x;}'
    }))
    quad.frustumCulled = false
    const blank = new T.Scene(), orth = new T.Camera()
    blank.add(quad)
    let cached = false
    function paint(){
      // 鎖定圈跟隨怪物、每格旋轉。怪物預警與招式批次也可能在首格之後才出現。
      const moving = new Set([d.hero,ring,...targets()])
      scene.traverse(o => {
        if (o.userData.tel || o.name === 'fxSkill020' || o.name.startsWith('TW_')) moving.add(o)
      })
      if (!cached){
        const visible = [...moving].filter(o => o.visible)
        const target = r.getRenderTarget()
        try {
          for (const o of visible) o.visible = false
          r.setRenderTarget(rt)
          r.render(scene,camera)
          cached = true
        } finally {
          r.setRenderTarget(target)
          for (const o of visible) o.visible = true
        }
      }
      const bg = scene.background, clear = r.autoClear, mask = camera.layers.mask
      const enabled = []
      function enable(o){
        if (!(o.layers.mask & (1<<30))){o.layers.enable(30); enabled.push(o)}
      }
      try {
        scene.traverse(o => {if (o.isLight) enable(o)})
        for (const o of moving) o.traverse(enable)
        r.render(blank,orth)
        scene.background = null
        camera.layers.set(30)
        r.autoClear = false
        r.render(scene,camera)
      } finally {
        for (const o of enabled) o.layers.disable(30)
        scene.background = bg
        camera.layers.mask = mask
        r.autoClear = clear
      }
    }
    paint.dispose = () => {rt.dispose();quad.geometry.dispose();quad.material.dispose()}
    return paint
  }
}
