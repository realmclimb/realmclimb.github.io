// 只在本次 Node 行程中，讓離線地圖公開正式 step 的重力、落地、下滑區段。
// 直接在 startRealm 閉包內跑，修正若呼叫新函式也能用到。接點移動就報錯。
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

export const dt = 1 / 60
export const read = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const html = read('../../../index.html')
const start = html.indexOf('// 重力、落地、陡坡下滑')
const end = html.indexOf('if(first&&!TALKC.k&&!CB.lock', start)
if (start < 0 || end <= start || end - start > 8000) throw Error('請核對 step 的重力區段')
// 原始 922 筆只量陸地重力，不切換游泳。另可用 --swim 對照正式水陸切換。
const gravity = html.slice(start, end)
const switchAt = gravity.indexOf('const wasSw=P.swim')
const water = gravity.indexOf('if(P.swim){P.y=', switchAt)
if (switchAt < 0 || water < 0) throw Error('請核對水陸切換邏輯')
const body = process.argv.includes('--swim') ? gravity
  : gravity.slice(0, switchAt) + 'const wasSw=P.swim;\n' + gravity.slice(water)
const loader = new URL('../audit/world.mjs', import.meta.url).href
const hook = registerHooks({
  load(url, context, next) {
    const result = next(url, context)
    if (url !== loader) return result
    const source = result.source.toString(), anchor = 'tryMove,walkSlide,jam,heroFloor,'
    if (source.split(anchor).length !== 2) throw Error('請核對離線地圖的匯出位置')
    const extra = 'rollTravel,tryMoveSwept,gravity(dt){let stTxt="",v=0,l=0;const rca=()=>{},splash=()=>{},wadeFx=()=>{};\n' + body + '\n},'
    result.source = source.replace(anchor, () => anchor + '${' + JSON.stringify(extra) + '}')
    return result
  }
})
const { open, collect, Near } = await import('../../tools/collide/solid.mjs')
hook.deregister()
export const w = await open()
if (!w.gravity) throw Error('離線地圖未接上正式重力')
w.WALKERS.length = 0
export const { P } = w
export const geometry = async (box, only) => new Near(await collect(w, { box, only }))
export const depth = near => 100 * (.35 - near.dist(P.X, P.Y, P.y, .35, .62, 1.70))
export function reset(x, y, h) {
  Object.assign(P, { X: x, Y: y, y: h, onG: true, swim: false, vy: 0 })
  Object.assign(w.jam, { t: 0, glide: 0, side: 1 })
}
