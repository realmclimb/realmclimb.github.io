"""從 map/ 執行 python3 dev/test/game/music20.py。只讀本機工作樹和本機 Git 物件。"""
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
import json, subprocess, threading, shutil, re, math
from playwright.sync_api import sync_playwright

def read(file):
    if Path(file).is_file():
        return Path(file).read_bytes()
    return subprocess.check_output(['git','--no-lazy-fetch','show',':map/'+file])

class Local(BaseHTTPRequestHandler):
    def log_message(self,*args): print(self.path) if '404' in str(args) else None
    def do_GET(self):
        key = self.path.split('?')[0]
        if key == '/favicon.ico':
            self.send_response(204)
            return self.end_headers()
        if key == '/map/':
            data, kind = b'<button id="bMus"></button>', 'text/html'
        elif key == '/assets/audio/audio-index.json':
            idx = json.loads(subprocess.check_output(['git','--no-lazy-fetch','show',':assets/audio/audio-index.json']))
            idx['sprites'] = {}
            data, kind = json.dumps(idx).encode(), 'application/json'
        elif key in allowed:
            data = read(key[5:])
            kind = 'audio/mpeg' if key.endswith('.mp3') else 'text/javascript'
        else:
            return self.send_error(404)
        pos = int(self.headers['Range'].split('=')[1].split('-')[0]) if 'Range' in self.headers else 0
        self.send_response(206 if 'Range' in self.headers else 200)
        if 'Range' in self.headers:
            self.send_header('Content-Range',f'bytes {pos}-{len(data)-1}/{len(data)}')
        self.send_header('Accept-Ranges','bytes')
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(data)-pos))
        self.end_headers()
        try: self.wfile.write(data[pos:])
        except (BrokenPipeError,ConnectionResetError): pass

allowed = {'/map/'+f for f in subprocess.check_output(['git','ls-files','bgm']).decode().splitlines()}
allowed.update('/map/dev/game/'+m+'.mjs' for m in ['audio','cues','music_loop'])
def loudness():
    # 用正式實例的增益表換算輸出。回霧只讀登記，不送入播放器。
    src = read('dev/game/audio.mjs').decode()
    html = read('index.html').decode()
    gains = {f: float(g)*.32 for f,g in re.findall(r"file: '~/bgm/([^']+)', gain: ([.0-9]+)",src)}
    gains['title_theme_full.mp3'] = float(re.search(r'const titleLevel=([.0-9]+)',html)[1])
    assert len(gains)==19 and '/map/bgm/layer1_mist_boss_full.mp3' in allowed
    levels=[]
    for name,gain in gains.items():
        if name.startswith('layer1_mist_boss'): continue
        run=subprocess.run(['ffmpeg','-hide_banner','-i','pipe:','-af','ebur128=framelog=verbose','-f','null','-'],
                           input=read('bgm/'+name),capture_output=True,check=True)
        level=float(re.findall(r'I:\s+([-0-9.]+) LUFS',run.stderr.decode())[-1])
        levels.append(level+20*math.log10(gain))
    print('LUFS',min(levels),max(levels))
    assert len(levels)==18 and max(levels)-min(levels)<=2

server=ThreadingHTTPServer(('127.0.0.1',0), Local)
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio'])
    page=browser.new_page()
    page.on('console',lambda m:print(m.text,flush=True))
    page.goto(f'http://127.0.0.1:{server.server_port}/map/')
    html=read('index.html').decode()
    def chunk(a,b):
        return html[html.index(a):html.index(b,html.index(a))]
    # 使用頁面本身的標題播放器，跳到尾段，等實際交接完成。
    page.add_script_tag(content="const rcVersioned=f=>f;"+chunk('let titleAudio=', 'const loadingPicture')+
        chunk('document.body.appendChild(titleAudio)', 'const titleToggle=')+
        chunk('function fadeTitleMusic(', '{const iv=setInterval(')+
        "document.querySelector('button').onclick=openTitleSong")
    page.click('button')
    page.wait_for_function('titleAudio.currentTime>0')
    page.evaluate('window.first=titleAudio;titleAudio.currentTime=153.8')
    page.wait_for_function('titleAudio!==first')
    end, pos, level = page.evaluate('[first.currentTime,titleAudio.currentTime,titleAudio.volume]')
    print('title',end,pos,level,flush=True)
    assert 2 <= pos <= 4 and end < 157.5 and level > 0
    page.evaluate('fadeTitleMusic(2.4)')
    page.wait_for_function('titleAudio.paused')
    page.evaluate(Path('dev/test/game/music20.js').read_text())
    browser.close()
server.shutdown()
loudness()
