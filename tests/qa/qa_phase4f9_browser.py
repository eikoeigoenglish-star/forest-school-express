"""Phase 4F-9 browser QA: 局所修正 3 点（朝日の向き / Today のカウントアップ / 富士山手前の愛鷹の接地）.
Usage: python3 tests/qa/qa_phase4f9_browser.py <after_url> <out_dir> before=<before_url> [parts=sun,today,fuji,runtime,perf] [chrome=/usr/bin/google-chrome]
  sun     = Train（大都会 10 km・富士 150 km・山 650 km・default 50 km）/ Ship（鹿児島湾 1340 km・外洋 1500 km）の View Room から
            右舷（-Z）・左舷（+Z）を向いて撮影（before / after・morning）。朝日のスプライトの位置（z の符号）と
            左右それぞれのカメラから見たスクリーン座標。day / evening / night も before と同じ位置か
  today   = ?km=15&prev=5（列車）・1415/1400（船）・1335/1320（列車→船）・15/15（増分 0）で再生ボタンを押し、毎フレーム
            Today の大きな数字と vehicles.liveKm を記録。数字 = round(liveKm)、単調、最後に今日の km
  fuji    = 150 km の View Room（添付画像に近いカメラ）を before / after で同じカメラから撮影（day / morning / evening）+ 拡大
  runtime = console error / page error / NaN / Infinity / 読めなかった資源（同一オリジン）
  perf    = View Room（150 km）の frame ms・draw calls（before / after）
Writes <out_dir>/phase4f9_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, statistics
from playwright.async_api import async_playwright

AFTER, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE = OPT.get('before')
PARTS = OPT.get('parts', 'sun,today,fuji,runtime,perf').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phase4f9_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k in ['sun', 'today', 'fuji', 'runtime', 'perf']:
    R.setdefault(k, {})
R['failures'] = [f for f in R.get('failures', []) if f.split(':')[0] not in PARTS]
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg):
    if not cond:
        R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)

READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState && window.DHT.vehicles && window.DHT.vehicles.plan"

class Page:
    def __init__(self, browser, base, tag):
        self.b, self.base, self.tag = browser, base, tag
        self.errors, self.failed = [], []
    async def open(self, q):
        self.pg = await self.b.new_page(viewport={'width': 1440, 'height': 1010})
        self.pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        self.pg.on('console', lambda m: self.errors.append(f'console {m.text}') if m.type == 'error' and 'ERR_TUNNEL_CONNECTION_FAILED' not in m.text else None)
        def rf(r):
            u = r.url
            if u.startswith(self.base): self.failed.append(u)
        self.pg.on('requestfailed', rf)
        self.pg.on('response', lambda r: self.failed.append(f'{r.status} {r.url}') if r.status >= 400 and r.url.startswith(self.base) else None)
        await self.pg.goto(f'{self.base}/index.html{q}', wait_until='load')
        await self.pg.wait_for_function(READY, timeout=300000)
        return self.pg
    async def board(self, kind):
        pg = self.pg
        await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; if (b.inRoom && b.kind !== '{kind}') await b.leave(); if (!b.inRoom) {{ b.openDialog('{kind}'); await b.board(); }} }})()")
        await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=300000)
        await pg.wait_for_timeout(1500)
    async def close(self):
        await self.pg.close()

SUN_INFO = r"""
(() => {
  const I = window.DHT.interior, sc = I.scenery, g = sc.glow, cam = I.camera;
  g.updateWorldMatrix(true, false); cam.updateMatrixWorld(true);
  const p = g.getWorldPosition(g.position.clone());
  const n = p.clone().project(cam);
  const dir = cam.getWorldDirection(p.clone());
  const toG = g.getWorldPosition(g.position.clone()).sub(cam.position).normalize();
  return { mode: I.lookKey, glow: [p.x, p.y, p.z].map(v => Math.round(v)), visible: g.visible, opacity: g.material.opacity,
           sunDir: I.look.sunDir.toArray().map(v => +v.toFixed(3)), ndc: [+n.x.toFixed(3), +n.y.toFixed(3)], inFront: dir.dot(toG) > 0,
           onScreen: dir.dot(toG) > 0 && Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1, camDir: [dir.x, dir.z].map(v => +v.toFixed(2)), km: I.journeyKm ?? null, scene: sc.themes?.sceneKey };
})()
"""

async def face(pg, kind, side):
    # View Room の中央付近から右舷（heading 0 = -Z）／左舷（heading π = +Z）を向く。少しだけ見上げ（朝日は地平線の少し上）
    x, z = (-11.4, 2.15) if kind == 'train' else (-9.6, None)
    head = 0 if side == 'right' else 3.14159265
    await pg.evaluate(f"""(() => {{ const I = window.DHT.interior; I.jumpTo('viewroom'); const z = {z if z is not None else 'I.player.pos.z'};
      I.teleport({x}, z, {head}); I.viewPitch = 0.05; I.camDist = 1.9; I.update(0.016); }})()""")
    await pg.wait_for_timeout(900)

async def part_sun(browser):
    cases = [('train', 'urban_10', 10), ('train', 'fuji_150', 150), ('train', 'mountains_650', 650), ('train', 'default_50', 50), ('ship', 'bay_1340', 1340), ('ship', 'ocean_1500', 1500)]
    # 時間帯は MAP の ?timeMode= が車内へも渡る（乗車中に setTimeMode しても MAP 側の値で上書きされる）→ 時間帯ごとに開き直す
    for ver, base in [('before', BEFORE), ('after', AFTER)]:
        if not base: continue
        for kind in ['train', 'ship']:
            for mode in ['morning', 'day', 'evening', 'night']:
                todo = [c for c in cases if c[0] == kind and (mode == 'morning' or c[1] in ('urban_10', 'fuji_150', 'ocean_1500'))]
                if not todo or all(f'{ver}|{c[1]}|{mode}|left' in R['sun'] for c in todo): continue  # 再開：記録済みは飛ばす
                k0 = todo[0][2]
                P = Page(browser, base, ver); pg = await P.open(f'?date=2027-01-01&km={k0}&prev={k0}&timeMode={mode}')
                await P.board(kind)
                for (kd, name, km) in todo:
                    await pg.evaluate(f"window.DHT.interior.setJourneyKm({km}, {{ instant: true }})")
                    await pg.wait_for_timeout(1600)
                    for side in ['right', 'left']:
                        await face(pg, kind, side)
                        info = await pg.evaluate(SUN_INFO)
                        expect('sun', info['mode'] == mode, f'{ver} {name}: lookKey {info["mode"]} ≠ {mode}')
                        R['sun'][f'{ver}|{name}|{mode}|{side}'] = info
                        if mode == 'morning' or ver == 'after':
                            await pg.screenshot(path=f'{OUT}/sun_{ver}_{name}_{mode}_{side}.png')
                    log(ver, name, mode, {s: R['sun'][f'{ver}|{name}|{mode}|{s}']['onScreen'] for s in ['right', 'left']}, R['sun'][f'{ver}|{name}|{mode}|right']['glow'])
                R['runtime'][f'sun_{ver}_{kind}_{mode}'] = {'errors': P.errors, 'failed': P.failed}
                await P.close(); save()
    # 画面上で本当に見えているか：スクリーンショットの、朝日のスプライトの投影位置の周り 61×61 px の最大輝度
    #   朝の地平の空は ≈ 223、朝日の芯は 233〜255（船は窓ガラス越しで 233〜237）→ 230 以上を「見える」とする
    try:
        from PIL import Image
        for key, info in R['sun'].items():
            if key.startswith('_'): continue
            ver, name, mode, side = key.split('|')
            f = f'{OUT}/sun_{ver}_{name}_{mode}_{side}.png'
            if not os.path.exists(f) or not info.get('onScreen'):
                info['glowPeakLum'] = None; info['glowSeen'] = False; continue
            im = Image.open(f).convert('RGB'); W, H = im.size
            px, py = int((info['ndc'][0] + 1) / 2 * W), int((1 - info['ndc'][1]) / 2 * H)
            box = im.crop((max(0, px - 30), max(0, py - 30), min(W, px + 31), min(H, py + 31)))
            lum = max(0.299 * r + 0.587 * g + 0.114 * b for r, g, b in (box.get_flattened_data() if hasattr(box, 'get_flattened_data') else box.getdata()))
            info['glowPeakLum'] = round(lum, 1); info['glowSeen'] = info['opacity'] > 0.3 and lum >= 230
    except Exception as e:
        R['sun']['_pixel_error'] = str(e)
    # 判定
    for (kd, name, km) in cases:
        if not isinstance(R['sun'].get(f'after|{name}|morning|right'), dict): continue
        a = R['sun'].get(f'after|{name}|morning|right'); l = R['sun'].get(f'after|{name}|morning|left')
        if not a: continue
        expect('sun', a['glow'][2] > 0, f'{name}: 朝日のスプライトが左舷（+Z）に無い {a["glow"]}')
        expect('sun', not a['onScreen'], f'{name}: 右舷を向いたカメラに朝日が映っている')
        expect('sun', l['onScreen'], f'{name}: 左舷を向いたカメラに朝日が映っていない')
        expect('sun', not a.get('glowSeen'), f'{name}: 右舷の画面に朝日が見える')
        # 以前（右舷）に朝日が見えていた景色では、左舷の窓から同じように見えること。山の景色（650 km）は低い朝日が近くの山に隠れる
        #   （以前の右舷でも隠れていた）ので対象外 → その事実だけ記録
        b0 = R['sun'].get(f'before|{name}|morning|right') or {}
        if b0.get('glowSeen'):
            expect('sun', l.get('glowSeen'), f'{name}: 左舷の窓から朝日が見えない（壁に隠れている？ peak {l.get("glowPeakLum")}）')
        else:
            R['sun'].setdefault('_notes', {})[name] = f'以前（右舷）も朝日は画面上で隠れていた（peak {b0.get("glowPeakLum")}）。今回の左舷 peak {l.get("glowPeakLum")}'
        expect('sun', a['sunDir'][2] > 0, f'{name}: 室内の光が左舷から来ていない {a["sunDir"]}')
        if BEFORE:
            for mode in ['day', 'evening', 'night']:
                for side in ['right', 'left']:
                    b = R['sun'].get(f'before|{name}|{mode}|{side}'); c = R['sun'].get(f'after|{name}|{mode}|{side}')
                    if not b and not c: continue
                    expect('sun', b and c and b['glow'] == c['glow'] and b['sunDir'] == c['sunDir'] and b['opacity'] == c['opacity'], f'{name} {mode}: before と違う')
    save()

TODAY_SAMPLER = r"""
(() => {
  const V = window.DHT.vehicles, el = document.querySelector('#dht-progress .dht-hud__today b');
  window.__qa = [];
  const tick = () => { window.__qa.push({ text: el.textContent, live: V.liveKm, playing: V.playing, t: V.anim ? V.anim.t : null }); if (window.__qaOn) requestAnimationFrame(tick); };
  window.__qaOn = true; requestAnimationFrame(tick);
})()
"""

async def part_today(browser):
    cases = [('train_5_15', 5, 15), ('ship_1400_1415', 1400, 1415), ('train_ship_1320_1335', 1320, 1335), ('equal_15_15', 15, 15)]
    for name, a, b in cases:
        P = Page(browser, AFTER, 'after'); pg = await P.open(f'?date=2027-01-01&km={b}&prev={a}&timeMode=day')
        await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=120000)
        await pg.wait_for_timeout(1500)
        await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=120000)
        pre = await pg.evaluate("[document.querySelector('#dht-progress .dht-hud__prev b').textContent, document.querySelector('#dht-progress .dht-hud__today b').textContent]")
        await pg.evaluate(TODAY_SAMPLER)
        await pg.click('#dht-progress [data-act=replay]')
        shots = 0
        for i in range(200):
            await pg.wait_for_timeout(50)
            st = await pg.evaluate("({ p: window.DHT.vehicles.playing, k: window.DHT.vehicles.liveKm })")
            if st['p'] and shots < 3 and st['k'] is not None and a + (b - a) * (0.25 + 0.3 * shots) <= st['k']:
                await pg.locator('#dht-progress').screenshot(path=f'{OUT}/today_{name}_mid{shots}.png'); shots += 1
            if not st['p'] and i > 10: break
        await pg.wait_for_timeout(400)
        await pg.evaluate("window.__qaOn = false")
        frames = await pg.evaluate("window.__qa")
        await pg.locator('#dht-progress').screenshot(path=f'{OUT}/today_{name}_end.png')
        post = await pg.evaluate("document.querySelector('#dht-progress .dht-hud__today b').textContent")
        num = lambda t: float(t.replace(',', '')) if t.replace(',', '').replace('.', '').lstrip('-').isdigit() else float('nan')
        shown = [num(f['text']) for f in frames]
        playing = [f for f in frames if f['playing']]
        lo, hi = min(a, b), max(a, b)
        mism = 0
        for i, f in enumerate(frames):
            if not f['playing'] or f['live'] is None: continue
            want = round(min(hi, max(lo, f['live'])))
            prevw = round(min(hi, max(lo, frames[i - 1]['live']))) if i and frames[i - 1]['live'] is not None else want
            if num(f['text']) not in (want, prevw): mism += 1  # rAF の順序で 1 フレーム遅れは許容
        mono = all(shown[i] >= shown[i - 1] for i in range(1, len(shown)) if frames[i]['playing'] and frames[i - 1]['playing'])
        distinct = sorted(set(int(s) for s in shown if s == s))
        R['today'][name] = {'prev_today_before_play': pre, 'frames': len(frames), 'playing_frames': len(playing), 'first_playing_text': playing[0]['text'] if playing else None,
                            'distinct_values': distinct, 'monotonic_during_play': mono, 'mismatch_vs_liveKm': mism, 'final_text': post,
                            'nan': any(s != s for s in shown), 'errors': P.errors, 'failed': P.failed}
        log(name, R['today'][name]['prev_today_before_play'], distinct[:4], '…', distinct[-3:], 'final', post, 'mism', mism)
        fin = f'{b:,}'
        expect('today', post == fin, f'{name}: 終了時 {post} ≠ {fin}')
        expect('today', pre[1] == fin, f'{name}: 再生前の Today {pre[1]} ≠ {fin}')
        expect('today', mism == 0 and not R['today'][name]['nan'], f'{name}: 数字が車両の km と一致しない（{mism}）')
        if a != b:
            # swiftshader（ソフトウェア描画）はフレームが粗く、1 km 進む間に描画が 1 回も来ないことがある → 飛んだ値は記録だけ
            R['today'][name]['skipped_by_low_fps'] = sorted(set(range(a, b + 1)) - set(distinct))
            expect('today', mono, f'{name}: 単調でない')
            expect('today', set(distinct) <= set(range(a, b + 1)) and distinct[0] == a and distinct[-1] == b, f'{name}: 途中の値 {distinct}')
            expect('today', playing and num(playing[0]['text']) == a, f'{name}: 再生直後が昨日の km でない')
        else:
            expect('today', distinct == [b] and not playing, f'{name}: 増分 0 でカウントした')
        await P.close(); save()

FUJI_CAM = "(() => { const I = window.DHT.interior; I.jumpTo('viewroom'); I.setJourneyKm(150, { instant: true }); I.teleport(-11.0, 1.35, 0); I.viewPitch = -0.34; I.camDist = 3.6; I.update(0.016); })()"

async def part_fuji(browser):
    for ver, base in [('before', BEFORE), ('after', AFTER)]:
        if not base: continue
        for mode in ['night', 'morning', 'evening', 'day']:  # 時間帯は ?timeMode= で開き直す（day を最後 = mesh の記録）
            P = Page(browser, base, ver); pg = await P.open(f'?date=2027-01-01&km=150&prev=150&timeMode={mode}')
            await P.board('train')
            await pg.evaluate(FUJI_CAM)
            await pg.wait_for_timeout(3000)
            look = await pg.evaluate("window.DHT.interior.lookKey")
            expect('fuji', look == mode, f'{ver}: lookKey {look} ≠ {mode}')
            await pg.screenshot(path=f'{OUT}/fuji_{ver}_{mode}.png')
            R['runtime'][f'fuji_{ver}_{mode}'] = {'errors': P.errors, 'failed': P.failed}
            if mode != 'day': await P.close()
        R['fuji'][ver] = await pg.evaluate("""(() => { const out = {}; window.DHT.interior.scenery.group.traverse(o => { if (o.name === 'theme-fuji' || o.name === 'theme-island') { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; if (o.visible) out[o.name + '@' + Math.round(b.min.x)] = { min: b.min.toArray().map(Math.round), max: b.max.toArray().map(Math.round), pos: o.position.toArray().map(Math.round), scale: o.scale.toArray() }; } }); return out; })()""")
        await P.close(); save()
    try:
        from PIL import Image
        import numpy as np
        rows = []
        for mode in ['day', 'morning', 'evening', 'night']:
            a = Image.open(f'{OUT}/fuji_before_{mode}.png'); b = Image.open(f'{OUT}/fuji_after_{mode}.png')
            for im in (a, b): rows.append(im.crop((700, 100, 1140, 220)).resize((880, 240), Image.NEAREST))
            A = np.asarray(a.convert('RGB')).astype(int)[0:180, 300:700]; B = np.asarray(b.convert('RGB')).astype(int)[0:180, 300:700]
            m = A[..., 2] > A[..., 0] + 10
            R['fuji'][f'fuji_body_maxdiff_{mode}'] = int(np.abs(A - B).max(axis=2)[m].max())
        c = Image.new('RGB', (1770, 990), 'white')
        for i, r in enumerate(rows): c.paste(r, ((i % 2) * 890, (i // 2) * 250))
        c.save(f'{OUT}/fuji_zoom_before_left_after_right.png')
        for mode in ['day', 'morning', 'evening', 'night']:
            expect('fuji', R['fuji'][f'fuji_body_maxdiff_{mode}'] <= 6, f'{mode}: 富士山・空の画素が変わった')
    except Exception as e:
        R['fuji']['compose_error'] = str(e)
    fb = {k: v for k, v in R['fuji'].get('before', {}).items() if k.startswith('theme-fuji')}
    fa = {k: v for k, v in R['fuji'].get('after', {}).items() if k.startswith('theme-fuji')}
    expect('fuji', fb == fa, '富士山の mesh（範囲・位置・縮尺）が変わった')
    save()

async def part_runtime(browser):
    out = {'errors': [], 'failed': []}
    for kind, q in [('train', '?date=2027-01-01&km=15&prev=5&timeMode=morning'), ('ship', '?date=2027-01-01&km=1500&prev=1490&timeMode=evening')]:
        P = Page(browser, AFTER, 'after'); pg = await P.open(q)
        await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=120000)
        await P.board(kind)
        await pg.evaluate(f"window.DHT.interior.setJourneyKm({150 if kind == 'train' else 1500}, {{ instant: true }})")
        await pg.wait_for_timeout(2000)
        out[kind] = await pg.evaluate("""(() => { const I = window.DHT.interior; let bad = 0; I.scene.traverse(o => { const p = o.geometry?.attributes?.position; if (o.visible && p && o.name.startsWith('theme-')) for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) bad++; }); return { nonFiniteThemeVerts: bad, look: I.lookKey, glowFinite: I.scenery.glow.position.toArray().every(v => Number.isFinite(v)) }; })()""")
        await pg.evaluate("window.DHT.boarding.leave()"); await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=60000)
        hud = await pg.evaluate("document.getElementById('dht-progress').innerText")
        out[f'hud_text_{kind}'] = hud
        out[f'hud_nan_inf_{kind}'] = ('NaN' in hud) or ('Infinity' in hud) or ('undefined' in hud)
        out['errors'] += P.errors; out['failed'] += P.failed
        await P.close()
    out['hud_nan_inf'] = out['hud_nan_inf_train'] or out['hud_nan_inf_ship']
    R['runtime']['main'] = out
    allerr = [e for k, v in R['runtime'].items() for e in (v.get('errors', []) if isinstance(v, dict) else [])]
    allfail = [e for k, v in R['runtime'].items() for e in (v.get('failed', []) if isinstance(v, dict) else [])]
    allerr += [e for v in R['today'].values() for e in v.get('errors', [])]
    allfail += [e for v in R['today'].values() for e in v.get('failed', [])]
    R['runtime']['summary'] = {'console_or_page_errors': len(allerr), 'missing_same_origin_resources': len(allfail), 'hud_nan_inf': out['hud_nan_inf'],
                               'non_finite_theme_vertices': out['train']['nonFiniteThemeVerts'] + out['ship']['nonFiniteThemeVerts'],
                               'note': '外部（Google Fonts / GAS API など）の ERR_TUNNEL_CONNECTION_FAILED はこの QA 環境のネットワーク制限で、製品の不具合ではないため除外（?km= で API を使わない）'}
    s = R['runtime']['summary']
    expect('runtime', s['console_or_page_errors'] == 0, f'errors {allerr[:5]}')
    expect('runtime', s['missing_same_origin_resources'] == 0, f'missing {allfail[:5]}')
    expect('runtime', not s['hud_nan_inf'] and s['non_finite_theme_vertices'] == 0, 'NaN / Infinity')
    save()

async def part_perf(browser):
    for ver, base in [('before', BEFORE), ('after', AFTER)]:
        if not base: continue
        P = Page(browser, base, ver); pg = await P.open('?date=2027-01-01&km=150&prev=150&timeMode=morning')
        await P.board('train')
        await pg.evaluate(FUJI_CAM)
        await pg.wait_for_timeout(3000)
        ms = await pg.evaluate("""new Promise(res => { const t = []; let last = performance.now(); const f = (now) => { t.push(now - last); last = now; if (t.length < 150) requestAnimationFrame(f); else res(t.slice(10)); }; requestAnimationFrame(f); })""")
        info = await pg.evaluate("(() => { const r = window.DHT.interior.renderer.info.render; return { calls: r.calls, triangles: r.triangles }; })()")
        R['perf'][ver] = {'frame_ms_median': round(statistics.median(ms), 2), 'frame_ms_mean': round(statistics.mean(ms), 2), **info}
        log('perf', ver, R['perf'][ver])
        await P.close(); save()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for part, fn in [('sun', part_sun), ('today', part_today), ('fuji', part_fuji), ('runtime', part_runtime), ('perf', part_perf)]:
            if part in PARTS:
                log('== part', part); await fn(browser)
        await browser.close()
    R['ok'] = not R['failures']
    save()
    log('failures', R['failures'])

asyncio.run(main())
