"""把正式站 229604cf 的片段、片段校時與播放器放回同一套戰鬥舞台。"""

from pathlib import Path
import sys

cwd = Path.cwd()
dest = Path(sys.argv[1]).resolve()
p = cwd / "map/dev/test/mob/stage.mjs"
old = dest / "old/map"
s = p.read_text()


def sub(a, b):
    global s
    assert s.count(a) == 1, a
    s = s.replace(a, b)


sub(
    "const text = (p) =>",
    f"""const old='{old}/'
const text = (p) => /^c\\/(deer|ibex)/.test(p)?readFileSync(old+p,'utf8'):""",
)
sub(
    "cut(page, \"if(sp==='deer')",
    "cut(readFileSync(old+'index.html','utf8'), \"if(sp==='deer')",
)
sub(
    "import('../../animation/' + n + '.mjs')",
    "import((['motion_v2','deer','curve'].includes(n)?old+'dev/animation/':'"
    + str(cwd)
    + "/map/dev/animation/')+n+'.mjs')",
)
sub("new URL(p, import.meta.url)", f"new URL(p,'{p.as_uri()}')")
sub("createRequire(import.meta.url)", f"createRequire('{p.as_uri()}')")
(dest / "retro.mjs").write_text(s)
