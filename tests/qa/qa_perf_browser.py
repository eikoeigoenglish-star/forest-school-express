"""【Perf】描画負荷の軽減のブラウザ確認（PC 1440×900・スマートフォン 390×844 のエミュレーション。GPU のない環境なので fps・熱は測らない）
Usage: python3 -I tests/qa/qa_perf_browser.py <url> <out_dir> vp=pc|sp [tag=after] [date=2026-12-25]
  共通部分は tests/qa/qa_demure_browser.py の先頭（async def run の前まで）を読み込んで使う。
  ・住人のテクスチャの最大の大きさ（PC 2048 px・SP 1024 px）と、GPU に載るテクスチャの推定量（幅 × 高さ × 4 byte × ミップ 4/3）
  ・描画の回数：操作がないと 30 回 / 秒・操作で 60 回 / 秒（framePacer.target）
  ・描画解像度の上限（devicePixelRatio 2 の画面で 1.25。【Perf4】旧 1.5）
  ・【Perf2】車内の素材はすべて通常の深度・MAP の素材は対数の深度のまま
  ・【Perf4】既定（aa なし・pr 1.25・idle 3 秒・車内 45 回）。params=1 で &aa=1&pr=1.5&idle=10&fps=60（旧の既定）に戻せること
  ・リンさんの近くの見た目（スクリーンショット）・runtime error / 404 = 0
  旧版（変更前）にも同じスクリプトを当てて比べる（tag=before。framePacer がない版では fps の確認を飛ばす）
"""
import sys, os, json, time, asyncio

HERE = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(HERE, 'qa_demure_browser.py'), encoding='utf-8').read()
exec(compile(_src[:_src.index('async def run(browser, kind):')], 'qa_demure_browser.py', 'exec'))
TAG = OPT.get('tag', 'after')
PARAMS = OPT.get('params') == '1'  # 【Perf4】&aa=1&pr=1.5&idle=10&fps=60（旧の既定）を付けて、URL で戻せることを確かめる（旧【Perf3】：&aa=0&pr=1.25&idle=3&fps=45）
# 【Perf4】既定は⑤（aa なし・pr 1.25・idle 3 秒・車内 45 回）。params=1 は旧の既定
EXP = dict(aa=True, pr=1.5, idle=10, fps=60) if PARAMS else dict(aa=False, pr=1.25, idle=3, fps=45)
DATE = OPT.get('date', '2026-12-25')
PATH = f'{OUT}/perf_qa_results_{TAG}{"_params" if PARAMS else ""}_{VP}.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'data': {}, 'meta': {'base': BASE, 'vp': VP, 'tag': TAG, 'date': DATE, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False, default=str)[:600] if data is not None else ""}')
        log('  FAIL', tag, msg, json.dumps(data, ensure_ascii=False, default=str)[:900] if data is not None else '')
    else:
        log('  ok  ', tag, msg)
    save()

if VP == 'pc': VPS['pc'] = dict(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)  # Retina の PC と同じ devicePixelRatio 2

TEX = """(() => { const I = DHT.interior; const imgs = new Map(); const per = {};
  for (const [id, c] of Object.entries(I.characters || {})) {
    c.group.traverse((o) => { if (!o.isMesh) return; for (const m of [o.material].flat()) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
      const im = m && m[k] && m[k].image; if (!im || !im.width) continue; imgs.set(im, id); per[id] = Math.max(per[id] || 0, im.width, im.height); } });
  }
  let bytes = 0; for (const im of imgs.keys()) bytes += im.width * im.height * 4 * 4 / 3;
  const info = DHT.renderer.info;
  return { maxPx: per, images: imgs.size, gpuMB: Math.round(bytes / 1048576), tris: info.render.triangles, calls: info.render.calls, textures: info.memory.textures, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, pr: DHT.renderer.getPixelRatio() }; })()"""
LINDEPTH = """(() => { const R = DHT.renderer, I = DHT.interior; const bad = [], seen = new Set(); let ok = 0;
  I.scene.traverseVisible((o) => { for (const m of [o.material].flat()) { if (!m || seen.has(m)) continue; seen.add(m); const pr = R.properties.get(m).currentProgram;
    if (!pr) continue; if ((pr.cacheKey || '').includes('fse-linear-depth') || m.isRawShaderMaterial) ok++; else bad.push((o.name || '') + ':' + m.type); } });
  return { ok, nbad: bad.length, bad: bad.slice(0, 10) }; })()"""
MAPDEPTH = """(() => { const R = DHT.renderer; const seen = new Set(); let n = 0, lin = 0;
  DHT.scene.traverseVisible((o) => { for (const m of [o.material].flat()) { if (!m || seen.has(m)) continue; seen.add(m); const pr = R.properties.get(m).currentProgram; if (!pr) continue; n++; if ((pr.cacheKey || '').includes('fse-linear-depth') || m.userData.linearDepth) lin++; } });
  return { n, lin }; })()"""
PACER = "import('./js/framepacer.js').then((m) => ({ target: m.framePacer.target, idleMs: m.framePacer.idleMs, roomFps: m.framePacer.roomFps, inRoom: m.framePacer.inRoom })).catch(() => null)"

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        P = Page(browser, 'perf')
        await P.open(f'?date={DATE}&debug=1' + ('&aa=1&pr=1.5&idle=10&fps=60' if PARAMS else ''))
        pr = await P.ev("DHT.renderer.getPixelRatio()")
        R['data']['mapPixelRatio'] = pr
        aa = await P.ev("DHT.renderer.getContext().getContextAttributes().antialias")
        R['data']['antialias'] = aa
        if TAG == 'after':
            want = EXP['pr']
            expect('map', abs(pr - want) < 1e-6, f'描画解像度の上限：devicePixelRatio 2 の画面で {want}（【Perf4】既定 1.25。旧 1.5・1.75）', pr)
            expect('map', aa is EXP['aa'], f'【Perf4】antialias は {"入れる（?aa=1）" if PARAMS else "切る（既定）"}', aa)
            mp0 = await P.ev(PACER)
            expect('pacer', mp0 and mp0['idleMs'] == EXP['idle'] * 1000 and mp0['roomFps'] == EXP['fps'] and mp0['inRoom'] is False, f'【Perf3】framePacer の設定（idle {EXP["idle"]} 秒・車内 {EXP["fps"]} 回）', mp0)
        await P.board('train')
        await P.at('1200', 2000)
        ids = await P.ev("Object.keys(DHT.interior.characters || {})")
        await P.wait_models(ids, 180000)
        await P.pg.wait_for_timeout(3000)
        t = await P.ev(TEX)
        R['data']['train'] = t
        log('  train', json.dumps(t, ensure_ascii=False))
        if TAG == 'after':
            cap = 2048 if VP == 'pc' else 1024
            expect('train', ids and all(v <= cap for v in t['maxPx'].values()), f'住人のテクスチャは最大 {cap} px（リンさんを含む）', t['maxPx'])
            expect('train', 'rin' in t['maxPx'], 'リンさんが車内にいて、モデルを読み込んでいる（12/25）', ids)
        # 【Perf2】車内の素材はすべて通常の深度（シェーダーの先頭で対数の深度を取り消す）
        if TAG == 'after':
            ld = await P.ev(LINDEPTH)
            R['data']['linearDepth'] = ld
            expect('train', ld['ok'] > 0 and ld['nbad'] == 0, '【Perf2】車内で描いた素材はすべて通常の深度（program の key に fse-linear-depth）', ld)
        # リンさんの近く（話しかける距離）の見た目
        if 'rin' in ids:
            n = await P.ev(NEAR, 'rin')
            await P.pg.wait_for_timeout(2500)
            await P.ev("(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = 'hidden'; })()")
            await P.pg.screenshot(path=f'{OUT}/perf-{TAG}-{VP}_rin.png', timeout=180000)
            R['data']['rinNear'] = n
        # 描画の回数（framePacer のある版だけ）
        if TAG == 'after':
            pc = await P.ev(PACER)
            expect('pacer', pc is not None, 'js/framepacer.js を読み込める', pc)
            await P.pg.mouse.move(400, 400) if VP == 'pc' else await P.pg.touchscreen.tap(195, 300)
            await P.pg.wait_for_timeout(300)
            a = await P.ev(PACER)
            expect('pacer', a and a['target'] == EXP['fps'] and a['inRoom'] is True, f'操作の直後は {EXP["fps"]} 回 / 秒（車内）', a)
            await P.pg.wait_for_timeout(EXP['idle'] * 1000 + 1000)
            b = await P.ev(PACER)
            expect('pacer', b and b['target'] == 30, f'操作がないまま {EXP["idle"]} 秒たつと 30 回 / 秒', b)
            await P.pg.keyboard.press('KeyW') if VP == 'pc' else await P.pg.touchscreen.tap(195, 300)
            await P.pg.wait_for_timeout(300)
            c = await P.ev(PACER)
            expect('pacer', c and c['target'] == EXP['fps'], f'キー / タップで {EXP["fps"]} 回 / 秒に戻る', c)
        await P.ev("DHT.boarding.leave()")
        await P.pg.wait_for_timeout(3000)
        back = await P.ev("DHT.renderer.getPixelRatio()")
        if TAG == 'after':
            expect('map', abs(back - pr) < 1e-6, 'MAP へ戻ると解像度は元の値', back)
            await P.pg.wait_for_timeout(1500)
            mp = await P.ev(MAPDEPTH)
            R['data']['mapDepth'] = mp
            expect('map', mp['n'] > 0 and mp['lin'] == 0, '【Perf2】MAP の素材は対数の深度のまま（車内の印が付いていない）', mp)
            await P.pg.mouse.move(500, 500) if VP == 'pc' else await P.pg.touchscreen.tap(195, 500)
            await P.pg.wait_for_timeout(300)
            m2 = await P.ev(PACER)
            expect('pacer', m2 and m2['target'] == 60 and m2['inRoom'] is False, '【Perf3】MAP では 60 回 / 秒（?fps= は車内だけ）', m2)
        await P.ev("(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = 'hidden'; })()")
        await P.pg.screenshot(path=f'{OUT}/perf-{TAG}-{VP}_map.png', timeout=180000)
        await P.runtime('all')
        await P.close()
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    save()
    log('RESULT', len(R['checks']) - len(R['failures']), '/', len(R['checks']))

asyncio.run(main())
