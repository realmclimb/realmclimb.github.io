// 12-22 環境光遮蔽與近距離光線反彈。從深度解析視線空間位置，沿數個切面找地平線，
// 算出每個點被周圍物件擋掉多少天光（屋簷下、樹冠裡、桌腳、城牆縫）。
// 半解析度計算，兩次保邊模糊。不使用前一格畫面，轉鏡頭不會有殘影。
// 高：只算遮蔽。超高、極限：同一趟順便收集鄰近受光面的顏色，補進陰影裡。
const solve = `
uniform highp sampler2D depth;
uniform sampler2D image;
uniform vec2 clipRange,lens,cell;
uniform float reach,pixels;
varying vec2 coord;
float eye(vec2 p){return clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,texture2D(depth,p).x);}
vec3 at(vec2 p,float z){return vec3((p*2.-1.)*lens*z,-z);}
vec3 at(vec2 p){return at(p,eye(p));}
void main(){
 float z=eye(coord);
 if(z>FAR){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 vec3 P=at(coord,z);
 // 深度重建法線：左右、上下各取比較連續的一側，輪廓不會糊到背景。
 vec3 l=P-at(coord-vec2(cell.x,0.)),r=at(coord+vec2(cell.x,0.))-P;
 vec3 d=P-at(coord-vec2(0.,cell.y)),u=at(coord+vec2(0.,cell.y))-P;
 vec3 N=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u));
 vec3 V=normalize(-P);
 // 遠處放大半徑，讓整棵樹、整棟房子仍有體積感；近處固定實際尺寸。
 float radius=reach*(1.+smoothstep(18.,90.,z)*2.2);
 float span=clamp(radius*pixels/z,3.,150.);
 vec2 px=floor(gl_FragCoord.xy);
 float turn=fract(52.9829189*fract(dot(px,vec2(.06711056,.00583715))));
 float slip=fract(.5+.75*mod(px.x,2.)+.25*mod(px.y,2.)+.618*turn);
 float open=0.;vec3 glow=vec3(0.);
 for(int s=0;s<SLICES;s++){
  float phi=(float(s)+turn)*3.14159265/float(SLICES);
  vec2 w=vec2(cos(phi),sin(phi));
  vec3 dir=vec3(w,0.),axis=normalize(cross(dir,V)),T=cross(V,axis);
  vec3 pn=N-axis*dot(N,axis);
  float len=max(length(pn),1e-4);
  float gamma=sign(dot(pn,T))*acos(clamp(dot(pn,V)/len,-1.,1.));
  float h0=-1.,h1=-1.;
  float low0=cos(gamma-1.5707963),low1=cos(gamma+1.5707963);
  h0=low0;h1=low1;
  for(int k=0;k<STEPS;k++){
   float t=(float(k)+slip)/float(STEPS);
   vec2 off=w*cell*(1.+span*t*t);
   vec3 a=at(coord-off)-P,b=at(coord+off)-P;
   float la=length(a),lb=length(b);
   float fa=1.-smoothstep(.35,1.,la/radius),fb=1.-smoothstep(.35,1.,lb/radius);
   float ca=mix(low0,dot(a,V)/max(la,1e-4),fa),cb=mix(low1,dot(b,V)/max(lb,1e-4),fb);
#ifdef BOUNCE
   if(ca>h0){vec3 c=texture2D(image,coord-off).rgb;glow+=c*c*min(ca-h0,.6)*max(0.,dot(N,a)/max(la,1e-4)+.12)*len;}
   if(cb>h1){vec3 c=texture2D(image,coord+off).rgb;glow+=c*c*min(cb-h1,.6)*max(0.,dot(N,b)/max(lb,1e-4)+.12)*len;}
#endif
   // 草尖、欄杆這類薄物件只擋一部分，地平線允許慢慢回落。
   h0=ca>h0?ca:mix(h0,ca,.12);
   h1=cb>h1?cb:mix(h1,cb,.12);
  }
  float a0=-acos(clamp(h0,-1.,1.)),a1=acos(clamp(h1,-1.,1.));
  a0=gamma+max(a0-gamma,-1.5707963);a1=gamma+min(a1-gamma,1.5707963);
  open+=len*.25*(-cos(2.*a0-gamma)+cos(gamma)+2.*a0*sin(gamma)-cos(2.*a1-gamma)+cos(gamma)+2.*a1*sin(gamma));
 }
 float ao=clamp(open/float(SLICES),0.,1.);
 ao=mix(ao,1.,smoothstep(FAR*.55,FAR*.98,z));
 gl_FragColor=vec4(sqrt(clamp(glow*1.35/float(SLICES),0.,1.)),ao);
}`
// 4×4 旋轉雜訊剛好被 4 點寬的模糊抵銷；深度差太多的鄰點不採用。
const smooth_ = `
uniform highp sampler2D depth;
uniform sampler2D image;
uniform vec2 clipRange,cell;
varying vec2 coord;
float eye(vec2 p){return clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,texture2D(depth,p).x);}
void main(){
 float z=eye(coord),n=1.;
 vec4 sum=texture2D(image,coord);
 float za=eye(coord+cell),zb=eye(coord-cell);
 // 斜面上的深度本來就連續變化，沿斜率外推後再比，地面不會被當成斷層。
 float slope=abs(za-z)<abs(z-zb)?za-z:z-zb;
 for(int i=1;i<=REACH;i++){
  float k=float(i),keep=1.-.2*k;
  vec2 o=cell*k;
  float a=keep*exp(-abs(eye(coord+o)-z-slope*k)*24./(z*.35+1.));
  float b=keep*exp(-abs(eye(coord-o)-z+slope*k)*24./(z*.35+1.));
  sum+=a*texture2D(image,coord+o)+b*texture2D(image,coord-o);n+=a+b;
 }
 gl_FragColor=sum/n;
}`
export const AMBIENT = {
  high: { slices: 2, steps: 3, bounce: false, far: 170, reach: 1.5 },
  ultra: { slices: 2, steps: 6, bounce: true, far: 240, reach: 1.9 },
  extreme: { slices: 4, steps: 7, bounce: true, far: 330, reach: 2.3 },
}
export function ambient(T, renderer, u, vertexShader) {
  const stage = new T.Scene(), camera = new T.Camera(), cell = { value: new T.Vector2() }
  const lens = { value: new T.Vector2() }, image = { value: null }
  const own = { reach: { value: 1.6 }, pixels: { value: 500 } }
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), solvers = {}
  quad.frustumCulled = false
  stage.add(quad)
  const make = (fragmentShader, defines, uniforms) => new T.ShaderMaterial({
    fragmentShader, defines, uniforms, vertexShader, depthTest: false, depthWrite: false, toneMapped: false,
  })
  const blurs = {}
  const buffers = []
  function pass(i, w, h, material) {
    if (!buffers[i]) {
      buffers[i] = new T.WebGLRenderTarget(w, h, { depthBuffer: false })
      buffers[i].texture.generateMipmaps = false
    }
    buffers[i].setSize(w, h)
    quad.material = material
    renderer.setRenderTarget(buffers[i])
    renderer.render(stage, camera)
    return buffers[i].texture
  }
  // 遮蔽是柔和的大面積明暗，照螢幕的一半算就夠；超取樣多出來的點不重算。
  function grid(width, height, over = 1) { const k = 2 * Math.max(1, over); return [Math.ceil(width / k), Math.ceil(height / k)] }
  function draw(view, tier, width, height, scale = 1, over = 1) {
    const set = AMBIENT[tier]
    if (!set) return null
    const [w, h] = grid(width, height, over), p = view.projectionMatrix.elements
    lens.value.set(1 / p[0], 1 / p[5])
    own.reach.value = set.reach
    own.pixels.value = h * p[5] * .5
    solvers[tier] ||= make(solve, {
      SLICES: set.slices, STEPS: set.steps, FAR: set.far.toFixed(1), ...(set.bounce ? { BOUNCE: 1 } : {}),
    }, { depth: u.depth, clipRange: u.clipRange, image: u.image, lens, cell: { value: new T.Vector2() }, ...own })
    blurs[tier] ||= make(smooth_, { REACH: 3 }, { depth: u.depth, clipRange: u.clipRange, image, cell })
    solvers[tier].uniforms.cell.value.set(1 / w, 1 / h)
    try {
      image.value = pass(0, w, h, solvers[tier])
      cell.value.set(scale / w, 0)
      image.value = pass(1, w, h, blurs[tier])
      cell.value.set(0, scale / h)
      return pass(0, w, h, blurs[tier])
    } finally { renderer.setRenderTarget(null) }
  }
  function release() { while (buffers.length) buffers.pop().dispose(); image.value = null }
  return { draw, grid, release }
}
