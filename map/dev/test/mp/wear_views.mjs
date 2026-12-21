// 在同一個攝影棚依序拍正面、角色左側和背面。各視角重算骨架，避免兩個 renderer 幀號重疊。
export function studio(T) {
  const renderer=new T.WebGLRenderer({antialias:true})
  renderer.setSize(352,576)
  renderer.outputEncoding=T.sRGBEncoding
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-.66,.66,1.08,-1.08,.1,12)
  scene.background=new T.Color(0x324353)
  scene.add(new T.HemisphereLight(0xfffaff,0xbccce0,.87))
  const key=new T.DirectionalLight(0xffefda,1.05),rim=new T.DirectionalLight(0xdbeeff,.55)
  key.position.set(3,5,3)
  rim.position.set(-2,3,-4)
  scene.add(key,rim)
  const canvas=document.createElement('canvas')
  canvas.width=1056
  canvas.height=576
  const ctx=canvas.getContext('2d')
  function capture(root,follow=false) {
    const parent=root.parent
    scene.add(root)
    const target=new T.Vector3(0,.97,0)
    if (follow) {
      root.updateMatrixWorld(true)
      const hip=root.getObjectByName('mixamorigHips'),hat=root.getObjectByName('cosmetic_head')
      target.setFromMatrixPosition(hip.matrixWorld).lerp(new T.Vector3().setFromMatrixPosition(hat.matrixWorld),.32)
    }
    camera.zoom=follow ? .77 : 1
    camera.updateProjectionMatrix()
    try {
      for (const [i,x,z] of [[0,0,4],[1,4,0],[2,0,-4]]) {
        camera.position.set(x,0,z).add(target)
        camera.lookAt(target)
        scene.updateMatrixWorld(true)
        root.traverse(o=>{if(o.isSkinnedMesh){o.skeleton.frame=-1;o.skeleton.update()}})
        renderer.render(scene,camera)
        ctx.drawImage(renderer.domElement,i*352,0)
      }
      return canvas.toDataURL('image/webp',.92)
    } finally {
      scene.remove(root)
      parent?.add(root)
      root.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.frame=-1})
    }
  }
  return {capture,dispose:()=>renderer.dispose()}
}
