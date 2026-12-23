window.__bridge=async(sha,list,fine=true)=>{const U='https://raw.githubusercontent.com/realmclimb/realmclimb.github.io/'+sha+'/map/dev/docs/weapon_refs/bridge/',T=__mpHost.THREE,d=__dbg;
let t=await(await fetch(U+'bridge_base.mjs')).text();t=t.replace(/export \{ Shape \}/,'').replace(/^export /gm,'')+'\nreturn {abutment,relief,Shape,STONE,trestle,crossbeam}';const B=new Function(t)();
const tl=new T.TextureLoader();tl.setCrossOrigin('anonymous');const [c,n,w]=await Promise.all(['bridge_stone.webp','bridge_stone_n.webp','bridge_timber.webp'].map(f=>tl.loadAsync(U+f)));c.anisotropy=n.anisotropy=w.anisotropy=4;
const bump=B.relief(new Uint8Array(await(await fetch(U+'bridge_stone.bin')).arrayBuffer()),256,130);
window.__AB?.forEach(m=>d.scene.remove(m));window.__AB=[];
const sm=new T.MeshPhongMaterial({map:c,normalMap:n,color:0xdedad4,specular:0,shininess:0,side:T.DoubleSide}),wm=new T.MeshPhongMaterial({map:w,color:0xd9d2cc,specular:0,shininess:0,side:T.DoubleSide});
const mesh=(S,m)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(S.pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(S.uv,2));g.setIndex(S.idx);g.computeVertexNormals();const o=new T.Mesh(g,m);o.castShadow=o.receiveShadow=true;d.scene.add(o);__AB.push(o)};
const info=[];for(const [ax,ay,bx,by,wd,min] of list){const l=Math.hypot(bx-ax,by-ay),ux=(bx-ax)/l,uy=(by-ay)/l,nx=-uy,ny=ux,ta=Math.max(d.gridH(ax,ay),min)+.25,tb=Math.max(d.gridH(bx,by),min)+.25,top=q=>ta+(tb-ta)*Math.min(1,Math.max(0,q/l)),S=new B.Shape(),W=new B.Shape(),ext=[0,0];
 const gu=q=>Math.max(...[-1,-.5,0,.5,1].map(k=>d.gridH(ax+ux*q+nx*k*wd/2,ay+uy*q+ny*k*wd/2)));
 for(const e of[0,1]){const s=e?-1:1,d0=e?l:0;let La=0;const mx=Math.min(l*.42,14);while(La<mx&&top(d0+s*La)-.5-gu(d0+s*La)<2)La+=.5;La=Math.max(1.5,Math.min(La,mx));ext[e]=La;
  const r=B.abutment(S,bump,{at:[ax+ux*d0,ay+uy*d0],dir:[ux*s,uy*s],len:La,half:wd/2+.35,top:q=>top(d0+s*q)-.48,ground:d.gridH,step:fine?.12:.5});
  const tall=r.seat*.92,q=d0+s*(La-.26);B.crossbeam(W,[ax+ux*q,ay+uy*q,top(q)-.49-tall/2],[nx,ny],[ux*s,uy*s],wd/2+.05,tall,.6,[-wd*.32,wd*.32],fine,e+2)}
 const span=l-ext[0]-ext[1],nb=span<4?0:Math.max(1,Math.round(span/6.5)-1);for(let i=1;i<=nb;i++){const q=ext[0]+span*i/(nb+1),bt=top(q)-.5;if(bt-gu(q)<.8)continue;B.trestle(W,S,{at:[ax+ux*q,ay+uy*q],u:[ux,uy],n:[nx,ny],under:bt,half:wd/2+.1,ground:d.gridH,wet:(x,y)=>{const w=d.waterAt(x,y);return w>d.gridH(x,y)?w:-1e9},fine,seed:i*3.3+ax})}
 mesh(S,sm);mesh(W,wm);info.push([nb,S.idx.length/3|0,W.idx.length/3|0])}
// 藏掉舊的橋底
d.scene.traverse(o=>{if(o.isMesh&&o.geometry?.attributes?.color&&o.material?.vertexColors&&!o.name&&/Lambert|Phong|Standard/.test(o.material.type)&&o.geometry.boundingSphere?.radius>150)(window.__OLD??=[]).push(o)});
return JSON.stringify([info,(window.__OLD||[]).length])};
