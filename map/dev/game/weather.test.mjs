import { test } from 'node:test'
import assert from 'node:assert/strict'
import { block, segmentAt, scheduled, mix, createWeather, TARGET } from './weather.mjs'

const HOUR = 3600e3

test('每小時四段、每段 10～20 分鐘、合計剛好一小時，同一小時每次算都一樣', () => {
  for (let i = 490000; i < 490300; i++) {
    const a = block(i), b = block(i)
    assert.deepEqual(a, b)
    assert.equal(a.length, 4)
    assert.equal(a[0].start, i * HOUR)
    assert.equal(a[3].end, (i + 1) * HOUR)
    for (const s of a) {
      const min = (s.end - s.start) / 60e3
      assert.ok(min >= 10 - 1e-6 && min <= 20 + 1e-6, String(min))
    }
  }
})

test('長時間比例接近晴 70%、陰＋河霧 20%、雨 10%（以實際經過時間計）', () => {
  const t = { clear: 0, cloudy: 0, mist: 0, rain: 0 }
  for (let i = 480000; i < 486000; i++) for (const s of block(i)) t[s.kind] += s.end - s.start
  const all = Object.values(t).reduce((a, b) => a + b)
  assert.ok(Math.abs(t.clear / all - 0.7) < 0.02, String(t.clear / all))
  assert.ok(Math.abs((t.cloudy + t.mist) / all - 0.2) < 0.02)
  assert.ok(Math.abs(t.rain / all - 0.1) < 0.02)
  assert.equal(t.storm, undefined) // 一般排程不會出現暴雨
})

test('跨段時參數連續：先起風、再變暗、最後才下雨；結束時到達目標', () => {
  assert.deepEqual(mix('clear', 'rain', 0), { ...pickKeys(TARGET.clear) })
  const m30 = mix('clear', 'rain', 30e3)
  assert.ok(m30.wind > 0.4)
  assert.equal(m30.rain, 0)
  const end = mix('clear', 'rain', 90e3)
  for (const k of ['cloud', 'rain', 'fog', 'wind']) assert.ok(Math.abs(end[k] - TARGET.rain[k]) < 1e-9)
  const ms = segmentAt(490123 * HOUR + 1).seg.start
  const a = scheduled(ms - 1), b = scheduled(ms + 1)
  for (const k of ['cloud', 'rain', 'fog', 'wind']) assert.ok(Math.abs(a[k] - b[k]) < 0.01, k)
})
const pickKeys = (o) => ({ cloud: o.cloud, rain: o.rain, fog: o.fog, wind: o.wind })

test('主線 09 暴雨疊加層平滑進出，離開後回到排程天氣；只有暴雨才有閃電', () => {
  let now = 490000 * HOUR
  const w = createWeather({ now: () => now })
  const P = { X: 500, Y: 300 }
  w.force('clear')
  for (let i = 0; i < 40; i++) w.tick(0.25, P)
  assert.equal(w.W.storyStorm, false)
  assert.equal(w.W.lightning.id, 0)
  w.story(true)
  for (let i = 0; i < 8; i++) w.tick(0.25, P)
  assert.ok(w.W.rain > 0.2 && w.W.rain < 1)
  for (let i = 0; i < 200; i++) w.tick(0.25, P)
  assert.equal(w.W.kind, 'storm')
  assert.ok(w.W.rain > 0.99)
  assert.ok(w.W.lightning.id > 0)
  assert.ok(w.W.wet > 0.9)
  w.story(false)
  for (let i = 0; i < 120; i++) w.tick(0.25, P)
  assert.equal(w.W.storyStorm, false)
  assert.equal(w.W.rain, 0)
  assert.ok(w.W.wet > 0 && w.W.wet < 1) // 雨停後慢慢乾
})

test('陰雨不會讓夜晚更黑：白天照常變暗，深夜的環境光和曝光不低於晴夜', async () => {
  const { createWeatherLook } = await import('./weather.mjs')
  class Color { copy() { return this } lerp() { return this } setHex() { return this } set() { return this } }
  const run = (cloud, dark) => {
    const sun = { intensity: 1, color: new Color() }, hemi = { intensity: 1, color: new Color() }, renderer = { toneMappingExposure: 1 }
    createWeatherLook({ Color }, { renderer, sun, hemi, fog: { density: 1, color: new Color() }, horizon: new Color() }).apply({ cloud, rain: cloud, fog: 0, flash: 0 }, dark)
    return [sun.intensity, hemi.intensity, renderer.toneMappingExposure]
  }
  const day = run(1, 0), night = run(1, 1), clear = run(0.12, 1)
  assert.ok(day[0] < 0.25 && day[1] < 0.8 && day[2] < 0.85)
  assert.ok(night[0] > 0.8 && night[1] > clear[1] * 1.2 && night[2] > clear[2])
})
