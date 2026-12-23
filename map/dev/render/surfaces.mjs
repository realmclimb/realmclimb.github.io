// 高畫質的材質細節。沿用地圖原本的權重、地形高度圖及手繪紋理。
// 從世界位置的螢幕微分重建表面梯度。低掠角與遠景逐漸減弱，避免碎亮點。
const relief = `
float relief83(vec3 p,vec3 n,float height){
#if __VERSION__ >= 300
 vec3 dx=dFdx(p),dy=dFdy(p);
 vec3 a=cross(dy,n),b=cross(n,dx);
 float det=dot(dx,a);
 vec3 grad=sign(det)*(a*dFdx(height)+b*dFdy(height))/max(abs(det),.000001);
 vec3 light=normalize(vec3(-.45,.75,.35));
 return clamp(dot(normalize(n-grad)-n,light),-.46,.4)*(1.-smoothstep(.045,.21,max(length(dx),length(dy))));
#else
 return 0.;
#endif
}
`

// 零星碎石使用世界座標。視距越遠越淡，防止移動時出現單像素亮點。
const gravel = `
float chip90(vec2 xy){
 vec2 tile=floor(xy);
 vec3 id=fract(tile.xyx*vec3(.1031,.1030,.0973));
 id+=dot(id,id.yzx+33.33);
 vec3 r=fract((id.xxy+id.yzz)*id.zyx);
 vec2 d=fract(xy)-.5-(r.xy-.5)*.52;
 d.y+=d.x*(r.z-.5);d.x*=1.38;
 float stone=1.-smoothstep(.085,.18,length(d));
 float base=1.-smoothstep(.11,.24,length(d+vec2(.028,-.032)));
 return (stone*(.3+.32*r.y)-base*.31)*smoothstep(.37,.7,r.z);
}
`

// r128 陰影圖是 RGBA 打包深度。水面沿用同一張日光深度，僅近岸做四點過濾。
function waterShadow(sh, s, sun, land) {
  const shadow = sun.shadow
  if (!shadow.map) return s
  sh.uniforms.bankDepth = land.bankDepth
  sh.uniforms.bankVP = { value: shadow.matrix }
  sh.uniforms.bankPixel = { value: 1 / shadow.mapSize.x }
  return (
    `
 #include <packing>
 uniform sampler2D bankDepth;
 uniform mat4 bankVP;
 uniform float bankPixel;
 float shaded90(vec3 uv, vec2 d){
  return step(unpackRGBAToDepth(texture2D(bankDepth,uv.xy+d*bankPixel)),uv.z-.00023);
 }
 ` +
    s.replace(
      'float a=mix(.42',
      `
 vec3 lightUV=(bankVP*vec4(vW,1.)).xyz;
 if(max(abs(lightUV.x-.5),abs(lightUV.y-.5))<.499){
  float occlusion=.25*(shaded90(lightUV,vec2(-.6,-.6))+shaded90(lightUV,vec2(.6,-.6))
                +shaded90(lightUV,vec2(-.6,.6))+shaded90(lightUV,vec2(.6,.6)));
  col*=mix(vec3(1.),vec3(.29,.41,.53),occlusion*(1.-smoothstep(26.,48.,distance(cameraPosition,vW))));
 }
 float a=mix(.42`,
    )
  )
}

export function surfaceKind(m) {
  if ((m.skinning || m.userData.srgb) && (m.isMeshStandardMaterial || m.isMeshPhongMaterial)) return 'figure'
  if (!m.isMeshPhongMaterial || !m.map) return ''
  const name = m.map.name
  if (/^(DK1|BR1|PL1)/.test(name)) return 'timber'
  if (/^(OT1|OB1)/.test(name)) return 'platform'
  if (/^SG1/.test(name)) return 'signal'
  if (/^A24/.test(name)) return 'stall'
  if (/^(A38L|P5[nf]?_)/.test(name)) return 'hearth'
  return 'object'
}

function modelFinish(sh, s, kind, land) {
  const at = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
  // 創角身體會先展開 normal_fragment_maps。以 r128 的最終光照輸出為錨點。
  if (kind === 'figure')
    return s.replace(
      at,
      `
   vec3 view91=normalize(vViewPosition);
   vec3 nw91=normal*mat3(viewMatrix);
   float rim91=pow(1.-clamp(dot(normal,view91),0.,1.),3.);
   float up91=smoothstep(-.52,.8,nw91.y);
   float sun91=smoothstep(-.4,.8,dot(nw91,vec3(-.48,.8,.37)));
   float value91=dot(diffuseColor.rgb,vec3(.26,.62,.12));
   // 半球光下的臉頰與衣褶原本接近同色。用平滑法線補側光，避免放大毛孔與髮絲雜訊。
   #ifndef FLAT_SHADED
    vec3 soft91=normalize(vNormal);
    #ifdef DOUBLE_SIDED
     if(!gl_FrontFacing) soft91=-soft91;
    #endif
    float side91=smoothstep(-.62,.7,dot(soft91,vec3(-.66,.73,.17)));
    vec3 bounce91=mix(vec3(-.38,-.39,-.29),vec3(.12,.10,.076),side91);
    outgoingLight+=reflectedLight.indirectDiffuse*bounce91;
   #endif
   // 收斂鏡面與過亮的漫反射，保留受擊閃光、換裝顏色和臉部遮罩。
   outgoingLight-=.54*(reflectedLight.directSpecular+reflectedLight.indirectSpecular);
   outgoingLight-=.21*smoothstep(.24,.87,value91)*reflectedLight.directDiffuse;
   outgoingLight+=diffuseColor.rgb*mix(vec3(.026,.042,.078),vec3(.122,.096,.065),sun91)*(.35+.65*up91);
   outgoingLight+=rim91*(.16+.84*up91)*mix(vec3(.044,.086,.145),vec3(.21,.145,.073),sun91);
   ` + at,
    )
  if (!s.includes('#include <normal_fragment_maps>')) return s
  if (kind === 'platform' || kind === 'signal')
    return s.replace(
      at,
      `
    vec3 nw91=normal*mat3(viewMatrix);
    float top91=smoothstep(-.23,.85,nw91.y);
    float y91=dot(outgoingLight,vec3(.26,.62,.12));
    float rim91=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
    ${
      kind === 'platform'
        ? `
    // 觀測台的暖色木柱退飽和，頂面帶日曬灰，背光橫樑保留暗部。
    float wood91=smoothstep(.02,.13,diffuseColor.r-diffuseColor.b);
    vec3 weather91=mix(outgoingLight,vec3(y91),.31+.25*top91);
    outgoingLight=mix(outgoingLight,weather91*vec3(.77,.87,.97)*(.69+.45*top91),wood91);
    outgoingLight+=vec3(.021,.028,.04)*rim91*top91;
    `
        : `
    // 信號柱補上黃銅邊緣反射，沿用原有點燈事件。
    outgoingLight+=vec3(.32,.17,.05)*rim91*(.32+.68*top91);
    outgoingLight+=vec3(.38,.32,.17)*pow(max(0.,dot(nw91,vec3(-.45,.86,.23))),22.);
    `
    }
    ` + at,
    )
  if (sh.uniforms.uPP || sh.uniforms.cvBand) {
    // 模型標準化後樹根在 0，樹頂在 1。同一棵樹各級共用實例原點。
    if (sh.uniforms.uPP) {
      sh.vertexShader =
        'varying vec2 tree91;\n' +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        tree91=vec2(position.y,fract(dot(instanceMatrix[3].xz,vec2(.135,.377))));`,
        )
      s =
        'varying vec2 tree91;\n' +
        s.replace(
          at,
          `
        float root91=1.-smoothstep(.0,.145,tree91.x);
        outgoingLight*=mix(vec3(.53,.62,.54),vec3(1.),1.-root91);
        outgoingLight*=mix(vec3(.69,.84,.93),vec3(1.05,1.,.89),tree91.y);
        outgoingLight*=mix(vec3(.84,.9,.96),vec3(1.),smoothstep(.17,.81,tree91.x));
      ` + at,
        )
    } else if (s.includes('varying float vHy;')) {
      // 石楠花由根部的暗紫過渡到花穗的粉白色，保留底層綠葉。
      s = s.replace(
        at,
        `
        float bloom91=smoothstep(.01,.14,diffuseColor.b-diffuseColor.g);
        float tip91=smoothstep(.28,.96,vHy+.13*sin(vCw.x*8.+vCw.z*11.));
        outgoingLight*=mix(vec3(1.),mix(vec3(.52,.39,.67),vec3(1.14,1.,.96),tip91),bloom91);
      ` + at,
      )
    }
    // 樹冠朝天的嫩葉與背光低枝分開著色，保留原本的紫花及樹幹。
    return s.replace(
      at,
      `
   float leaf90=smoothstep(.005,.085,diffuseColor.g-diffuseColor.r*.83);
   float light90=smoothstep(-.6,.88,(normal*mat3(viewMatrix)).y);
   outgoingLight*=mix(vec3(1.),mix(vec3(.57,.71,.79),vec3(1.12,1.03,.94),light90),leaf90);
   ${sh.uniforms.uPP ? glowThrough('leaf90') : ''}
   ` + at,
    )
  }
  if (kind === 'object') return s
  sh.uniforms.hearth90 = land.hearth
  const timber =
    kind === 'timber'
      ? `
   float wood90=smoothstep(.025,.13,diffuseColor.r-diffuseColor.b);
   float exposure90=.5+.25*sin(p90.x*1.7+p90.z*.81)+.25*sin(p90.z*2.9-p90.x*.51);
   float value90=dot(diffuseColor.rgb,vec3(.28,.56,.16));
   float fresnel90=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
   diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(value90),.15+.19*exposure90)*vec3(.73,.79,.75)*(.75+.32*exposure90),wood90);
   totalEmissiveRadiance+=vec3(.026,.041,.05)*fresnel90*wood90;
 `
      : ''
  const cloth =
    kind === 'stall'
      ? `
   float fabric90=smoothstep(.32,.8,(normal*mat3(viewMatrix)).y)*smoothstep(.06,.3,max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b));
   float thread90=sin(p90.x*122.)*sin(p90.z*109.)*(1.-smoothstep(3.,8.,length(vViewPosition)));
   diffuseColor.rgb*=1.+fabric90*(.105*thread90-.21+.18*cos(16.*p90.x+11.*p90.z));
 `
      : ''
  return (
    'uniform vec3 hearth90;\n' +
    s.replace(
      '#include <emissivemap_fragment>',
      `
   #include <emissivemap_fragment>
   vec3 p90=cameraPosition-vViewPosition*mat3(viewMatrix);
   ${timber}
   ${cloth}
   vec3 toFire90=hearth90-p90;
   float falloff90=max(0.,1.-dot(toFire90,toFire90)*.052);
   float facing90=max(0.,dot(normal*mat3(viewMatrix),toFire90)*inversesqrt(.12+dot(toFire90,toFire90)));
   totalEmissiveRadiance+=vec3(1.,.28,.038)*diffuseColor.rgb*falloff90*falloff90*(.28+1.28*facing90);
 `,
    )
  )
}

// 草原與林地共用世界座標，跨近草、遠草及地表時不會換色。
// 遊戲 X、Y 換到著色器為 X-600、550-Y。萊特岬舊信號柱旁是戰場。
const meadow91 = `
uniform float seconds91;
float clearing91(vec2 q){
 vec2 d=(q-vec2(-18.,191.))*vec2(.088,.127);
 return 1.-smoothstep(.14,1.18,dot(d,d)+.17*sin(q.x*1.27)*sin(q.y*.89));
}
float forest91(vec2 q){
 return (1.-smoothstep(-293.,-235.,q.x))*(1.-smoothstep(-14.,43.,q.y+6.*sin(q.x*.1)));
}
vec3 pasture91(vec2 q){
 float wave=.5+.27*sin(.093*q.x+.047*q.y+.65*sin(.21*q.y))+.23*sin(.139*q.y-.052*q.x);
 float shade=smoothstep(.31,.8,wave+.18*sin(.041*q.x+.082*q.y-seconds91*.043));
 vec3 sun=mix(vec3(.78,.87,.99),vec3(1.09,1.,.87),shade);
 return mix(sun,sun*vec3(.94,1.045,1.15),forest91(q));
}
`

// 借用地形原有的低頻雜訊與石紋。讓邊界山壁的岩脊穿過低雲，近處沿用原始地表。
const ridge91 = `
vec3 ridge91(vec3 p,vec3 n,float noise91,float rock,float amount,float density){
 float d=distance(eye91,p);
 float crease=sin(dot(p.xz,vec2(.095,.137))+p.y*.037+noise91*5.);
 float fold=smoothstep(.28,.79,noise91+.19*crease+.24*(rock-.5));
 float lit=dot(n,vec3(-.79,.09,.61));
 float cloud=smoothstep(22.,47.,p.y)*(1.-smoothstep(47.,76.,p.y+crease*7.+noise91*15.));
 vec3 c=mix(vec3(.093,.19,.292),vec3(.26,.417,.511),fold)*(.88+.47*lit+.4*(rock-.48));
 c=mix(c,vec3(.45,.573,.661),cloud*.48);
 vec3 oldRidge=mix(c,vec3(.5,.61,.71),smoothstep(260.,780.,d+p.y*.46+70.*noise91));
 // 在霧色中保留同一塊地形的山折與向光面，雨霧時讓位給天氣本身。
 #ifdef FOG_EXP2
 float damp=smoothstep(.0039,.007,density);
 float high=smoothstep(14.,96.,p.y+14.*(noise91-.5));
 // 近地的凹谷積霧，越往上越能分辨岩層。擾動固定在世界座標。
 float strata=sin(dot(p.xz,vec2(.044,.031))+.026*p.y+4.7*noise91);
 float seam=sin(dot(p.xz,vec2(-.07,.082))+.049*p.y+strata*1.3+2.5*rock);
 float sunward=clamp(.34+.72*lit+.52*(fold-.5)+.16*strata+.09*seam,0.,1.);
 vec3 ridge=mix(vec3(.028,.080,.135),vec3(.23,.34,.38),sunward);
 ridge*=.81+.28*rock+.14*noise91;
 float mist=.04+.23*smoothstep(230.,1050.,d)+.36*(1.-high);
 ridge=mix(ridge,vec3(.34,.48,.63),mist);
 return mix(oldRidge,ridge,amount*(1.-damp)*smoothstep(95.,320.,d));
 #else
 return oldRidge;
 #endif
}
`

// 林下枯葉固定在世界格內。以像素覆蓋範圍柔化輪廓，小於兩像素時退回泥土紋理。
const litter = `
vec3 litter188(vec3 bed,vec2 p,float span){
 vec3 h=fract(floor(p).xyx*vec3(.1031,.103,.0973));
 h+=dot(h,h.yzx+33.33);
 vec3 seed=fract((h.xxy+h.yzz)*h.zyx);
 vec2 d=fract(p)-.5-(seed.xy-.5)*.48;
 vec2 axis=normalize(vec2(seed.x-.5,seed.z-.5)+vec2(.001,.0));
 vec2 leaf=vec2(dot(d,axis),dot(d,vec2(-axis.y,axis.x)));
 float edge=abs(leaf.y)*2.15+leaf.x*leaf.x*4.8-.178;
 float mask=smoothstep(.12,.45,seed.y)*(1.-smoothstep(.05,.165,span));
 vec3 ochre=mix(vec3(.52,.255,.09),vec3(.77,.55,.205),seed.z);
 return mix(bed*(1.-.28*mask*(1.-smoothstep(.0,.09,edge))),ochre*(.93+.19*smoothstep(-span,span,leaf.y)),
            mask*(1.-smoothstep(-span,span,edge)));
}
`

function ground(sh, s, land) {
  sh.uniforms.eye91 = land.eye
  sh.uniforms.seconds91 = land.seconds
  sh.uniforms.contacts90 = land.contacts
  sh.uniforms.hearth90 = land.hearth
  sh.uniforms.rich96 = land.rich
  sh.uniforms.sun96 = land.toSun
  return (
    'uniform vec3 contacts90[4],hearth90,eye91,sun96;uniform float rich96;float slab96=0.,rise96=0.,groove96=0.;\n' + (s.includes('float wet96') ? '' : 'float wet96=0.;\n') +
    ridge91 +
    meadow91 +
    litter +
    gravel +
    relief +
    s
      .replace(
        'vec3 gr=tt(tGr,q,0.143,m);',
        `
    vec3 gr=tt(tGr,q,0.143,m);
    float path83=vAw.w;
    float grain83=texture2D(tDi,mat2(.84,-.54,.54,.84)*q*.83).r-.62;
    float edge83=grain83*.63+(texture2D(tG,q*.29).r-.66)*.42;
    vec2 wt83=smoothstep(vec2(.025),vec2(.975),vAw.xw+edge83*vAw.xw*(1.-vAw.xw)*3.);
    float veins83=texture2D(tGr,q*.72,-.35).g-.71;
    gr*=1.+veins83*.87;
    float grit90=0.;
    // 西門到舊郵筒的環道路段。車轍隨路肩彎曲並在兩端收淡。
    vec2 road90=q-vec2(-180.,295.);
    vec2 dir90=normalize(vec2(68.,10.));
    float along90=dot(road90,dir90);
    float cross90=dot(road90,vec2(-dir90.y,dir90.x))+.22*sin(along90*.42)+.1*sin(along90*.75)+.21*edge83;
    float span90=smoothstep(.0,4.,along90)*(1.-smoothstep(63.,68.,along90));
    float rut90=abs(abs(cross90)-.79);
    float worn90=(.09*(1.-smoothstep(.12,.34,rut90))-.36*(1.-smoothstep(.04,.145,rut90)))*span90;
    if(vAw.x>.01){
     float near90=1.-smoothstep(7.,19.,distance(eye91,vWp));
     grit90=(chip90(q*4.8)+chip90(mat2(.8,-.6,.6,.8)*q*9.2)*.78)*near90 + worn90*(.46+.49*smoothstep(.48,.76,nLo));
    }
    `,
      )
      .replace('0.82*tone,vAw.x', '(.83*tone+grit90+grain83*.68+(nLo-.63)*.31),wt83.x')
      .replace('texture2D(tTown,tu)', 'texture2D(tTown,tu+vec2(edge83,veins83)*1.76/uTB.zw)')
      .replace('smoothstep(.32,.68,sp.g+nz*.34)', 'smoothstep(.18,.79,sp.g+nz*.34+veins83*.9)')
      .replace('smoothstep(.3,.62,sp.r+nz*.32)', 'smoothstep(.17,.83,sp.r+nz*.32)')
      .replace('sp.r+nz*.32);', 'sp.r+nz*.32+edge83);path83=max(path83,rw);')
      .replace('smoothstep(0.78,0.5,n.y)', '1.-smoothstep(.46,.83,n.y)')
      .replace('c=mix(c,rk,vAw.y);', 'c=mix(c,rk,clamp(vAw.y+vAw.y*(1.-vAw.y)*(edge83+veins83)*1.75,0.,1.));')
      .replace('0.80*tone,vAw.w', '0.80*tone,wt83.y')

      .replace(
        'vec3 dh=vWp-hero79;',
        `
    float value83=dot(c,vec3(.28,.61,.11));
    float cracks83=1.-smoothstep(.22,.48,value83);
    float land83=clamp(1.-dot(vAw,vec4(1.)),0.,1.)*(1.-path83);
    float height83=(value83-.44)*.087+grain83*.019-path83*cracks83*.022;
    // 凹凸的明暗以兩像素一組計算，陡坡斜著看會變成整片規則小點
    float level83=smoothstep(.70,.92,normalize(vWn).y),far83=smoothstep(8.,24.,distance(eye91,vWp));
    float lit83=relief83(vWp,normalize(vWn),height83)*mix(mix(.45,.06,far83),1.,level83);
    c*=1.+lit83*.65+grain83*.43;
    // 超高起，路面、岩地、裸土近看再多一層細顆粒與凹凸，貼近也不糊。
    if(rich96>.5){
      float close96=(1.-smoothstep(9.,26.,distance(eye91,vWp)))*(1.-.75*land83),fine96=0.;
      // 石板面是磨亮的，不是砂紙：板面只留一成五細粒，粗糙留給石縫。
      float face96=path83*(1.-cracks83);
      close96*=1.-.85*face96;
      // 細粒從正上方投影，斜坡上會被拉長，光影又是兩像素一組，看起來像織布。越陡收得越乾淨
      close96*=mix(.10,1.,level83);
      c*=1.-.43*.6*face96*grain83/max(1.+lit83*.65+grain83*.43,.3);
      // 取樣和微分放在整體開關裡一起算，不放在逐像素的條件裡，邊界才不會閃
      fine96=(texture2D(tDi,mat2(.6,-.8,.8,.6)*q*1.9).r-.62)*.62+(texture2D(tG,q*3.1).r-.66)*.5;
      float lit96=relief83(vWp,normalize(vWn),fine96*.034);
      c*=1.+close96*(lit96*(.85+.25*rich96)+fine96*.42);
      // 石板：縫凹下去、板面微凸，留給最後一步算反光。
      slab96=max(path83,.55*vAw.y);
      groove96=cracks83;
      // 細粒只染顏色，不進反光坡度，斜著看才不會一閃一閃。
      rise96=(value83-.44)*.10-cracks83*.045;
    }
    c*=mix(vec3(1.),vec3(.84,.97,.97)+vec3(.19,.11,-.05)*smoothstep(.55,.84,nLo),land83);
    float forestFloor=forest91(q)*smoothstep(.72,.95,normalize(vWn).y)
       *(1.-smoothstep(.02,.45,vAw.z+vAw.w+vAw.y+path83));
    float span188=.05;
#if __VERSION__ >= 300
    span188=max(.012,2.25*max(length(dFdx(q)),length(dFdy(q))));
#endif
    vec3 turf91=c*pasture91(q);

    float wear91=.82*clearing91(q)*smoothstep(.39,.85,nLo+grain83*.64+edge83*.37);
    turf91=mix(turf91,vec3(.47,.37,.22)*(.93+grain83*.77+veins83*.21),wear91);
    c=mix(c,turf91,land83);
    if(forestFloor>.001){
      float moss=smoothstep(-.094,.114,edge83*1.45+grain83*.6+veins83*.68+.106*sin(q.x*2.27+sin(q.y*3.2)));
      vec3 bed=mix(vec3(.516,.323,.155),vec3(.324,.451,.108),moss);
      bed*=clamp(1.+grain83*1.39+veins83*.9+lit83*.66,.58,1.39);
      if(span188<.165)bed=litter188(bed,mat2(.8,-.6,.6,.8)*q*2.25,span188);
      c=mix(c,bed,forestFloor*.91);
    }
    float moss90=smoothstep(.59,.79,texture2D(tG,q*.036).r)*cracks83*path83;
    c*=1.+path83*(.03-cracks83*.31);
    c=mix(c,c*vec3(.55,.84,.47),moss90*.86);
    c*=1.+path83*(texture2D(tG,q*.018).r-.63)*.59;
    // 灰燼及石面反光以原有營火中心為準，遮擋與物件仍由遊戲處理。
    vec2 camp90=vWp.xz-hearth90.xz;
    float ash90=dot(camp90,camp90);
    c*=1.-.38*(1.-smoothstep(1.4,4.5,ash90+grain83));
    c+=vec3(.27,.096,.012)*(1.-smoothstep(.75,7.,ash90));

    c=mix(c,vec3(.075,.116,.09),.21*vAw.y*smoothstep(.32,.61,nLo));
    vec3 dh=vWp-hero79;`,
      )
      .replace(
        'float fine79=',
        `
      float occlusion90=0.;
      for(int idx=0;idx<4;idx++){
        vec3 delta90=(vWp-contacts90[idx])*vec3(1.9,2.4,1.9);
        float shade90=max(0.,1.-dot(delta90,delta90));
        occlusion90=max(occlusion90,shade90*shade90);
      }
      contact*=1.-.51*occlusion90;
      float fine79=`,
      )
      .replace('contact*=1.-.48*texture2D(ao79', 'contact*=1.-(.48+.35*forestFloor)*texture2D(ao79')
      .replace('fine79*.55', 'fine79*.74')
      .replace('vec3(.68,.44,.26)', 'vec3(1.06,.72,.43)')
      .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
#if __VERSION__ >= 300
    // 相鄰像素的差要在分支外先算好，石板邊界才不會讀到沒算過的值。
    vec3 px=dFdx(vWp),py=dFdy(vWp),n0=normalize(vWn);
    vec2 dr=vec2(dFdx(rise96),dFdy(rise96));
    float gloss96=0.;
    if(slab96>.02){
      vec3 ra=cross(py,n0),rb=cross(n0,px);float det=dot(px,ra);
      float span=max(length(px),length(py)),keep=1.-smoothstep(.010,.055,span);
      vec3 slope=sign(det)*(ra*dr.x+rb*dr.y)/max(abs(det),1e-6);
      // 坡度設上限：細沙粒不會一格亮一格暗，只留石板邊緣的大起伏。
      slope*=min(1.,.34/max(length(slope),1e-4));
      vec3 n1=normalize(n0-keep*slope);
      vec3 v1=normalize(eye91-vWp),h1=normalize(v1+sun96);
      float nh=max(dot(n1,h1),0.),fr=pow(1.-max(dot(n1,v1),0.),5.);
      vec3 beam=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.05));
      // 斜面差：石板邊緣受光面亮、背光面暗
      outgoingLight+=reflectedLight.directDiffuse*clamp((dot(n1,sun96)-dot(n0,sun96))*1.5,-.5,.5)*slab96;
      outgoingLight+=beam*slab96*(.14*pow(nh,mix(8.,18.,keep)))*(.35+.65*smoothstep(.2,.6,dot(diffuseColor.rgb,vec3(.33))));
      vec3 sky1=mix(vec3(.30,.34,.38),vec3(.36,.52,.80),clamp(reflect(-v1,n1).y,0.,1.));
      outgoingLight+=sky1*(reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.05)))*slab96*(.025+.20*fr);
      // 透明度欄位借給後製當「像鏡子的程度」：磨亮的石板面高，石縫低。
      gloss96=slab96*(.62-.45*groove96)*(.7+.3*smoothstep(.3,.6,dot(diffuseColor.rgb,vec3(.33))));
    }
    // 雨天積水：低窪處連成一灘一灘，像鏡子；其餘濕地只有薄薄一層。
    if(wet96>.01){
      float pool=smoothstep(.665,.73,texture2D(tG,vWp.xz*.031).r*.6+texture2D(tG,vWp.xz*.11+.37).r*.4)*smoothstep(.95,.995,n0.y)*smoothstep(.15,.5,slab96+vAw.x+.6*vAw.z);
      outgoingLight*=1.-.42*wet96*pool;
      gloss96=max(gloss96,wet96*mix(.34*clamp(slab96+.6*vAw.x,0.,1.),1.,pool));
    }
    diffuseColor.a=1.-clamp(gloss96,0.,.98);
#endif
    gl_FragColor = vec4( outgoingLight, diffuseColor.a );`)
  )
}

function water(s) {
  return s
    .replace(
      'col=mix(col*vec3(.72,1.07,1.09),sky79,.1+.69*F);',
      `
    // 以高度圖近似倒影，只取地形，沒有額外的場景 pass。
    vec2 ray83=reflected.xz*vec2(du.x,-dv.y)/uHT.x;
    float bank83=0.;
    if(uOK>.5 && uQ<2.5){
      for(int j=1;j<=5;j++){
        float travel=float(j*j)*1.72;
        vec2 at83=tc+ray83*travel;
        float high83=texture2D(tH,at83).r-vW.y-travel*max(.01,reflected.y);
        bank83=max(bank83,smoothstep(-.65,.75,high83));
      }
    }
    bank83*=1.-smoothstep(30.,98.,distance(cameraPosition,vW));
    vec3 tint83=mix(vec3(.135,.56,.44),vec3(.006,.093,.152),smoothstep(.07,2.95,dep));
    vec3 bankColor=mix(vec3(.16,.115,.067),vec3(.033,.114,.071),smoothstep(.31,.74,l1));
    vec3 mirror83=mix(sky79,bankColor,bank83);
    col=mix(col*.66,tint83*(.66+.48*l1),.61);
    col=mix(col,mirror83,clamp(.048+.54*F+.21*bank83,0.,.78)*smoothstep(.05,.95,dep));
    `,
    )
    .replace(
      'float crest=dist-',
      `
    float shoal90=1.-smoothstep(.08,.75,dep);
    col*=1.-.14*shoal90;
    float lace83=texture2D(tF,p*.39+fd*(fm*.17+uT*.032)).r;
    float crest=dist-`,
    )
    .replace(
      'col=mix(col,sRGBToLinear(vec4(.96',
      `
    float ripple83=dist-1.16+.33*sin(uT*1.49+fm2*4.)+.35*(fm-.45);
    foam=max(foam,smoothstep(.31,.75,lace83+fm*.33)*exp(-ripple83*ripple83*17.)*.76);
    foam=max(foam,(1.-smoothstep(.07,.28,dist+.22*(lace83-.6)))*.92);
    col=mix(col,sRGBToLinear(vec4(.96`,
    )
}

// 12-22 樹冠底面。站在樹下往上看，陽光穿過層層葉子會染成黃綠色；原本朝下的葉面只剩一點地面反光，整片近乎全黑。
// 樹冠貼圖的底部本來就畫得很深，光乘底色還是黑，所以另加一點固定的綠光。只補朝下與側下方的葉面，跟著太陽強弱走，夜裡自然收掉。
const glowThrough = (leaf, under = '(1.-smoothstep(-.75,.35,(normal*mat3(viewMatrix)).y))') => `
   #if NUM_DIR_LIGHTS > 0
   outgoingLight+=(diffuseColor.rgb*vec3(.62,.70,.25)+vec3(.020,.036,.006))*directionalLights[0].color*${under}*${leaf};
   #endif`

// 12-22 材質反光。原本全部材質的鏡面都是零，石頭、木頭、鐵件看起來像黏土。
// 依底色分辨木、石、鐵、葉，給各自的粗糙度；陽光高光跟著原有的陰影走，陰影裡不會發亮。
// 超高起加天空反射與葉片透光。法線細節比像素小時自動變粗糙，遠處不會閃白點。
const gleam = `
#if NUM_DIR_LIGHTS > 0
{
 vec3 V96=normalize(vViewPosition),L96=directionalLights[0].direction,H96=normalize(V96+L96);
 vec3 b96=diffuseColor.rgb;
 float y96=dot(b96,vec3(.2126,.7152,.0722)),hi96=max(max(b96.r,b96.g),b96.b),lo96=min(min(b96.r,b96.g),b96.b);
 float sat96=(hi96-lo96)/max(hi96,.004);
 float leaf96=smoothstep(.004,.05,b96.g-b96.r*.86);
 float wood96=smoothstep(.02,.12,b96.r-b96.b)*(1.-leaf96);
 float iron96=(1.-smoothstep(.12,.34,sat96))*(1.-smoothstep(.05,.17,y96));
 float rough96=mix(mix(mix(.66,.52,wood96),.36,iron96),.5,leaf96)-.10*smoothstep(.12,.5,y96);
 vec3 n96=normal;
 float v96=dot(dFdx(n96),dFdx(n96))+dot(dFdy(n96),dFdy(n96));
 float a96=min(1.,rough96*rough96+min(.55*v96,.30));
 float nl96=clamp(dot(n96,L96),0.,1.),nv96=clamp(dot(n96,V96),.02,1.),nh96=clamp(dot(n96,H96),0.,1.),vh96=clamp(dot(V96,H96),0.,1.);
 vec3 f0=mix(vec3(.045),b96*1.4+.16,iron96);
 float q96=nh96*nh96*(a96*a96-1.)+1.;
 float spec96=a96*a96/max(q96*q96,1e-5)*.5/max(mix(2.*nl96*nv96,nl96+nv96,a96),.05);
 vec3 lit96=reflectedLight.directDiffuse/max(b96,vec3(.03));
 outgoingLight+=min(lit96*spec96*(f0+(1.-f0)*pow(1.-vh96,5.)),vec3(1.1));
 #if NUM_HEMI_LIGHTS > 0
 if(rich96>.5){
  vec3 r96=reflect(-V96,n96)*mat3(viewMatrix),w96=n96*mat3(viewMatrix);
  vec3 air96=mix(hemisphereLights[0].groundColor*.42,mix(hemisphereLights[0].skyColor*1.05,hemisphereLights[0].skyColor*vec3(.42,.62,.95),smoothstep(.05,.8,r96.y)),smoothstep(-.25,.22,r96.y));
  vec3 fr96=f0+(max(vec3(1.-sqrt(a96)),f0)-f0)*pow(1.-nv96,5.);
  outgoingLight+=air96*fr96*smoothstep(-.7,.45,w96.y)*(1.-.55*leaf96)*(.55+.45*min(1.,lit96.g))*1.5;
  float thin96=leaf96*pow(clamp(dot(V96,-L96)*.5+.5,0.,1.),3.)*(1.-nl96)*smoothstep(-.55,.5,w96.y+.25*r96.y);
  outgoingLight+=b96*vec3(1.1,1.25,.42)*directionalLights[0].color*thin96*.55;
 }
 #endif
}
#endif
`
function polish(sh, s, m, land) {
  const at = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
  if (!m.isMeshPhongMaterial || !s.includes(at) || !s.includes('#include <normal_fragment_maps>')) return s
  sh.uniforms.rich96 = land.rich
  return 'uniform float rich96;\n' + s.replace(at, gleam + at)
}

export function surfaces(sh, s, sun, kind, land, m) {
  s = shade(sh, s, sun, kind, land, m)
  return kind && kind !== 'figure' ? polish(sh, s, m, land) : s
}
function shade(sh, s, sun, kind, land, m) {
  const u = sh.uniforms
  if (u.tGr) return ground(sh, s, land)
  if (u.tW) return waterShadow(sh, water(s), sun, land)
  if (kind) return modelFinish(sh, s, kind, land)
  if (u.uS && s.includes('varying vec3 vWP;'))
    return (
      relief +
      s.replace(
        'diffuseColor*=sRGBToLinear(tx);',
        `
    float grit=texture2D(map,(vWP.xz+vWP.y*vec2(.42,.87))*uS*3.7).r-.52;
    float plane=relief83(vWP,normalize(vWN),tx.g*.063+grit*.012);
    tx.rgb*=1.+grit*.58+plane*.73;
    diffuseColor*=sRGBToLinear(tx);`,
      )
    )
  if (u.fogK) return s.replace('hz,1.)).rgb,fogK', 'hz,1.)).rgb*vec3(.62,.79,.96),fogK*.69')
  if (u.grassBand || (u.band && !u.atlas)) {
    u.seconds91 = land.seconds
    const coord = u.grassBand ? 'instanceMatrix[3].xz' : 'cell.xz'
    sh.vertexShader =
      meadow91 +
      sh.vertexShader.replace(
        '#include <color_vertex>',
        `#include <color_vertex>
       vColor.xyz*=pasture91(${coord})*mix(vec3(1.),vec3(.94,.81,.68),clearing91(${coord}));`,
      )
  }
  if (u.ivyMap) return s.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
    outgoingLight+=reflectedLight.indirectDiffuse*vec3(.50,.56,.34);
    outgoingLight+=reflectedLight.directDiffuse*vec3(.22,.28,.05)*vBlade;
    gl_FragColor = vec4( outgoingLight, diffuseColor.a );`)
  if (u.leafMap) {
    // 樹葉：背光面有天光滲進來，逆光的葉尖透亮。
    return s.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
    outgoingLight+=reflectedLight.indirectDiffuse*vec3(.62,.70,.36);
    outgoingLight+=reflectedLight.directDiffuse*vec3(.30,.36,.05)*vBlade;
    ${glowThrough('1.', 'vUnder')}
    gl_FragColor = vec4( outgoingLight, diffuseColor.a );`)
  }
  if (u.turfG && m?.name === 'bloom') return s.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'outgoingLight+=reflectedLight.indirectDiffuse*.45;gl_FragColor = vec4( outgoingLight, diffuseColor.a );')
  if (u.turfG) {
    // 連續草皮：沿用同一組草原明暗與踩伏區，跟草叢、地表接得起來。逆光時葉尖透亮。
    u.seconds91 = land.seconds
    sh.vertexShader = meadow91 + sh.vertexShader.replace(' vColor.xyz=turfTint;',
      ' vColor.xyz=turfTint*pasture91(turfPos.xz)*mix(vec3(1.),vec3(.94,.81,.68),clearing91(turfPos.xz));')
      .replace('tall*=.74+.5*swell;', 'tall*=(.74+.5*swell)*(1.-.5*clearing91(q));')
    return s.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
    // 陰影裡的草仍吃得到天光，不會糊成一片黑。
    outgoingLight+=reflectedLight.indirectDiffuse*vec3(.42,.50,.30);
    outgoingLight*=.84+.32*vTip;
    outgoingLight+=reflectedLight.directDiffuse*vec3(.55,.62,.12)*vTip*vTip*.5;
    gl_FragColor = vec4( outgoingLight, diffuseColor.a );`)
  }
  if (u.grassBand) {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <color_vertex>',
      `
      #include <color_vertex>
      vec2 patch90=instanceMatrix[3].xz;
      float sway90=.5+.27*sin(patch90.x*.94+patch90.y*1.38)+.23*sin(patch90.y*.76-patch90.x*.47);
      float tip90=smoothstep(.02,.37,position.y);
      vColor.xyz*=mix(vec3(.80,.86,.80),vec3(1.04,1.,.97),tip90);
      vColor.xyz*=mix(vec3(.79,.915,1.04),vec3(1.12,1.,.92),sway90);
      // 八葉草的細尖在逆光下容易亮成單個白點。只壓中遠景的尖端對比，
      // 保留近處彎折、輪廓和各草叢的色差，不混入過去的影格。
      if(grassBand.y>50.){
        float far188=smoothstep(7.,24.,distance(patch90,cameraPosition.xz));
        vColor.xyz*=1.+far188*mix(.22,-.32,smoothstep(.11,.37,position.y));
      }
    `,
    )

    sh.vertexShader = sh.vertexShader.replace(
      'float hh=transformed.y;',
      `
     float gust83=sin(dot(ip.xz,vec2(.32,.17))-uT*1.94)+.47*cos(ip.x*.92-ip.z*.61-uT*3.1);
     // 戰場中央是踩伏的草，留下飛撲和扇形預警的視線。
     transformed.y*=(.83+.29*sway90)*(1.-(.44+.19*sway90)*clearing91(patch90));
     float hh=transformed.y*transformed.y*2.7;
     vec2 breeze83=vec2(.16,.074)*gust83*hh;
     // 草簇有各自的旋轉，將同一世界風向轉回葉片空間。
     transformed.xz+=breeze83*mat2(instanceMatrix[0].xz,instanceMatrix[2].xz);
    `,
    )
  }
  return s
}
