"""【Collection】DIALOGUE COLLECTION・TIME SETTINGS・会話の共通化のブラウザ確認（共通部分は tests/qa/qa_uatfix_browser.py と同じ）
【UATFix】（共通部分は tests/qa/qa_fullvoicev5_browser.py と同じ）
【FullVoiceV5】ブラウザ UAT（PC 1440x900。列車・船）：v5 スケジュールのフルボイスと特殊イベント
Usage: python3 -I tests/qa/qa_fullvoicev5_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome] [only=train|ship] [vp=pc|sp]
  通常セリフの再生 / 赤煙料理 / 紫煙カレー / 緑煙料理 / 緑煙スムージー / C・S の朝の訪問 / C の夜の訪問 / ベッドの跳躍 / S の夜の訪問 /
  Y の書道の額 / イベント終了後の消去 / 二重再生の防止 / 時刻変更での状態の整合 / 乗り物の切替でボイス停止 /
  runtime error・unhandled rejection・同一オリジン 404 = 0
  時刻は ?debug=1 の DHT.debug.setTime（reload なし）。音声は実ファイルを読み込み、再生の状態は DHT.audio.player で確かめる。
  swiftshader では描画が遅いので、再生中の確認のためだけにデコード済みの音声の後ろへ無音を足す（qa_fullvoice_browser.py と同じ PAD。production は変えない）
Writes <out_dir>/fullvoicev5_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time, math
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ONLY = OPT.get('only')
VP = OPT.get('vp', 'pc')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/collection_qa_results_{VP}.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'data': {}, 'meta': {'base': BASE, 'vp': VP, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False, default=str)[:500] if data is not None else ""}')
        log('  FAIL', tag, msg, json.dumps(data, ensure_ascii=False, default=str)[:700] if data is not None else '')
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
PAD = """(() => { const be = DHT.audio.backend; if (be.__padded) return; const L = be.load.bind(be);
  be.load = async (u) => { const b = await L(u); const ctx = be.context(); const n = Math.max(b.length, Math.round(b.sampleRate * 120));
    const out = ctx.createBuffer(b.numberOfChannels, n, b.sampleRate); for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c), c); return out; };
  be.__padded = true; })()"""
NEAR = """(id) => { const I = DHT.interior; const c = I.characters[id]; const a = c.anchor;
  const dx = I.player.pos.x - a.x, dz = I.player.pos.z - a.z, d = Math.hypot(dx, dz) || 1;
  I.teleport(a.x + 0.25 * (dx / d), a.z + 0.25 * (dz / d)); I.update(0);
  const t = I._nearestTarget(); return { target: t && t.kind === 'char' ? t.id : t && t.kind, d: Math.hypot(I.player.pos.x - a.x, I.player.pos.z - a.z) }; }"""
SESS = "(() => { const s = DHT.audio.player.current; return s ? { voiceId: s.voiceId, charId: s.charId, status: s.status, reason: s.reason, token: s.token } : null; })()"
STATS = "({ ...DHT.audio.player.stats, active: DHT.audio.player.playing })"
TALK = "(() => ({ on: document.querySelector('[data-room1=\"talk\"]').classList.contains('is-on'), text: document.querySelector('[data-room1=\"talk-text\"]').textContent, dialogue: DHT.interior.talk ? DHT.interior.talk.ch.schedule.dialogue : null }))()"
STATE = """(() => { const I = DHT.interior; const pl = Object.fromEntries(I.residentPlacementSnapshot().map((p) => [p.id, p]));
  return { minute: I.placer.minute, events: I.events.snapshot(), meals: I.mealPropSnapshot().map((m) => [m.residentId, m.type, m.smoke, m.slot]),
    pl: Object.fromEntries(Object.entries(pl).map(([k, p]) => [k, { schedule: p.schedule, zone: p.actualZone, slot: p.placement, pos: p.pos, visible: p.visible, unplaced: p.unplaced }])) }; })()"""
# 住人の state（resolver）と ResidentPlacer の置き場所の突き合わせ
CONSIST = """(() => { const I = DHT.interior; const bad = [];
  for (const p of I.residentPlacementSnapshot()) { const c = I.characters[p.id]; const s = c.schedule;
    if (!s) { bad.push(p.id + ':no-state'); continue; }
    if (p.schedule !== s.location) bad.push(p.id + ':' + p.schedule + '!=' + s.location);
    if (!p.unplaced && p.expectedZone && p.roomId !== p.expectedZone) bad.push(p.id + ':zone ' + p.roomId + '!=' + p.expectedZone);
    if (s.location === 'Room1' && p.id === 'monkey' && !/room1-bed/.test(p.placement || '')) bad.push('C not on bed');
  } return bad; })()"""

class Page:
    def __init__(self, browser, tag):
        self.b, self.tag = browser, tag
        self.errors, self.bad, self.audio_bad, self.audio_req = [], [], [], []
    async def open(self, q):
        self.ctx = await self.b.new_context(**VPS[VP])
        await self.ctx.add_init_script(INIT)
        self.pg = await self.ctx.new_page()
        pg = self.pg
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text[:300]}') if m.type == 'error' and not any(x in m.text for x in EXTERNAL) else None)
        def resp(r):
            u = r.url
            if '/audio/' in u:
                self.audio_req.append(u.split('/audio/')[-1])
                if r.status >= 400: self.audio_bad.append(f'{r.status} {u}')
            elif u.startswith(BASE) and r.status >= 400: self.bad.append(f'{r.status} {u}')
        pg.on('response', resp)
        await pg.goto(f'{BASE}/index.html{q}', wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        return pg
    async def ev(self, js, arg=None): return await (self.pg.evaluate(js, arg) if arg is not None else self.pg.evaluate(js))
    async def press(self, sel): await (self.pg.click(sel) if VP == 'pc' else self.pg.tap(sel))
    async def board(self, kind):
        await self.ev(f"DHT.boarding.openDialog('{kind}')")
        await self.pg.wait_for_function("DHT.boarding.state === 'dialog'", timeout=10000)
        await self.press('#board-dialog [data-act="yes"]')
        await self.pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
        await self.pg.wait_for_timeout(1500)
    async def at(self, hhmm, wait=1200):
        await self.ev(f"DHT.debug.setTime('{hhmm}')")
        await self.pg.wait_for_timeout(wait)
    async def look(self, x, z, tx, tz, pitch, name, wait=2500):
        await self.ev("(s) => { const I = DHT.interior; I.teleport(s.x, s.z, Math.atan2(-(s.tx - s.x), -(s.tz - s.z))); I.viewPitch = s.pitch * Math.PI / 180; }", dict(x=x, z=z, tx=tx, tz=tz, pitch=pitch))
        await self.pg.wait_for_timeout(wait)
        await self.ev("(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = 'hidden'; })()")  # スクリーンショットだけ debug 枠を隠す
        await self.pg.screenshot(path=f'{OUT}/{name}.png')
        await self.ev("(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = ''; })()")
    async def wait_models(self, ids, timeout=120000):
        try:
            await self.pg.wait_for_function("(ids) => ids.every((id) => { const c = DHT.interior.characters[id]; return c && !c.isPlaceholder; })", arg=ids, timeout=timeout)
        except Exception:
            pass
    async def talk(self, cid):
        n = await self.ev(NEAR, cid)
        await self.pg.wait_for_timeout(120)
        if VP == 'sp': await self.pg.tap('[data-room1="act"]')
        else: await self.pg.keyboard.press('KeyE')
        try:
            await self.pg.wait_for_function("(() => { const s = DHT.audio.player.current; return s && (s.status === 'playing' || s.status === 'failed'); })()", timeout=60000)
        except Exception:
            pass
        return n, await self.ev(SESS)
    async def close_talk(self):
        await self.ev("DHT.interior._closeTalk()")
        await self.pg.wait_for_timeout(150)
    async def runtime(self, tag):
        q = await self.ev("({ rej: window.__qa.rejections, err: window.__qa.errors })")
        R['runtime'][tag] = {'errors': self.errors[:10], 'rejections': q['rej'][:10], 'bad': self.bad[:10], 'audio404': self.audio_bad[:10], 'audioRequests': len(self.audio_req)}
        expect(tag, not self.errors and not q['err'], 'runtime error 0', self.errors[:5] + q['err'][:5])
        expect(tag, not q['rej'], 'unhandled rejection 0', q['rej'][:5])
        expect(tag, not self.bad and not self.audio_bad, '同一オリジンの 404 0（音声を含む）', (self.bad + self.audio_bad)[:5])
    async def close(self): await self.ctx.close()



COLL = "(() => { const c = DHT.collection; const s = c.summary(); return { got: s.got, total: s.total, rate: s.rate, per: Object.fromEntries(s.characters.map((p) => [p.character, [p.got, p.total]])) }; })()"
TS = "(() => { const t = DHT.timeControl.status(); const chip = document.querySelector('[data-room1=\"timeset\"]'); return { ...t, chip: chip && !chip.hidden, chipText: chip && chip.textContent.trim() }; })()"

async def portal_open(P):
    await P.ev("(() => { DHT.portal.close(); DHT.portal.open({}); })()")
    await P.pg.wait_for_timeout(500)

async def tap(P, sel):
    await (P.pg.click(sel) if VP == 'pc' else P.pg.tap(sel))
    await P.pg.wait_for_timeout(350)

async def set_time_ui(P, hh, mm):
    await portal_open(P)
    await tap(P, '#holo-portal [data-item="time"]')
    await P.pg.select_option('#holo-portal [data-tset="h"]', hh)
    await P.pg.select_option('#holo-portal [data-tset="m"]', mm)
    await tap(P, '#holo-portal [data-act="time-apply"]')
    return await P.ev(TS)

async def run(browser, kind):
    tag = f'{kind}-{VP}'
    log(f'== {tag}')
    P = Page(browser, tag)
    km = '200' if kind == 'train' else '1500'
    pg = await P.open(f'?date=2027-01-05&km={km}&prev={km}')
    await pg.wait_for_function("!!DHT.collection", timeout=60000)
    await P.ev(PAD)
    await P.board(kind)
    c0 = await P.ev(COLL)
    expect(tag, c0['got'] == 0 and c0['total'] == 365 and all(v[0] == 0 for v in c0['per'].values()), '初期状態：0 / 365（キャラクター別も 0）', c0)
    t0 = await P.ev(TS)
    expect(tag, not t0['set'] and not t0['fixed'] and not t0['chip'] and t0['real'] == t0['current'], '初回は実時間モード（HUD の「時刻設定中」は出ない）', t0)
    JK = "(() => { const j = DHT.journeyStatus(); return JSON.stringify(['currentJourneyState','date','rawDistance','effectiveDistance','effectiveTrainDistance','effectiveShipDistance','trainAvailable','shipAvailable','trainSceneryMoving','shipSceneryMoving'].map((k) => j[k])) + JSON.stringify(DHT.journeyState?.calendar ?? null) + new Date().toISOString().slice(0, 10); })()"
    j0 = await P.ev(JK)
    # ---- 総合メニュー・コレクション（0 件）
    await portal_open(P)
    titles = await P.ev("[...document.querySelectorAll('#holo-portal .portal__tile b')].map((b) => b.textContent)")
    expect(tag, titles == ['プロモーションビデオ', 'DOHENTAI RANKING', '旅人ラジオ', 'DIALOGUE COLLECTION', 'ゲーム', 'TIME SETTINGS'], 'メニューの順：旅人ラジオ → DIALOGUE COLLECTION → ゲーム（最後に TIME SETTINGS）', titles)
    await pg.screenshot(path=f'{OUT}/{tag}_menu.png')
    # ---- TIME SETTINGS：10:15 を UI で設定 → 固定・HUD の表示・しりとりの配置
    t = await set_time_ui(P, '10', '15')
    expect(tag, t['set'] and t['current'] == '10:15' and t['chip'] and '10:15' in t['chipText'], 'TIME SETTINGS：10:15 を適用（HUD に「⏱ 時刻設定中 10:15」）', t)
    await pg.screenshot(path=f'{OUT}/{tag}_time_set.png')
    await pg.wait_for_timeout(61000 if VP == 'pc' and kind == 'train' else 1500)
    t2 = await P.ev(TS)
    expect(tag, t2['current'] == '10:15', '設定した時刻は固定（実時間が進んでも 10:15 のまま）', t2)
    j1 = await P.ev(JK)
    expect(tag, j0 == j1, '現実の日付・旅の進み具合・旅程段階は変わらない（journeyStatus が同じ）', [j0[:160], j1[:160]])
    await P.ev("DHT.portal.close()")
    await P.ev("DHT.interior.jumpTo('room1')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['rin', 'monkey', 'squirrel'])
    S = await P.ev(STATE)
    expect(tag, 'room1-bed' in S['pl']['rin']['slot'] and 'room1-window' in S['pl']['monkey']['slot'], '10:15 の配置（リンさんはベッド・C は窓側）が適用', [S['pl']['rin']['slot'], S['pl']['monkey']['slot']])
    for cid in ('rin', 'monkey', 'squirrel'):
        n, s = await P.talk(cid)
        expect(tag, n['target'] == cid and s and s['status'] == 'playing', f'10:15 {cid} に話しかける（取り違えなし）', [n, s])
        await P.close_talk()
        if VP == 'pc': await pg.keyboard.press('Escape')
    c1 = await P.ev(COLL)
    expect(tag, c1['got'] == 3 and c1['per']['rin'][0] == 1 and c1['per']['monkey'][0] == 1 and c1['per']['squirrel'][0] == 1, '時刻設定中でも会話を取得できる（3 件）', c1)
    n, s = await P.talk('rin')
    await P.close_talk()
    c2 = await P.ev(COLL)
    expect(tag, c2['got'] == 3, '同じ会話はもう一度聞いても 1 件', c2)
    # ---- 時刻の切り替えで料理・煙・配置が残らない
    for hh, mm, want in (('20', '35', 'blue'), ('10', '20', None), ('12', '05', 'red'), ('08', '00', None)):
        await P.ev(f"DHT.timeControl.set({{ hour: {int(hh)}, minute: {int(mm)} }})")
        await pg.wait_for_timeout(1200)
        S = await P.ev(STATE)
        smoke = [m[2] for m in S['meals'] if m[2]]
        expect(tag, (smoke == [want]) if want else (smoke == []), f'{hh}:{mm}：煙の料理 {want or "なし"}（前の時刻のものが残らない）', S['meals'])
    S = await P.ev(STATE)
    expect(tag, S['pl']['rin']['slot'].endswith('/home/Rin') or S['pl']['rin']['schedule'] != 'Room1', '08:00：リンさんの配置は 08:00 のもの（ベッドに残らない）', S['pl']['rin'])
    # ---- 00:00・23:59
    for hh, mm in (('00', '00'), ('23', '59')):
        t = await set_time_ui(P, hh, mm)
        expect(tag, t['current'] == f'{hh}:{mm}', f'TIME SETTINGS：{hh}:{mm} を設定できる', t)
    await P.ev("DHT.portal.close()")
    # ---- 取り違えやすい配置（C と H 0.65 m・C と S 0.60 m）
    if kind == 'train':
        await P.ev("DHT.timeControl.set(485)")  # 08:05 View Room：C（sofa-2）と H（sofa-1）
        mates = ('monkey', 'duck')
    else:
        await P.ev("DHT.timeControl.set(635)")  # 10:35 View Room：C（sofa-s3）と S（sofa-s2）
        mates = ('monkey', 'squirrel')
    await P.ev("DHT.interior.jumpTo('viewroom')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(list(mates))
    for cid in mates:
        n, s = await P.talk(cid)
        expect(tag, n['target'] == cid and s and s['charId'] == cid, f'近い席（{"+".join(mates)}）：{cid} の前に立つと {cid} に話しかける', [n, s])
        await P.close_talk()
        if VP == 'pc': await pg.keyboard.press('Escape')
    # ---- コレクション画面（取得済み・未取得）・音声の再生
    await portal_open(P)
    await tap(P, '#holo-portal [data-item="collection"]')
    tot = await P.ev("document.querySelector('#holo-portal [data-coll=\"total\"]').textContent.replace(/\\s+/g, '')")
    cnow = await P.ev(COLL)
    expect(tag, f"{cnow['got']}/{cnow['total']}" in tot and f"{cnow['rate']:.1f}%" in tot, '全体の達成状況：取得済み / 総数・達成率（小数第 1 位）', [tot, cnow])
    await pg.screenshot(path=f'{OUT}/{tag}_collection.png')
    await tap(P, '#holo-portal [data-item="char"][data-char="rin"]')
    L = await P.ev("""(() => { const reg = DHT.collection.registry; const out = { got: [], locked: [], leak: [] };
      for (const li of document.querySelectorAll('#holo-portal .dlg')) { const d = reg.byId.get(li.dataset.dialogue); const txt = li.querySelector('.dlg__text').textContent;
        if (li.classList.contains('is-got')) out.got.push(txt === d.text); else { out.locked.push(li.dataset.dialogue); if (txt.includes(d.text.slice(0, 8))) out.leak.push(d.id); } }
      return out; })()""")
    expect(tag, len(L['got']) == 1 and all(L['got']) and len(L['locked']) == cnow['per']['rin'][1] - 1 and not L['leak'], 'リンさんの一覧：取得済みは字幕全文、未取得は字幕を伏せて時間帯だけ', {k: (len(v) if isinstance(v, list) else v) for k, v in L.items()})
    await pg.screenshot(path=f'{OUT}/{tag}_collection_rin.png')
    await tap(P, '#holo-portal .dlg.is-got [data-act="dlg-play"]')
    try:
        await pg.wait_for_function("(() => { const s = DHT.audio.player.current; return s && s.status === 'playing'; })()", timeout=30000)
    except Exception:
        pass
    s = await P.ev(SESS)
    st = await P.ev(STATS)
    expect(tag, s and s['voiceId'] == 'Rin_1015_u408' and s['status'] == 'playing' and st['maxConcurrent'] == 1, '取得済みの会話の音声を再生（既存のボイスのチャンネル・同時 1 本）', [s, st])
    await P.ev("DHT.portal.close()")
    s = await P.ev(SESS)
    expect(tag, s and s['status'] in ('stopped', 'ended'), 'ポータルを閉じると再生も止まる', s)
    # ---- 再読み込み：履歴は残り、時刻は実時間へ
    got_before = (await P.ev(COLL))['got']
    await pg.reload(wait_until='load')
    await pg.wait_for_function(READY, timeout=300000)
    await pg.wait_for_function("!!DHT.collection", timeout=60000)
    c3 = await P.ev(COLL)
    t3 = await P.ev(TS)
    expect(tag, c3['got'] == got_before and not t3['set'] and not t3['fixed'] and t3['current'] == t3['real'], '再読み込み：取得履歴は残り、時刻は実時間モードに戻る', [c3['got'], got_before, t3])
    await P.runtime(tag)
    R['data'][tag] = {'audioRequests': len(P.audio_req), 'collected': c3['got']}
    await P.close()

async def run_shared(browser):
    """列車で取得 → 同じブラウザ（localStorage）で船旅の日付へ：履歴は共有・同じ会話は増えない。出発前・元日の限定セリフは記録しない"""
    tag = f'shared-{VP}'
    log(f'== {tag}')
    P = Page(browser, tag)
    pg = await P.open('?date=2027-01-05&km=200&prev=200')
    await pg.wait_for_function("!!DHT.collection", timeout=60000)
    await P.ev(PAD)
    await P.board('train')
    await P.ev("DHT.timeControl.set(615)")
    await P.ev("DHT.interior.jumpTo('room1')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['rin'])
    await P.talk('rin')
    await P.close_talk()
    ca = await P.ev(COLL)
    await pg.goto(f'{BASE}/index.html?date=2027-01-05&km=1500&prev=1500', wait_until='load')
    await pg.wait_for_function(READY, timeout=300000)
    await pg.wait_for_function("!!DHT.collection", timeout=60000)
    await P.ev(PAD)
    await P.board('ship')
    cb = await P.ev(COLL)
    expect(tag, ca['got'] == 1 and cb['got'] == 1, '列車で取得した履歴は船でも同じ（localStorage を共有）', [ca, cb])
    await P.ev("DHT.timeControl.set(615)")
    await P.ev("DHT.interior.jumpTo('room1')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['rin', 'squirrel'])
    await P.talk('rin')
    await P.close_talk()
    cc = await P.ev(COLL)
    expect(tag, cc['got'] == 1, '船で同じ会話を聞いても増えない（同じ会話 ID）', cc)
    await P.talk('squirrel')
    await P.close_talk()
    cd = await P.ev(COLL)
    expect(tag, cd['got'] == 2, '船で別の会話を聞くと増える', cd)
    for date in ('2026-12-28', '2027-01-01'):
        await pg.goto(f'{BASE}/index.html?date={date}&km=0&prev=0', wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        await pg.wait_for_function("!!DHT.collection", timeout=60000)
        await P.ev(PAD)
        await P.board('train')
        await P.ev("DHT.interior.jumpTo('room1')")
        await pg.wait_for_timeout(1500)
        await P.wait_models(['rin'])
        n, s = await P.talk('rin')
        txt = await P.ev(TALK)
        await P.close_talk()
        ce = await P.ev(COLL)
        expect(tag, ce['got'] == 2 and txt['on'], f'{date}（{"出発前" if date < "2027" else "元日"}）：限定セリフは記録しない', [ce['got'], txt['text'][:30] if txt['text'] else None])
    await P.runtime(tag)
    await P.close()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for kind in (['train', 'ship'] if not ONLY else [k for k in (ONLY,) if k in ('train', 'ship')]):
            try:
                await run(browser, kind)
            except Exception as e:
                expect(f'{kind}-{VP}', False, f'exception {e!r}')
        if not ONLY or ONLY == 'shared':
            try:
                await run_shared(browser)
            except Exception as e:
                expect(f'shared-{VP}', False, f'exception {e!r}')
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['meta']['passed'] = sum(1 for c in R['checks'] if c['ok'])
    R['meta']['total'] = len(R['checks'])
    save()
    log(f"done {R['meta']['passed']}/{R['meta']['total']}")

asyncio.run(main())
