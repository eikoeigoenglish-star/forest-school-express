"""【Slim】リファクタ・減量のブラウザ確認：音声の置き場所を変えても、アプリが解決する URL で全音声が届き・デコードでき・再生できること
  （話しかけて再生する確認は qa_demure_browser.py only=train|ship|newyear：v5 以降の音声 Rin_2100_u038・最初の 99 本の 01_rin_newyear）
Usage: python3 -I tests/qa/qa_slim_browser.py <base_url> <out_dir> [vp=pc|sp] [chrome=/usr/bin/google-chrome]
  1. index.html を開き、アプリの VoiceCatalog（manifest の file から URL を作る）で全 voiceId の URL を作って取得（HTTP 200・中身の sha256 が manifest と一致）
  2. 全音声を AudioContext でデコード（長さ > 0）
  3. runtime error・unhandled rejection・同一オリジンの 404 = 0
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

BASE = sys.argv[1].rstrip('/')
OUT = sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
VP = OPT.get('vp', 'pc')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
os.makedirs(OUT, exist_ok=True)
VIEW = {'pc': dict(viewport={'width': 1440, 'height': 900}), 'sp': dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)}[VP]
CHECKS = []


def expect(tag, ok, msg, data=None):
    CHECKS.append({'tag': tag, 'ok': bool(ok), 'msg': msg, 'data': data})
    print(('ok  ' if ok else 'FAIL'), tag, msg, '' if ok else json.dumps(data, ensure_ascii=False)[:600], flush=True)


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
        ctx = await browser.new_context(**VIEW)
        pg = await ctx.new_page()
        errors, rejections, bad = [], [], []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: rejections.append(m.text) if m.type == 'error' and 'Unhandled' in m.text else None)
        pg.on('response', lambda r: bad.append(f'{r.status} {r.url}') if r.status >= 400 and r.url.startswith(BASE) else None)
        tag = f'slim-{VP}'
        await pg.goto(f'{BASE}/index.html?debug=1&date=2027-01-05', wait_until='load')
        await pg.wait_for_function('window.DHT && DHT.debug', timeout=60000)
        print('loaded', flush=True)
        # 1・2：全音声
        r = await pg.evaluate("""async () => {
          const { VoiceCatalog, VOICE_MANIFEST_URL } = await import('./js/audio/voicecatalog.js');
          const man = await (await fetch(VOICE_MANIFEST_URL)).json();
          const cat = new VoiceCatalog(man, { baseUrl: new URL(VOICE_MANIFEST_URL, location.href).href });
          const ac = new (window.AudioContext || window.webkitAudioContext)();
          const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
          const out = { n: 0, ok: 0, bad: [], dirs: {}, minSec: 1e9 };
          const one = async ([id, e]) => {
            out.n++;
            const url = cat.urlFor(id);
            const dir = new URL(url).pathname.split('/').slice(-2, -1)[0];
            out.dirs[dir] = (out.dirs[dir] || 0) + 1;
            const res = await fetch(url);
            if (res.status !== 200) { out.bad.push([id, res.status, url]); return; }
            const buf = await res.arrayBuffer();
            const h = hex(await crypto.subtle.digest('SHA-256', buf));
            if (h !== e.sha256) { out.bad.push([id, 'sha', url]); return; }
            const a = await ac.decodeAudioData(buf.slice(0));
            if (!(a.duration > 0)) { out.bad.push([id, 'decode', url]); return; }
            out.minSec = Math.min(out.minSec, a.duration);
            out.ok++;
          };
          const all = Object.entries(man);
          for (let i = 0; i < all.length; i += 8) await Promise.all(all.slice(i, i + 8).map(one)); // 8 本ずつ並列
          return out;
        }""")
        # 【YearEnd】+ 年末の限定会話 27 本（旧：419）
        expect(tag, r['n'] == 419 + 27 and r['ok'] == r['n'] and not r['bad'], f"全音声 {r['ok']}/{r['n']}：アプリが作る URL で取得（200）・sha256 一致・デコード可（最短 {r['minSec']:.2f} 秒）", r)
        expect(tag, sorted(r['dirs']) == sorted(['Rin', 'C', 'S', 'H', 'Y', 'A', 'D', 'Sy', 'M']), '音声の URL は人物ごとのフォルダ 9 つだけ', r['dirs'])
        await pg.screenshot(path=f'{OUT}/{tag}_map.png')
        expect(tag, not errors and not rejections and not bad, 'runtime error・unhandled rejection・同一オリジンの 404 = 0', {'errors': errors, 'rejections': rejections, 'bad': bad[:20]})
        await browser.close()
    json.dump({'checks': CHECKS, 'failures': [c for c in CHECKS if not c['ok']]}, open(f'{OUT}/qa_slim_{VP}.json', 'w'), ensure_ascii=False, indent=1)
    print('done', sum(c['ok'] for c in CHECKS), '/', len(CHECKS))

asyncio.run(main())
