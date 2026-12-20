// 比較原始像素，避免兩趟的風、雲、動作時間差干擾結果。
async()=>{
 const api=d.CCH.api, rows=[]
 const hash=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),b=>b.toString(16).padStart(2,'0')).join('')
 for(const [sex,id] of [['m',1],['f',14],['f',201],['f',14],['m',1]]){
   const hair=HAIRS[sex].findIndex(h=>h[0]===id)
   if(hair<0)throw Error('髮型 '+id)
   await d.CCH.setCode(btoa(JSON.stringify({sex,hair})))
   const c=api.C
   for(let j=0;j<600&&(!c.hairObj||c.hairId!==id||window.__hairReady!==id);j++)await new Promise(r=>setTimeout(r,50))
   if(!c.hairObj||c.hairId!==id)throw Error('換髮未完成')
   const f=c.face, mask=f.mx.canvas, w=mask.width
   const pixels=f.mx.getImageData(0,0,w,mask.height).data
   let empty=true
   for(let k=2;k<pixels.length;k+=4)if(pixels[k]){empty=false;break}
   rows.push({sex,id,w,mask:empty?'zero':await hash(pixels),map:await hash(f.cx.getImageData(0,0,f.TW,f.TH).data),
      rough:await hash(c.rough.D),vertices:await hash(c.sk.geometry.attributes.position.array),index:await hash(c.sk.geometry.index.array)})
   // 另強制走一次逾時後的重建路徑。
   if(c.sampleScalp){c.scalp.P=c.scalp.N=null;c.scalpWC=null}
 }
 return rows
}
