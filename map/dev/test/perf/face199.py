"""以 Chromium 比對所有五官的解碼像素。參數為修改前的 face.json。"""
import json
import sys
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

before, after = [json.loads(Path(p).read_text()) for p in (sys.argv[1], 'cc/face.json')]
assert before.keys() == after.keys()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    p = browser.new_page()
    result = p.evaluate("""async ([a,b])=>{
      const buf = document.createElement('canvas'), ctx = buf.getContext('2d',{willReadFrequently:true})
      async function pixels(src){
        const i = new Image()
        i.src = src
        await i.decode()
        buf.width = i.width
        buf.height = i.height
        ctx.drawImage(i,0,0)
        return ctx.getImageData(0,0,i.width,i.height)
      }
      let changed = 0, total = 0, max = 0, sum = 0
      for(const key in a){
        const x = await pixels(a[key]), y = await pixels(b[key])
        if(x.width !== y.width || x.height !== y.height) throw Error(key)
        total += x.width*x.height
        // Canvas 讀回會反預乘，低 alpha 時誤差被放大。另算實際混色用的預乘通道。
        for(let i=0; i<x.data.length; i+=4){
          const alpha=x.data[i+3]
          if(alpha!==y.data[i+3]) throw Error('透明度改變 '+key)
          let delta=0
          for(let c=i; c<i+3; c++){
            const gap=Math.abs(Math.round(x.data[c]*alpha/255)-Math.round(y.data[c]*alpha/255))
            delta=Math.max(delta,gap)
            sum+=gap
          }
          if(delta)changed++
          max=Math.max(max,delta)
        }
      }
      return {count:Object.keys(a).length,total,changed,max,mean:sum/(3*total)}
    }""", [before,after])
    print(result)
    assert result['max'] <= 1
    browser.close()
