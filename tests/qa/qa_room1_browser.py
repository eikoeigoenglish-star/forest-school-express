"""【Room1Desk】targeted Browser QA（PC 1440x900・smartphone 390x844）：リンさんの個室 Room 1（列車・船）の仕事スペース
Usage: python3 -I tests/qa/qa_room1_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome] [only=pc|sp]
  列車：後方側のベンチ → オフィスチェア（リンさん）・テーブル + ノート PC（🌳）・本棚 → 簡易ベッド（長手 = X）
  船  ：ベンチ・廊下側のベッド B を撤去・ベッド A は残す・船首側のオフィスチェア（背は船首）・丸テーブル + ノート PC
  各：家具の当たり判定・リンさんの席・移動（廊下 → 扉 → 室内／椅子の横／テーブルの手前／ベッドのまわり）・会話（E / タップ）・
      吹き出し（話しかける表示）が家具に埋もれない・カメラ・スクリーンショット・runtime error / unhandled rejection / 404 = 0
Writes <out_dir>/room1_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time, math
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ONLY = OPT.get('only')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/room1_qa_results.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'data': {}, 'meta': {'base': BASE, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False, default=str)[:400] if data is not None else ""}')
        log('  FAIL', tag, msg, json.dumps(data, ensure_ascii=False, default=str)[:600] if data is not None else '')
    else:
        log('  ok  ', tag, msg)
    save()

READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && DHT.vehicles && DHT.vehicles.plan && DHT.audio && DHT.audio.manifestStatus === 'ready'"
EXTERNAL = ('ERR_TUNNEL_CONNECTION_FAILED', 'jsonp load error', 'ランキングを取得できませんでした', 'GPU stall', 'GL Driver Message')
VPS = {'pc': dict(viewport={'width': 1440, 'height': 900}), 'sp': dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)}
INIT = """
window.__qa = { rejections: [], errors: [] };
addEventListener('unhandledrejection', (e) => window.__qa.rejections.push(String(e.reason && (e.reason.stack || e.reason))));
addEventListener('error', (e) => window.__qa.errors.push(String(e.message)));
"""
# 09:00 = リンさんは Room 1（起きている・入室できる）
QUERY = {'train': '?date=2027-01-01&km=150&prev=150&time=0900', 'ship': '?date=2027-01-01&km=1500&prev=1500&time=0900'}
CX = -4.32  # 列車 Room 1 の中心
SX = lambda u: -5.25 + u  # 船 Room 1（右舷）：x = x0 + u、z = w
COLL = """(n) => DHT.interior.colliders.filter((c) => c.name === n && c.enabled !== false).map((c) => ({ x0: +c.box.min.x.toFixed(3), x1: +c.box.max.x.toFixed(3), z0: +c.box.min.z.toFixed(3), z1: +c.box.max.z.toFixed(3), y1: +c.box.max.y.toFixed(3) }))"""
RIN = """() => { const I = DHT.interior; const c = I.characters.rin; const a = c.anchor; return { visible: c.group.visible, room: c.roomId, seat: { x: c.seat.x, y: c.seat.y, z: c.seat.z, facing: c.seat.facing }, anchor: { x: a.x, z: a.z }, head: c.headWorld.y, sleeping: !!c.sleeping, model: !!c.model || c.group.children.length > 1 }; }"""

class Page:
    def __init__(self, browser, tag, vp):
        self.b, self.tag, self.vp = browser, tag, vp
        self.errors, self.bad = [], []
    async def open(self, q):
        self.ctx = await self.b.new_context(**VPS[self.vp])
        await self.ctx.add_init_script(INIT)
        self.pg = await self.ctx.new_page()
        pg = self.pg
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text[:300]}') if m.type == 'error' and not any(x in m.text for x in EXTERNAL) else None)
        pg.on('response', lambda r: self.bad.append(f'{r.status} {r.url}') if r.url.startswith(BASE) and r.status >= 400 else None)
        await pg.goto(f'{BASE}/index.html{q}', wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        return pg
    async def ev(self, js, arg=None): return await (self.pg.evaluate(js, arg) if arg is not None else self.pg.evaluate(js))
    async def press(self, sel): await (self.pg.click(sel) if self.vp == 'pc' else self.pg.tap(sel))
    async def board(self, kind):
        await self.ev(f"DHT.boarding.openDialog('{kind}')")
        await self.pg.wait_for_function("DHT.boarding.state === 'dialog'", timeout=10000)
        await self.press('#board-dialog [data-act="yes"]')
        await self.pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
        await self.pg.wait_for_timeout(1500)
    async def walk(self, x, z, tx, tz, ms, door=None):
        """(x, z) から (tx, tz) へ、前進キー（f）を押し続けて歩く（本物の移動・当たり判定）。向きは 120 ms ごとに目標へ合わせ直す
        （人が操作するのと同じ）。目標の 8 cm 以内・3.5 秒進まない・45 秒（swiftshader は FPS が低い）のどれかで止める。終わりの位置を返す"""
        return await self.ev("""async (a) => { const I = DHT.interior; const sleep = (t) => new Promise((r) => setTimeout(r, t));
            if (a.door) { const d = I.doorById[a.door]; d.target = 1; for (let k = 0; k < 100 && d.open < 0.95; k++) await sleep(100); }
            I.teleport(a.x, a.z, Math.atan2(-(a.tx - a.x), -(a.tz - a.z))); I.keys.clear(); I.keys.add('f');
            const P = I.player; const t0 = performance.now(); let best = Infinity; let tBest = t0;
            while (performance.now() - t0 < 45000) {
              await sleep(120);
              const d = Math.hypot(a.tx - P.pos.x, a.tz - P.pos.z);
              if (d < 0.08) break;
              if (d < best - 0.01) { best = d; tBest = performance.now(); } else if (performance.now() - tBest > 3500) break;
              const h = Math.atan2(-(a.tx - P.pos.x), -(a.tz - P.pos.z)); P.heading = P.group.rotation.y + Math.atan2(Math.sin(h - P.group.rotation.y), Math.cos(h - P.group.rotation.y));
            }
            I.keys.clear(); await sleep(250);
            return { x: P.pos.x, z: P.pos.z, zone: I.zoneAt(P.pos.x, P.pos.z)?.id, ms: Math.round(performance.now() - t0) }; }""", dict(x=x, z=z, tx=tx, tz=tz, ms=ms, door=door))
    async def look(self, x, z, tx, tz, pitch, name, wait=1800):
        await self.ev("(s) => { const I = DHT.interior; I.teleport(s.x, s.z, Math.atan2(-(s.tx - s.x), -(s.tz - s.z))); I.viewPitch = s.pitch * Math.PI / 180; }", dict(x=x, z=z, tx=tx, tz=tz, pitch=pitch))
        await self.pg.wait_for_timeout(wait)
        await self.pg.screenshot(path=f'{OUT}/{name}.png')
    async def runtime(self, tag):
        q = await self.ev("({ rej: window.__qa.rejections, err: window.__qa.errors })")
        R['runtime'][tag] = {'errors': self.errors[:10], 'rejections': q['rej'][:10], 'bad': self.bad[:10]}
        expect(tag, not self.errors and not q['err'], 'runtime error 0', self.errors[:5] + q['err'][:5])
        expect(tag, not q['rej'], 'unhandled rejection 0', q['rej'][:5])
        expect(tag, not self.bad, '同一オリジンの 404 0', self.bad[:5])
    async def close(self): await self.ctx.close()

async def talk_check(P, tag, ax, az, rin_xz):
    """話しかける位置へ立ち、表示（E：話しかける / タップ）→ 会話を開く → 吹き出し（会話パネル）が画面内 → 閉じる"""
    pg = P.pg
    await P.ev("(a) => { const I = DHT.interior; I.teleport(a.x, a.z, Math.atan2(-(a.rx - a.x), -(a.rz - a.z))); I.keys.clear(); }", dict(x=ax, z=az, rx=rin_xz[0], rz=rin_xz[1]))
    await pg.wait_for_timeout(1200)
    near = await P.ev("() => { const t = DHT.interior._nearestTarget(); return t ? { kind: t.kind, id: t.id } : null; }")
    expect(tag, near and near['kind'] == 'char' and near['id'] == 'rin', '話しかける位置でいちばん近い相手はリンさん', near)
    # 話しかける表示（頭の上）が画面内・家具（椅子の背 1.2 m）より上
    pr = await P.ev("""() => { const I = DHT.interior; const c = I.characters.rin; const v = c.headWorld.clone(); v.project(I.camera);
        const pe = document.querySelector('[data-room1="prompt"]'); const r = pe && pe.offsetParent !== null ? pe.getBoundingClientRect() : null;
        return { headY: c.headWorld.y, sx: (v.x + 1) / 2 * innerWidth, sy: (1 - v.y) / 2 * innerHeight, inFront: v.z < 1, prompt: r && { x: r.x, y: r.y, w: r.width, h: r.height, text: pe.textContent.trim() } }; }""")
    expect(tag, pr['headY'] > 1.3 and pr['inFront'] and 0 <= pr['sx'] <= VPS[P.vp]['viewport']['width'] and 0 <= pr['sy'] <= VPS[P.vp]['viewport']['height'], '話しかける表示（頭の上 1.3 m 以上・椅子の背 1.2 m より上）が画面内', pr)
    expect(tag, pr['prompt'] is not None and '話しかける' in pr['prompt']['text'], '「話しかける」の表示が出ている', pr['prompt'])
    await pg.screenshot(path=f'{OUT}/{tag}_talk_prompt.png')
    if P.vp == 'pc': await pg.keyboard.press('KeyE')
    else: await pg.tap('[data-room1="prompt"]')
    await pg.wait_for_timeout(700)
    t = await P.ev("""() => { const I = DHT.interior; const e = I.$talk; const r = e.getBoundingClientRect();
        return { open: !!I.talk, id: I.talk?.ch?.id, on: e.classList.contains('is-on'), text: I.$talkText.textContent, rect: { x: r.x, y: r.y, w: r.width, h: r.height }, cam: I.camera.position.toArray().map((v) => +v.toFixed(2)) }; }""")
    vp = VPS[P.vp]['viewport']
    expect(tag, t['open'] and t['id'] == 'rin' and t['on'] and len(t['text']) > 3, '会話が開く（リンさん・セリフあり）', t)
    expect(tag, t['rect']['x'] >= 0 and t['rect']['y'] >= 0 and t['rect']['x'] + t['rect']['w'] <= vp['width'] + 1 and t['rect']['y'] + t['rect']['h'] <= vp['height'] + 1, '会話の吹き出し（パネル）が画面内', t['rect'])
    # カメラが家具（当たり判定 occlude）の箱の中に入っていない
    cin = await P.ev("() => { const I = DHT.interior; const p = I.camera.position; return I.colliders.filter((c) => c.enabled !== false && c.occlude && c.box.containsPoint(p)).map((c) => c.name); }")
    expect(tag, not cin, '会話中のカメラは家具の中に入っていない', cin)
    await pg.screenshot(path=f'{OUT}/{tag}_talk.png')
    await P.ev("() => DHT.interior._closeTalk()")
    await pg.wait_for_timeout(300)

async def run_train(browser, vp):
    tag = f'train-{vp}'
    log(f'== {tag}')
    P = Page(browser, tag, vp); pg = await P.open(QUERY['train']); await P.board('train')
    await P.ev("DHT.interior.jumpTo('room1')"); await pg.wait_for_timeout(5000)
    await pg.screenshot(path=f'{OUT}/{tag}_jump.png')
    C = {n: await P.ev(COLL, f'room1:{n}') for n in ['bench', 'chair', 'table', 'bed', 'shelf', 'plant']}
    R['data'][tag] = {'colliders': C}
    expect(tag, len(C['bench']) == 1 and C['bench'][0]['x1'] < CX, '後方側（+X）のソファーが無い（残るベンチは先頭側の 1 つだけ）', C['bench'])
    expect(tag, len(C['chair']) == 1 and C['chair'][0]['x0'] > CX + 1.4, 'オフィスチェアが後方側にある', C['chair'])
    expect(tag, len(C['shelf']) == 0, '本棚（＋上の鉢植え）が無い', C['shelf'])
    expect(tag, len(C['plant']) == 1 and C['plant'][0]['z0'] > 2.0 and C['plant'][0]['x0'] > CX, '後方側の植物スタンドは残っている（撤去したのは本棚の上の鉢植えだけ）', C['plant'])
    t = C['table'][0] if C['table'] else None
    expect(tag, t and abs((t['x0'] + t['x1']) / 2 - (CX + 0.85)) < 0.02 and t['z0'] <= 0.01 and t['z1'] < 0.9, 'テーブルは椅子の前（中心 cx + 0.85・窓際）', t)
    bd = C['bed'][0] if C['bed'] else None
    expect(tag, bd and (bd['x1'] - bd['x0']) > (bd['z1'] - bd['z0']) * 1.8 and bd['x0'] < CX - 1.9 and bd['z1'] > 2.85, '簡易ベッドは先頭側・廊下側の角で、長手が列車の進行方向（X）', bd)
    rin = await P.ev(RIN)
    R['data'][tag]['rin'] = rin
    expect(tag, rin['visible'] and rin['room'] == 'room1' and abs(rin['seat']['x'] - (CX + 1.8)) < 1e-6 and abs(rin['seat']['z'] - 0.52) < 1e-6 and abs(rin['seat']['y'] - 0.5) < 1e-6 and abs(rin['seat']['facing'] - math.pi / 2) < 1e-6, 'リンさんはオフィスチェア（腰 cx + 1.8, 0.52・高さ 0.5）に座り、テーブル（-X）を向く', rin)
    ch = C['chair'][0]
    expect(tag, ch['x0'] <= rin['seat']['x'] <= ch['x1'] and ch['z0'] <= rin['seat']['z'] <= ch['z1'], 'リンさんの腰はオフィスチェアの範囲の中', {'chair': ch, 'seat': rin['seat']})
    # 移動
    door_x = CX + 0.6
    p = await P.walk(door_x, 3.75, door_x, 1.4, 2200, door='room1-door')
    expect(tag, p['zone'] == 'room1' and p['z'] < 2.0, '廊下 → 扉 → 室内へ入れる', p)
    p = await P.walk(CX + 0.3, 1.6, rin['anchor']['x'], rin['anchor']['z'], 1600)
    expect(tag, math.hypot(p['x'] - rin['anchor']['x'], p['z'] - rin['anchor']['z']) < 0.3, '部屋の中央 → 椅子の横（話しかける位置）まで歩ける', p)
    p = await P.walk(CX + 0.6, 1.8, CX + 0.6, 0.2, 1800)
    expect(tag, p['z'] >= 0.88 + 0.15 - 0.03, 'テーブルにめり込まない（手前で止まる）', p)
    p = await P.walk(CX + 1.2, 1.4, CX + 2.5, 0.3, 1800)
    expect(tag, not (ch['x0'] < p['x'] < ch['x1'] and ch['z0'] < p['z'] < ch['z1']), '椅子にめり込まない', p)
    p = await P.walk(CX + 0.3, 1.6, CX - 0.2, 2.55, 1600)
    expect(tag, p['x'] >= bd['x1'] + 0.15 - 0.03 and math.hypot(p['x'] - (bd['x1'] + 0.15), p['z'] - 2.55) < 0.35, 'ベッドの足元まで歩ける（ベッドにはめり込まない）', p)
    p = await P.walk(CX - 0.3, 2.6, CX + 0.6, 2.75, 1200)
    expect(tag, p['zone'] == 'room1', 'ベッドの足元 → 扉の前へ戻れる（通路を塞いでいない）', p)
    # 会話
    await talk_check(P, tag, rin['anchor']['x'], rin['anchor']['z'], (rin['seat']['x'], rin['seat']['z']))
    # スクリーンショット
    await P.look(CX - 0.1, 1.7, CX + 1.9, 0.6, -14, f'{tag}_desk')
    await P.look(CX + 0.2, 1.3, CX - 1.6, 2.6, -18, f'{tag}_bed')
    await P.look(CX + 0.35, 0.95, CX + 1.35, 0.52, -30, f'{tag}_laptop', 2200)
    await P.look(CX + 1.95, 1.55, CX + 1.35, 0.52, -28, f'{tag}_screen', 2200)
    await P.runtime(tag)
    await P.close()

async def run_ship(browser, vp):
    tag = f'ship-{vp}'
    log(f'== {tag}')
    P = Page(browser, tag, vp); pg = await P.open(QUERY['ship']); await P.board('ship')
    await P.ev("DHT.interior.jumpTo('room1')"); await pg.wait_for_timeout(5000)
    await pg.screenshot(path=f'{OUT}/{tag}_jump.png')
    C = {n: await P.ev(COLL, f'room1:{n}') for n in ['bench', 'bed-A', 'bed-B', 'chair', 'table', 'nightstand']}
    C['diningChair'] = await P.ev("() => DHT.interior.colliders.filter((c) => c.name === 'lounge:chair' && c.box.max.x < -0.05 && c.box.min.x > -5.25 && c.box.max.z < 3.2).length")
    R['data'][tag] = {'colliders': C}
    expect(tag, len(C['bench']) == 0, 'リンさんのベンチ（ソファー）が無い', C['bench'])
    expect(tag, len(C['bed-B']) == 0, '廊下側のベッド（B）が無い', C['bed-B'])
    expect(tag, len(C['bed-A']) == 1 and C['bed-A'][0]['z1'] < 1.2, 'ベッドは 1 台（窓側の A）残る', C['bed-A'])
    expect(tag, len(C['chair']) == 1 and C['chair'][0]['x0'] < SX(0.4) and C['chair'][0]['z0'] > 1.85, 'オフィスチェアは船首側（ベッド B があった場所）', C['chair'])
    expect(tag, C['diningChair'] == 0, '窓辺の丸テーブルの椅子は置かない（丸テーブルを PC の机にしたため）', C['diningChair'])
    rin = await P.ev(RIN)
    R['data'][tag]['rin'] = rin
    expect(tag, rin['visible'] and rin['room'] == 'room1' and abs(rin['seat']['x'] - SX(0.62)) < 1e-6 and abs(rin['seat']['z'] - 2.2) < 1e-6 and abs(rin['seat']['facing'] + math.pi / 2) < 1e-6, 'リンさんはオフィスチェアに座り、船尾（+X）を向く = 背は船首', rin)
    t = C['table'][0]
    tc = ((t['x0'] + t['x1']) / 2, (t['z0'] + t['z1']) / 2)
    d = tc[0] - rin['seat']['x']
    expect(tag, 0.6 < d < 0.95 and abs(tc[1] - rin['seat']['z']) < 0.02, '丸テーブルはリンさんの正面（腰から中心まで 0.6〜0.95 m）', {'table': t, 'dist': d})
    # 移動
    p = await P.walk(SX(3.48), 3.75, SX(3.48), 2.2, 2000, door='room1-door')
    expect(tag, p['zone'] == 'room1' and p['z'] < 2.6, '廊下 → 扉 → 室内へ入れる', p)
    p = await P.walk(SX(2.4), 1.65, rin['anchor']['x'], rin['anchor']['z'], 1600)
    expect(tag, math.hypot(p['x'] - rin['anchor']['x'], p['z'] - rin['anchor']['z']) < 0.3, '室内 → 椅子の横（ベッド A との間の通路・話しかける位置）まで歩ける', p)
    p = await P.walk(SX(1.6), 1.5, SX(0.3), 1.5, 1600)
    ns = C['nightstand'][0]
    expect(tag, p['x'] <= ns['x1'] + 0.15 + 0.03 and 1.17 + 0.14 < p['z'] < 1.9 - 0.14, 'ベッド A と椅子の間の通路を枕元（ナイトテーブルの手前）まで進める（ベッドの横に立てる）', {**p, 'nightstand_x1': ns['x1']})
    p = await P.walk(SX(2.4), 2.2, SX(0.8), 2.2, 1600)
    expect(tag, p['x'] >= t['x1'] + 0.15 - 0.03, '丸テーブルにめり込まない', p)
    p = await P.walk(SX(2.6), 0.7, SX(1.5), 0.7, 1500)
    expect(tag, p['x'] >= C['bed-A'][0]['x1'] + 0.15 - 0.03, 'ベッド A の足元まで歩ける（めり込まない）', p)
    p = await P.walk(SX(2.0), 1.5, SX(3.48), 2.9, 1500)
    expect(tag, p['zone'] == 'room1' and p['z'] > 2.5, '室内 → 扉の前へ戻れる（通路を塞いでいない）', p)
    await talk_check(P, tag, rin['anchor']['x'], rin['anchor']['z'], (rin['seat']['x'], rin['seat']['z']))
    await P.look(SX(2.5), 1.4, SX(0.6), 2.2, -14, f'{tag}_desk')
    await P.look(SX(1.35), 2.95, SX(0.62), 1.5, -24, f'{tag}_desk_side', 2200)
    await P.look(SX(2.6), 2.5, SX(0.9), 0.6, -18, f'{tag}_bed')
    await P.look(SX(2.0), 2.4, SX(1.27), 2.2, -32, f'{tag}_laptop', 2200)
    await P.runtime(tag)
    await P.close()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for vp in (['pc', 'sp'] if not ONLY else [ONLY]):
            await run_train(browser, vp)
            await run_ship(browser, vp)
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['meta']['summary'] = f"{sum(c['ok'] for c in R['checks'])}/{len(R['checks'])}"
    save()
    log('SUMMARY', R['meta']['summary'], 'failures', len(R['failures']))
asyncio.run(main())
