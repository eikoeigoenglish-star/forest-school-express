"""Phase 4F-9 QA 補助：Journey Progress の再生途中の画面を撮る（swiftshader では撮影に時間がかかり、普通に撮ると終了後になるため）。
Usage: python3 tests/qa/qa_phase4f9_today_frames.py <after_url> <out_dir>
再生中に vehicles.update を dt = 0 で呼ぶよう一時的に包んで止め（QA だけ。production code は変えない）、
Today の数字・vehicles.liveKm を記録して撮影 → 包みを外して再生を続け、終了時の数字も撮る。"""
import asyncio, sys, json, os
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1], sys.argv[2]
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles && window.DHT.vehicles.plan"

async def main():
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
        for name, a, z in [('train_5_15', 5, 15), ('ship_1400_1415', 1400, 1415)]:
            pg = await b.new_page(viewport={'width': 1440, 'height': 1010})
            await pg.goto(f'{BASE}/index.html?date=2027-01-01&km={z}&prev={a}&timeMode=day', wait_until='load')
            await pg.wait_for_function(READY, timeout=300000)
            await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=120000)
            await pg.wait_for_timeout(1500)
            shots = []
            for frac in (0.3, 0.6):
                await pg.evaluate("""() => { const V = window.DHT.vehicles; if (!V.__orig) V.__orig = V.update.bind(V); V.update = V.__orig; }""")
                if frac == 0.3:
                    await pg.click('#dht-progress [data-act=replay]')
                target = a + (z - a) * frac
                await pg.wait_for_function(f"window.DHT.vehicles.playing && window.DHT.vehicles.liveKm >= {target}", timeout=60000, polling='raf')
                await pg.evaluate("""() => { const V = window.DHT.vehicles; V.update = (c, dt, ...r) => V.__orig(c, 0, ...r); }""")
                await pg.wait_for_timeout(600)
                st = await pg.evaluate("({ text: document.querySelector('#dht-progress .dht-hud__today b').textContent, live: window.DHT.vehicles.liveKm, playing: window.DHT.vehicles.playing })")
                f = f'{OUT}/today_{name}_frozen_{int(frac * 100)}.png'
                await pg.locator('#dht-progress').screenshot(path=f)
                shots.append({**st, 'file': os.path.basename(f)})
            await pg.evaluate("() => { const V = window.DHT.vehicles; V.update = V.__orig; }")
            await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=60000)
            await pg.wait_for_timeout(500)
            end = await pg.evaluate("document.querySelector('#dht-progress .dht-hud__today b').textContent")
            await pg.locator('#dht-progress').screenshot(path=f'{OUT}/today_{name}_final.png')
            res[name] = {'frozen': shots, 'final': end}
            print(name, res[name], flush=True)
            await pg.close()
        await b.close()
    json.dump(res, open(f'{OUT}/today_frames.json', 'w'), ensure_ascii=False, indent=1)

asyncio.run(main())
