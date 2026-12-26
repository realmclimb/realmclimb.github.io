"""T42 假中繼壓力測試。環境同 mp_test.py，另需 Linux、psutil。
THREE=... WS_PATH=... python3 map/dev/test/mp/avatar_test.py /tmp/t42
"""

import base64, json, os, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
import psutil
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "smoke"))
import smoke

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/t42")
OUT.mkdir(parents=True, exist_ok=True)
PORT = int(os.getenv("MPPORT", "18842"))
URL = f"ws://127.0.0.1:{PORT}/room/realmclimb-08"
bots = []
errors = []
files = smoke.scripts()


def start(b, port):
    p = b.new_page(viewport={"width": 960, "height": 540})
    p.on("pageerror", lambda e: errors.append(e.stack))

    def console(m):
        if m.type == "error" or m.text.startswith("[mp]"):
            print(m.text[:500])
        if m.type == "error":
            errors.append(m.text[:300])

    p.on("console", console)
    for src in files:
        p.route(
            src,
            lambda r: r.fulfill(
                path=files[r.request.url], content_type="application/javascript"
            ),
        )
    p.route(
        "**/test/fake-supabase/client.js",
        lambda r: r.fulfill(
            path=str(HERE / "fake_client.js"), content_type="application/javascript"
        ),
    )
    p.route(
        "https://fonts.googleapis.com/**",
        lambda r: r.fulfill(body="", content_type="text/css"),
    )
    p.add_init_script(
        """localStorage.setItem('rc_name','觀測員');localStorage.setItem('rc_look',btoa('{"sex":"m"}'))"""
    )
    p.goto(
        f"http://127.0.0.1:{port}/map/index.html?go&q=low&mp=1&relay={URL}&sbfake=http://127.0.0.1:{PORT}&nopos",
        wait_until="domcontentloaded",
    )
    p.wait_for_function(
        """
() => {
  const d = window.__dbg
  if (!d) return false
  d.manual(true)
  return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady && window.RCMP?.connected
}
""",
        polling=100,
        timeout=180000,
    )
    p.evaluate("""
() => {
  const d = __dbg,
    R = d.renderer
  window.peers = () =>
    Array.from(RCMP.remotes.values()).sort((a, b) => Number(a.name) - Number(b.name))
  d.teleport(470, 254)
  d.cam.yaw = 0
  d.cam.pitch = 0.37
  d.cam.dist = 10
  R.setPixelRatio(1)
  R.setSize(960, 540, false)
  window.draw = R.render.bind(R)
  R.render = () => {}
  d.frame(45)
  window.sync = () => {
    const gl = R.getContext()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  }
  window.show = () => {
    draw(__mpHost.scene, __mpHost.camera)
    sync()
    return [R.info.render.calls, R.info.render.triangles]
  }
}
""")
    return p


def look(i):
    return base64.b64encode(
        json.dumps(
            dict(
                sex="mf"[i % 2],
                hair=i // 2 % 3,
                hairColorP=(i * 3) % 10,
                skin=i % 8,
                face=i % 4,
                shoulder=0.94 + i % 4 * 0.04,
                height=0.92 + i % 5 * 0.04,
            )
        ).encode()
    ).decode()


def send(bot, **data):
    bot.stdin.write(json.dumps(data) + "\n")
    bot.stdin.flush()


def place(p, n, spread):
    while len(bots) < n:
        i = len(bots)
        bots.append(
            subprocess.Popen(
                ["node", str(HERE / "bot.mjs"), URL, str(i + 1), look(i)],
                stdin=subprocess.PIPE,
                stdout=subprocess.DEVNULL,
                text=True,
            )
        )
        time.sleep(0.09)
    xy = []
    for i in range(n):
        x = (i % 6 - 2.5) * 1.27 + (0.28 if i // 6 % 2 else -0.28)
        y = i // 6 * 1.55 - 2.15
        if spread and i % 3:
            y = (43 if i % 3 == 1 else 92) + i // 3 * 3
            x = (i // 3 - 3) * y * 0.15
        xy.append([470 + x, 254 + y])
    states = p.evaluate(
        """
(xy) =>
  xy.map(([x, y], i) => {
    const g = __mpHost.walkTop
    return [x, y, g(x, y, g(x, y, -99) + 0.4), 0, 'Idle', i * 0.1, 1, 0, 0]
  })
""",
        xy,
    )
    for bot, s in zip(bots, states):
        send(bot, s=s)
    p.wait_for_function(
        """
(xy) => {
  __dbg.frame()
  return (
    peers().length === xy.length &&
    peers().every(
      (r, i) =>
        r.cc &&
        r.sword &&
        r.cc.hairObj &&
        r.cc.size === r.size &&
        Math.hypot(r.x - xy[i][0], r.y - xy[i][1]) < 0.01,
    )
  )
}
""",
        arg=xy,
        polling=150,
        timeout=180000,
    )
    print("就緒", n, spread)
    p.evaluate("""
() => {
  const a = peers(),
    x = a[0],
    y = a[6],
    b = x.cc,
    c = y.cc
  if (
    !a.every(
      (r, i) =>
        r.sex === 'mf'[i % 2] &&
        r.cc.look.hairColorP === (i * 3) % 10 &&
        r.cc.look.skin === i % 8 &&
        Math.abs(r.root.scale.x - (0.92 + (i % 5) * 0.04)) < 0.001 &&
        r.cc.face.value.image.width === r.size &&
        r.cc.size ===
          [512, 256, 64][
            +(Math.hypot(r.x - __dbg.P.X, r.y - __dbg.P.Y) >= 35) +
              +(Math.hypot(r.x - __dbg.P.X, r.y - __dbg.P.Y) >= 80)
          ],
    )
  )
    throw Error('外觀或距離錯誤')
  if (
    b.sk.material.map !== c.sk.material.map ||
    b.sk.geometry.index !== c.sk.geometry.index ||
    b.hairObj.geometry.attributes.position !== c.hairObj.geometry.attributes.position ||
    x.cur.getClip() !== y.cur.getClip() ||
    x.sword.children[0].geometry !== y.sword.children[0].geometry ||
    x.sword.children[0].material !== y.sword.children[0].material ||
    x.sword.children[0].material === __mpHost.CB.sword.children[0].material
  )
    throw Error('原型未共用')
  if (
    b.sk.skeleton === c.sk.skeleton ||
    b.sk.skeleton.bones[0] === c.sk.skeleton.bones[0] ||
    x.mix === y.mix ||
    b.sk.geometry.attributes.position === c.sk.geometry.attributes.position ||
    b.face.value === c.face.value ||
    b.hairObj.geometry.attributes.color.array[0] === c.hairObj.geometry.attributes.color.array[0]
  )
    throw Error('玩家資料未獨立')
}
""")


def memory(cdp):
    cdp.send("HeapProfiler.collectGarbage")
    heap = cdp.send("Runtime.getHeapUsage")
    pss = 0
    for pr in psutil.Process().children(recursive=True):
        try:
            if pr.name() in ("chromium", "chrome"):
                pss += pr.memory_full_info().pss
        except psutil.NoSuchProcess:
            pass
    return [
        round(v / 2**20, 2)
        for v in [pss, heap["usedSize"], heap.get("backingStorageSize", 0)]
    ]


def measure(p, cdp, name):
    p.evaluate("()=>{__dbg.frame(6);show()}")
    data = p.evaluate("""
() => {
  const a = peers(),
    d = __dbg
  const near = a.filter((r) => r.cc.size === 512).length,
    mid = a.filter((r) => r.cc.size === 256).length
  const privateBytes = a.reduce((s, r) => {
    const c = r.cc,
      g = c.sk.geometry.attributes
    return (
      s +
      g.position.array.byteLength +
      g.normal.array.byteLength +
      c.hairObj.geometry.attributes.color.array.byteLength +
      c.size * c.size * 4
    )
  }, 0)
  const before = show()
  for (const r of a) r.g.visible = false
  const hidden = show()
  for (const r of a) r.g.visible = true
  return { near, mid, far: a.length - near - mid, privateBytes, before, hidden }
}
""")
    data["mem"] = memory(cdp)
    print(name, data)
    pic = p.evaluate("""
() => {
  show()
  return __dbg.renderer.domElement.toDataURL('image/jpeg', 0.93).split(',')[1]
}
""")
    (OUT / (name + ".jpg")).write_bytes(base64.b64decode(pic))
    data["times"] = p.evaluate(
        """
(n) => {
  const d = __dbg,
    ts = [],
    cpu = []
  for (let i = 0; i < 120; i++) {
    const t = performance.now()
    d.frame()
    cpu.push(performance.now() - t)
  }
  for (let i = 0; i < n; i++) {
    const t = performance.now()
    d.frame()
    show()
    ts.push(performance.now() - t)
  }
  return [cpu, ts]
}
""",
        int(os.getenv("SAMPLES", "5")),
    )
    print(name, data["times"][1])
    (OUT / (name + ".json")).write_text(json.dumps(data))


def main():
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(smoke.Local, directory=str(smoke.ROOT))
    ) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        b = pw.chromium.launch(
            executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
        )
        p = start(b, hs.server_port)
        cdp = p.context.new_cdp_session(p)
        print("地圖就緒")
        measure(p, cdp, "base")
        for n in [12, 23]:
            for spread in [False, True]:
                place(p, n, spread)
                measure(p, cdp, str(n) + ("_spread" if spread else "_near"))
        # 換裝、跨界和離線，確認持有同一髮型的另一人不受影響。
        p.evaluate("""
() => {
  const c = peers()[6].cc
  window.kept = c
  window.tint = c.hairObj.geometry.attributes.color.array.slice()
}
""")
        send(bots[0], k=look(3), s=[470, 255, 0, 0, "MH_RUN", 0, 1, 0, 0])
        p.wait_for_function(
            """
() => {
  __dbg.frame()
  const r = peers()[0]
  return r.sex === 'f' && r.cur?.getClip().name === 'MH_RUN' && r.cc?.size === 512
}
""",
            polling=150,
        )
        send(bots[0], s=[470, 410, 0, 0, "Idle", 0, 1, 0, 0])
        p.wait_for_function(
            """
() => {
  __dbg.frame()
  return !peers()[0].g.visible && !peers()[0].cc
}
""",
            polling=200,
        )
        send(bots[0], k=look(0), s=[470, 255, 0, 0, "Idle", 0, 1, 0, 0])
        p.wait_for_function(
            """
() => {
  __dbg.frame()
  const r = peers()[0]
  return r.g.visible && r.cc?.size === 512 && r.sex === 'm'
}
""",
            polling=150,
        )
        bots[0].terminate()
        p.wait_for_function("()=>peers().length===22")
        assert p.evaluate("""
() => {
  __dbg.frame()
  show()
  return (
    peers()[5].cc === kept &&
    kept.hairObj.geometry.attributes.color.array.every((v, i) => v === tint[i])
  )
}
""")
        for bot in bots[1:]:
            bot.terminate()
        p.wait_for_function("()=>!peers().length")
        p.evaluate("()=>{delete window.kept;delete window.tint;__dbg.frame();show()}")
        print("全員離線", memory(cdp))
        print("錯誤", errors)
        assert not errors
        b.close()


if __name__ == "__main__":
    srv = subprocess.Popen(
        ["node", str(HERE / "fake_server.mjs"), str(PORT)],
        stdout=open(OUT / "server.log", "w"),
    )
    try:
        main()
    finally:
        for bot in bots:
            bot.terminate()
        srv.terminate()
