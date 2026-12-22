// node map/dev/test/hero/base_stride.mjs > map/dev/animation/hero_stride_keys.mjs
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { femaleMeshyParser } from '../../animation/hero_retarget.mjs'

const read = (p) => JSON.parse(readFileSync(new URL('../../../' + p, import.meta.url)))
const src = read('c/hero_meshy.json').MH_RUN
const parse = femaleMeshyParser(T, read('cc/base_m.json'), read('cc/base_f.json'))
const legs = (clip) =>
  Object.fromEntries(
    clip.tracks
      .filter((t) => /(Leg|Foot|ToeBase|Toe_End)\.quaternion$/.test(t.name))
      .map((t) => [t.name.slice(9, -11), Array.from(t.values, (x) => +x.toFixed(7))]),
  )
console.log('// base_stride.mjs 由原始左右腳及兩套反綁定矩陣生成。')
console.log(
  'export const times = ' + JSON.stringify(src.tracks.find((t) => t.name.includes('LeftLeg.')).times),
)
console.log(
  'export const stride = ' + JSON.stringify({ m: legs(T.AnimationClip.parse(src)), f: legs(parse(src)) }),
)
