"""【DemureBreaker】総合機能拡張のブラウザ確認（共通部分は tests/qa/qa_uatfix4_browser.py と同じ）
Usage: python3 -I tests/qa/qa_demure_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome] [only=train|ship|newyear|newsfail] [vp=pc|sp]
  ニュースの GAS（script.google.com）はこの環境から届かないため、Playwright の route で受領した実際のレスポンス本文を返す（失敗・不正 JSON も同じ方法で再現）。
  確認：会話履歴のリセット・ランキングの年度・ニュース・リンさんの音声・D の Room 3・元日の額・DEMURE BREAKER・runtime error / rejection / 404。
"""
import asyncio, sys, json, os, time, math
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ONLY = OPT.get('only')
VP = OPT.get('vp', 'pc')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/demure_qa_results_{ONLY or "all"}_{VP}.json'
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
EXTERNAL = ('ニュースを取得できませんでした', 'ERR_FAILED', 'ERR_TUNNEL_CONNECTION_FAILED', 'jsonp load error', 'ランキングを取得できませんでした', 'GPU stall', 'GL Driver Message')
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
    async def open(self, q, news='ok'):
        self.ctx = await self.b.new_context(**VPS[VP])
        await self.ctx.add_init_script(INIT)
        await route_news(self.ctx, news)  # 【DemureBreaker】ニュースの GAS をモック（この環境からは script.google.com に出られない）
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



NEWS_JSON = '{"ok":true,"schemaVersion":1,"generatedAt":"2026-12-17T23:52:41+09:00","year":2027,"date":"2027-01-02","totals":{"currentYear":15,"y2027":15},"progress":{"unit":"km","kmPerDht":1,"currentKm":15,"progressKm":15,"yesterdayKm":1,"previousProgressKm":1,"todayDeltaKm":14,"todayDeltaDht":14},"validation":{"rankingTotal":31,"progressTotal":15,"rankingMatchesProgress":false,"progressIsNonDecreasing":true},"ranking":[{"position":1,"rank":1,"name":"Aさん","emoji":"🐱","count":11,"km":11,"sharePct":35.5,"gapFromLeader":0,"isPodium":true}],"news3":["FOREST SCHOOL EXPRESSがGAしました。","12月26日に生徒たちが乗車します。","1月2日から会話コンプ可能です。"]}'
NEWS_HITS = []
SHOWCASE = OPT.get('showcase') == '1'

async def route_news(ctx, mode):
    async def h(route):
        NEWS_HITS.append(mode)
        if mode == 'ok':
            await route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=NEWS_JSON)
        elif mode == 'badjson':
            await route.fulfill(status=200, content_type='text/html', headers={'access-control-allow-origin': '*'}, body='<html>login</html>')
        else:
            await route.abort('failed')
    await ctx.route('https://script.google.com/macros/s/AKfycbwadfx*/exec*', h)
    if SHOWCASE:  # 既存の DHT API（DOHENTAI・距離の別デプロイ）も同じ形のモックで（スクリーンショット用。この環境からは届かない）
        async def h2(route):
            await route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=NEWS_JSON)
        await ctx.route('https://script.google.com/macros/s/AKfycbxsONUT*/exec*', h2)

async def tap(P, sel, wait=350):
    await (P.pg.click(sel) if VP == 'pc' else P.pg.tap(sel))
    await P.pg.wait_for_timeout(wait)

async def portal_open(P):
    # 実際の入口（ホログラムを調べる → 総合メニュー。ランキングのパネルも渡る）
    await P.ev("(() => { DHT.portal.close(); DHT.interior._closeHolo?.(); DHT.interior._openHolo(); })()")
    await P.pg.wait_for_timeout(600)

async def shot(P, name):
    await P.pg.screenshot(path=f'{OUT}/{name}.png')

GSNAP = "(() => DHT.portal.game ? DHT.portal.game.snapshot() : null)()"
ENGINE = "DHT.portal.game.game"

async def run(browser, kind):
    tag = f'{kind}-{VP}'
    log(f'== {tag}')
    P = Page(browser, tag)
    km = '200' if kind == 'train' else '1500'
    pg = await P.open(f'?date=2027-01-05&km={km}&prev={km}')
    await pg.wait_for_function("!!DHT.collection", timeout=60000)
    await P.ev(PAD)
    # 他の保存データ（独立性の確認用）
    # 【Final:balance】記録はルール v2 のキー（旧：records.v1・version 1）
    await P.ev("(() => { localStorage.setItem('forestSchoolExpress.demureBreaker.records.v2', JSON.stringify({ version: 2, ruleVersion: 2, stages: { 'japan-geography': { highScore: 7, maxCombo: 3, playCount: 2, perfectRuns: 0 } } })); })()")
    await P.board(kind)
    other0 = await P.ev("(() => ({ audio: localStorage.getItem('forestSchoolExpress.audioSettings.v1'), dohentai: localStorage.getItem('dht.dohentai.lastGood.v1') }))()")
    # ---------------- Phase 3：ニュース ----------------
    await pg.wait_for_function("DHT.interior.newsSource.last.status !== 'loading'", timeout=30000)
    n = await P.ev("(() => { const s = DHT.interior.newsSource; return { status: s.last.status, items: s.last.items, requests: s.requests, holo: DHT.interior.hologram.news.items }; })()")
    expect(tag, n['status'] == 'live' and n['items'] == ['FOREST SCHOOL EXPRESSがGAしました。', '12月26日に生徒たちが乗車します。', '1月2日から会話コンプ可能です。'] and n['holo'] == n['items'], 'ニュース：外部 JSON の news3 を登録順に表示（列車・船で同じ）', n)
    expect(tag, n['requests'] == 1, 'ニュース：通信は 1 回だけ（毎フレーム取得しない）', n['requests'])
    await P.ev("DHT.interior.jumpTo('lounge')")
    await pg.wait_for_timeout(1200)
    hp = await P.ev("(() => { const H = DHT.interior.hologram; const i = H.signage.slides.findIndex((s) => s.kind === 'news'); H.mode = 'signage'; H.slide = i; H.slideT = 0; H.fade = 1; H._draw(); return [H.group.position.x, H.group.position.z, i]; })()")
    await P.look(hp[0], hp[1] + 2.3, hp[0], hp[1], 8, f'{tag}_hologram_news', wait=1500)
    await P.look(hp[0], hp[1] + 1.25, hp[0], hp[1], 16, f'{tag}_hologram_news_closeup', wait=1200)
    await pg.wait_for_timeout(5000)
    n2 = await P.ev("DHT.interior.newsSource.requests")
    expect(tag, n2 == 1, 'ニュース：数秒たっても追加の通信なし（10 分ごと）', n2)
    # ---------------- Phase 1：会話履歴のリセット ----------------
    await P.ev("(() => { const c = DHT.collection; for (const d of c.registry.active.slice(0, 25)) c.store.record(d.id); })()")
    await portal_open(P)
    await tap(P, '#holo-portal [data-item="collection"]')
    g0 = await P.ev("DHT.collection.summary().got")
    await tap(P, '#holo-portal [data-act="coll-reset"]')
    cf = await P.ev("(() => ({ open: DHT.portal.snapshot().confirmOpen, text: document.querySelector('#holo-portal [data-portal=\"confirm\"]').innerText, focus: document.activeElement?.dataset?.act }))()")
    expect(tag, cf['open'] and 'すべてのキャラクター' in cf['text'] and '元に戻せません' in cf['text'] and cf['focus'] == 'confirm-cancel', 'リセット：確認ダイアログ（範囲・元に戻せない旨・既定はキャンセル）', cf)
    await shot(P, f'{tag}_collection_reset_confirm')
    await tap(P, '#holo-portal [data-act="confirm-cancel"]')
    g1 = await P.ev("DHT.collection.summary().got")
    expect(tag, g0 >= 25 and g1 == g0, 'リセット：キャンセルなら何も変えない', [g0, g1])
    await tap(P, '#holo-portal [data-act="coll-reset"]')
    await P.pg.keyboard.press('Escape') if VP == 'pc' else await tap(P, '#holo-portal [data-act="confirm-cancel"]')
    await pg.wait_for_timeout(300)
    g1b = await P.ev("[DHT.collection.summary().got, DHT.portal.snapshot().confirmOpen, DHT.portal.snapshot().view]")
    expect(tag, g1b[0] == g0 and not g1b[1] and g1b[2] == 'collection', 'リセット：Esc / キャンセルでも何も変えない（画面もそのまま）', g1b)
    await tap(P, '#holo-portal [data-act="coll-reset"]')
    await tap(P, '#holo-portal [data-act="confirm-ok"]')
    after = await P.ev("(() => { const s = DHT.collection.summary(); return { got: s.got, total: s.total, shown: document.querySelector('#holo-portal [data-coll=\"total\"]').textContent.replace(/\\s+/g, ' '), bars: [...document.querySelectorAll('#holo-portal .coll__bar i')].map((i) => i.style.width), chars: [...document.querySelectorAll('#holo-portal .coll__cnum b')].map((b) => b.textContent), ls: localStorage.getItem('forestSchoolExpress.dialogueCollection.v1'), rec: localStorage.getItem('forestSchoolExpress.demureBreaker.records.v2'), audio: localStorage.getItem('forestSchoolExpress.audioSettings.v1'), dohentai: localStorage.getItem('dht.dohentai.lastGood.v1') }; })()")
    expect(tag, after['got'] == 0 and after['total'] == 365 and after['shown'].replace(' ', '').startswith('0/365') and all(w == '0%' for w in after['bars']) and all(c == '0' for c in after['chars']), 'リセット：OK → 全体・キャラクター別の取得数・達成率・バーが 0（総数 365 は同じ）', after)
    expect(tag, after['ls'] is None and '"highScore":7' in (after['rec'] or '') and after['audio'] == other0['audio'] and after['dohentai'] == other0['dohentai'], 'リセット：会話の取得履歴のキーだけ消える（ハイスコア・音量設定・DOHENTAI のキャッシュは同じ）', after)
    await shot(P, f'{tag}_collection_after_reset')
    # ---------------- Phase 2：ランキングの年度 ----------------
    await portal_open(P)
    await tap(P, '#holo-portal [data-item="ranking"]', 800)
    y = await P.ev("(() => { const h = document.querySelector('[data-room1=\"holo\"]'); return { year: h.dataset.year, on: [...h.querySelectorAll('[data-year].is-on')].map((b) => b.dataset.year), title: h.querySelector('.holo-panel__title').textContent }; })()")
    expect(tag, y['year'] == '2027' and y['on'] == ['2027'] and '2027' in y['title'], 'ランキング：開いたときは 2027（選択中が分かる）', y)
    await shot(P, f'{tag}_ranking_2027')
    RK = "(() => { const h = document.querySelector('[data-room1=\"holo\"]'); return { year: h.dataset.year, title: h.querySelector('.holo-panel__title').textContent, rows: [...h.querySelectorAll('[data-holo=\"list\"] li')].map((li) => li.innerText.replace(/\\s+/g, ' ').trim()), on: [...h.querySelectorAll('[data-year].is-on')].map((b) => b.dataset.year), live: DHT.interior.holoSource.last.status }; })()"
    await tap(P, '[data-room1="holo"] [data-year="2025"]')
    r25 = await P.ev(RK)
    expect(tag, r25['on'] == ['2025'] and r25['rows'][0] == 'TOTAL 1,205' and 'Cさん（🐵）' in r25['rows'][1] and r25['rows'][1].endswith('601') and 'その他の人' in r25['rows'][2] and r25['rows'][2].endswith('604') and len(r25['rows']) == 3, 'ランキング 2025：TOTAL 1,205・Cさん 601・その他の人 604（架空の順位なし）', r25)
    await shot(P, f'{tag}_ranking_2025')
    await tap(P, '[data-room1="holo"] [data-year="2026"]')
    r26 = await P.ev(RK)
    expect(tag, r26['on'] == ['2026'] and r26['rows'][0] == 'TOTAL 1,531' and [x.split()[0] for x in r26['rows'][1:4]] == ['1', '2', '3'] and [x.split()[-1] for x in r26['rows'][1:]] == ['551', '538', '296', '146'] and len(r26['rows']) == 5, 'ランキング 2026：TOTAL 1,531・上位 3 名とその他 146', r26)  # 【Rank2026】確定値（旧：COMING SOON だけ）
    await shot(P, f'{tag}_ranking_2026')
    await tap(P, '[data-room1="holo"] [data-year="2027"]')
    r27 = await P.ev(RK)
    expect(tag, r27['on'] == ['2027'] and r27['rows'] and r27['rows'][0] != 'COMING SOON', 'ランキング 2027：現行の表示に戻る', r27)
    await tap(P, '[data-room1="holo"] [data-year="2025"]')
    await portal_open(P)
    await tap(P, '#holo-portal [data-item="ranking"]', 800)
    rr = await P.ev(RK)
    expect(tag, rr['on'] == ['2027'], 'ランキング：開き直すと 2027', rr)
    await P.ev("DHT.portal.close()")
    # ---------------- Phase 4：リンさんの音声 ----------------
    await P.ev("DHT.timeControl.set(1275)")
    await pg.wait_for_timeout(1200)
    await P.ev("DHT.interior.jumpTo('room1')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['rin'])
    nn, s = await P.talk('rin')
    sub = await P.ev("DHT.interior.talk ? DHT.interior.talk.ch.schedule.dialogue : null")
    expect(tag, s and s['voiceId'] == 'Rin_2100_u038' and s['status'] == 'playing' and sub == '今日のことを一行だけ残して、明日の予定を確認します。一行にできないほど色々ありましたが。。。', 'リンさん 21:15：再収録 Rin_2100_u038 を再生・字幕は同じ', [nn, s, sub])
    await P.close_talk()
    # ---------------- 追加：列車の D 10:00 は Room 3（Lock しない） ----------------
    await P.ev("DHT.timeControl.set(600)")
    await pg.wait_for_timeout(1300)
    d = await P.ev("(() => { const I = DHT.interior; const c = (id) => I.characters[id].schedule; return { d: c('pony')?.location, dSleep: c('pony')?.sleeping, a: c('cat')?.sleeping, sy: kindOf = c('tiger')?.sleeping, lock: I.access.isLocked('room3') }; })()".replace('kindOf = ', ''))
    if kind == 'train':
        expect(tag, d['d'] == 'Room3' and not d['dSleep'] and d['a'] and d['sy'] and d['lock'] is False, '列車 10:00：D は Room3 で起きている・A と Sy は二度寝・Room3 は Lock しない', d)
        await P.ev("DHT.interior.jumpTo('room3')")
        await pg.wait_for_timeout(1500)
        await P.wait_models(['pony', 'cat', 'tiger'])
        await P.look(5.9, 2.6, 4.3, 0.8, -14, f'{tag}_room3_1000_d_awake')
    else:
        expect(tag, d['d'] == 'Dining & Lounge', '船 10:00：D は Dining & Lounge のまま', d)
    # ---------------- Phase 5：通常日は額なし ----------------
    ev = await P.ev("DHT.interior.events ? DHT.interior.events.snapshot() : null")
    expect(tag, ev and not ev['kakizomeVisible'], '書き初めの額：元日以外は出ない', ev)
    # ---------------- Phase 6：DEMURE BREAKER ----------------
    await P.ev("DHT.timeControl.reset ? DHT.timeControl.reset() : null")
    await portal_open(P)
    await tap(P, '#holo-portal [data-item="game"]')
    await tap(P, '#holo-portal [data-item="game-play"][data-game="demure-breaker"]', 1500)
    await pg.wait_for_function("DHT.portal.game && DHT.portal.game.screen === 'stage'", timeout=30000)
    gs = await P.ev(GSNAP)
    host = await P.ev("({ held: DHT.audio.bgm.held, media: DHT.audio.mediaKind })")
    expect(tag, gs['screen'] == 'stage' and host['held'] and host['media'] == 'game', 'ゲーム：開くと車内の BGM を止める（重ねない）', [host, gs['audio']['bgmHandle']])
    await pg.wait_for_timeout(1500)
    gs = await P.ev(GSNAP)
    expect(tag, gs['audio']['bgmHandle'], 'ゲーム：BGM（Demure Breaker.mp3）を再生', gs['audio']['log'][-5:])
    await shot(P, f'{tag}_game_stage_select')
    # 設定：記録のリセット（長押しを途中で離す → 取り消し、2 秒 → 確認 → キャンセル → 2 秒 → OK）
    await tap(P, '#demure-breaker [data-act="settings"]')
    box = await pg.locator('#demure-breaker [data-hold="stage"]').bounding_box()
    cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    await pg.mouse.move(cx, cy); await pg.mouse.down(); await pg.wait_for_timeout(800); await pg.mouse.up()
    s1 = await P.ev(GSNAP)
    expect(tag, not s1['confirmOpen'] and s1['stats']['holdCancels'] >= 1 and s1['records'].get('japan-geography', {}).get('highScore') == 7, 'ゲーム設定：0.8 秒で離すと取り消し（確認も開かない）', s1['stats'])
    await pg.mouse.move(cx, cy); await pg.mouse.down(); await pg.wait_for_timeout(1000)
    await shot(P, f'{tag}_game_reset_holding')
    await pg.wait_for_timeout(1300); await pg.mouse.up()
    s2 = await P.ev(GSNAP)
    ct = await P.ev("document.querySelector('#demure-breaker [data-dbg=\"confirm\"]').innerText")
    expect(tag, s2['confirmOpen'] and '日本地理' in ct and 'DIALOGUE COLLECTION' in ct, 'ゲーム設定：2 秒の長押し → 確認（対象のステージを明示）', ct)
    await shot(P, f'{tag}_game_reset_confirm')
    await tap(P, '#demure-breaker [data-act="confirm-cancel"]')
    s3 = await P.ev(GSNAP)
    expect(tag, not s3['confirmOpen'] and s3['records'].get('japan-geography', {}).get('highScore') == 7, 'ゲーム設定：キャンセル → 記録はそのまま', s3['records'])
    await tap(P, '#demure-breaker [data-act="stage-select"]')
    # プレイ
    await tap(P, '#demure-breaker [data-act="start"]', 200)
    await pg.wait_for_timeout(600)
    c0 = await P.ev("(() => ({ count: !document.querySelector('#demure-breaker [data-dbg=\"count\"]').hidden, text: document.querySelector('#demure-breaker [data-dbg=\"count\"]').textContent, phase: DHT.portal.game.game.phase, rem: DHT.portal.game.game.remainingMs() }))()")
    expect(tag, c0['count'] and c0['phase'] == 'ready' and c0['rem'] == 100000, 'カウントダウン中は計らない（100 秒のまま）', c0)
    await pg.wait_for_function("DHT.portal.game.game && DHT.portal.game.game.phase === 'select'", timeout=10000)
    await pg.wait_for_timeout(700)
    b = await P.ev(GSNAP)
    expect(tag, b['screen'] == 'battle' and len(b['game']['cards']) == 3 and any(t in ('EASY', 'NORMAL') for t in b['game']['cards']), '敵カード 3 枚（少なくとも 1 枚は EASY / NORMAL）', b['game'])
    hud = await P.ev("(() => [...document.querySelectorAll('#demure-breaker .dbg__hud small')].map((s) => s.textContent))()")
    expect(tag, hud == ['STAGE', 'TIME', 'LIFE', 'SCORE', 'HIGH SCORE'], 'HUD：ステージ・残り時間・ライフ（数値 + ゲージ）・スコア・ハイスコア', hud)
    await shot(P, f'{tag}_game_cards')
    await tap(P, '#demure-breaker [data-act="card"][data-slot="0"]')
    q = await P.ev(GSNAP)
    opts = await P.ev("[...document.querySelectorAll('#demure-breaker [data-act=\"answer\"]')].map((b) => b.dataset.key)")
    expect(tag, q['screen'] == 'quiz' and sorted(opts) == ['A', 'B', 'C', 'D'], '四択：問題文と 4 つの選択肢', [q['game']['current'], opts])
    await shot(P, f'{tag}_game_quiz')
    ans = q['game']['current']['answer']
    # 連打：同じ正解を 2 回すばやく
    await P.ev("(k) => { const b = document.querySelector(`#demure-breaker [data-act=\"answer\"][data-key=\"${k}\"]`); b.click(); b.click(); }", ans)
    await pg.wait_for_timeout(250)
    f1 = await P.ev(GSNAP)
    expect(tag, f1['game']['correct'] == 1 and f1['stats']['rejectedAnswers'] >= 0 and f1['game']['score'] in (1, 2), '連打しても 1 回だけ加算', f1['game'])
    await shot(P, f'{tag}_game_correct')
    se = [x for x in f1['audio']['log'] if x['type'] == 'se']
    expect(tag, any(x['id'] == 'correct' for x in se) and sum(1 for x in se if x['id'].startswith('defeat')) == 1, '正解：正解.mp3 + 撃破音 1 回', se[-4:])
    await pg.wait_for_function("DHT.portal.game.game.phase === 'select'", timeout=5000)
    await tap(P, '#demure-breaker [data-act="card"][data-slot="1"]')
    q2 = await P.ev(GSNAP)
    wrongk = [k for k in ['A', 'B', 'C', 'D'] if k != q2['game']['current']['answer']][0]
    life0 = q2['game']['life']
    await P.ev("(k) => document.querySelector(`#demure-breaker [data-act=\"answer\"][data-key=\"${k}\"]`).click()", wrongk)
    w = await P.ev(GSNAP)
    wv = await P.ev("(() => ({ shake: document.getElementById('demure-breaker').classList.contains('is-shake'), right: !!document.querySelector('#demure-breaker .dbg__opt.is-correct'), verdict: document.querySelector('#demure-breaker [data-dbg=\"verdict\"]')?.innerText ?? '', screen: DHT.portal.game.screen, phase: DHT.portal.game.game?.phase, life: DHT.portal.game.game?.life }))()")
    if not wv['verdict']: await shot(P, f'{tag}_debug_wrong')
    expect(tag, w['game']['life'] < life0 and wv['shake'] and wv['right'] and '正解：' in wv['verdict'], '不正解：ライフ減少・揺れ・正しい選択肢を表示', [life0, w['game']['life'], wv])
    await shot(P, f'{tag}_game_wrong')
    await pg.wait_for_function("DHT.portal.game.game.phase === 'select'", timeout=5000)
    # 怪人デミュール：撃破演出
    # 【DemureBreaker:art】本番の ENEMIES の怪人（art 設定つき）を使う（旧：怪人の設定を QA に直書き。art がないため使えなくなった）
    await P.ev("import(new URL('js/games/demurebreaker/config.js', location.href).href).then((m) => { window.__dbBoss = m.ENEMIES.find((e) => e.id === 'kaijin-demure'); })")
    await P.ev("(() => { const ui = DHT.portal.game; const g = ui.game; const E = g.cards[0].enemy.constructor; g.maxTier = 4; g.cards = [0, 1, 2].map((i) => ({ slot: i, enemy: i === 1 ? window.__dbBoss : g.cards[i].enemy })); ui._renderBattle(); })()")
    await shot(P, f'{tag}_game_cards_boss')
    await tap(P, '#demure-breaker [data-act="card"][data-slot="1"]')
    q3 = await P.ev(GSNAP)
    # 解答 → 次の 3 枚までの時間はページの中で測る（スクリーンショットの時間を含めない）
    timing = asyncio.ensure_future(P.ev("(k) => new Promise((res) => { const ui = DHT.portal.game; const t0 = performance.now(); document.querySelector(`#demure-breaker [data-act=\"answer\"][data-key=\"${k}\"]`).click(); const iv = setInterval(() => { if (ui.game.phase === 'select') { clearInterval(iv); res(performance.now() - t0); } }, 15); })", q3['game']['current']['answer']))
    await pg.wait_for_timeout(250)
    await shot(P, f'{tag}_game_boss_defeat')
    dt_boss = await timing
    bs = await P.ev(GSNAP)
    expect(tag, bs['game']['score'] >= 10 and any(x.get('id') == 'defeatDemure' for x in bs['audio']['log']) and dt_boss <= 1600, '怪人撃破：+10・専用の撃破音・演出は 1.5 秒以内で次へ', [bs['game']['score'], round(dt_boss)])
    # 残り 10 秒の警告
    await P.ev(f"(() => {{ const g = {ENGINE}; g.startedAt -= (g.remainingMs() - 11500); }})()")
    beeps0 = (await P.ev(GSNAP))['audio']['beeps']
    await pg.wait_for_timeout(3200)
    warn = await P.ev("(() => ({ warn: document.querySelector('#demure-breaker .dbg__hudtime').classList.contains('is-warn'), t: document.querySelector('#demure-breaker [data-hud=\"time\"]').textContent, beeps: DHT.portal.game.audio.beeps }))()")
    expect(tag, warn['warn'] and int(warn['t']) <= 10 and warn['beeps'] - beeps0 >= 2, '残り 10 秒：タイマーが赤・毎秒の電子音', [beeps0, warn])
    await shot(P, f'{tag}_game_warning')
    # 時間切れ（選択中に 0 秒）
    await pg.wait_for_function("DHT.portal.game.screen === 'result'", timeout=20000)
    rs = await P.ev(GSNAP)
    res = rs['result']
    expect(tag, res['reason'] == 'timeup' and not rs['audio']['bgmPlaying'] and any(x.get('id') == 'timeUp' for x in rs['audio']['log']), 'TIME UP：BGM 停止・タイムアップ.wav', [res, rs['audio']['log'][-4:]])
    expect(tag, rs['records']['japan-geography']['playCount'] == 3 and rs['records']['japan-geography']['highScore'] == max(7, res['score']) and res['newRecord'] == (res['score'] > 7), '記録：PLAY COUNT +1・HIGH SCORE・NEW RECORD', [rs['records'], res['score'], res['newRecord']])
    rt = await P.ev("document.querySelector('#demure-breaker .dbg__result').innerText")
    expect(tag, all(k in rt for k in ['TIME UP', '日本地理', 'HIGH SCORE', '正解数', '不正解数', '正答率', '最大連続正解', '敵の種類別撃破数', '怪人デミュール']), 'リザルト：必要な項目', rt[:200])
    await shot(P, f'{tag}_game_result_timeup')
    # リトライ → 初期化 → 怪人に不正解で即ゲームオーバー
    await tap(P, '#demure-breaker [data-act="retry"]', 300)
    await pg.wait_for_function("DHT.portal.game.game && DHT.portal.game.game.phase === 'select'", timeout=10000)
    r0 = await P.ev(GSNAP)
    expect(tag, r0['game']['life'] == 10 and r0['game']['score'] == 0 and r0['game']['maxTier'] == 'NORMAL' and r0['game']['remainingMs'] > 99000 and all(v == 0 for v in r0['game']['asked'].values()), 'RETRY：ライフ・スコア・時間・解禁状況・出題履歴を初期化', r0['game'])
    # 【Final:balance】怪人への不正解は即 GAME OVER ではなくライフ -7 → ライフ 7 から 0 にして GAME OVER を確かめる（旧：ライフ 10 のまま即 GAME OVER）
    await P.ev("(() => { const ui = DHT.portal.game; const g = ui.game; g.life = 7; g.cards = [0, 1, 2].map((i) => ({ slot: i, enemy: i === 2 ? window.__dbBoss : g.cards[i].enemy })); ui._renderBattle(); })()")
    await tap(P, '#demure-breaker [data-act="card"][data-slot="2"]')
    q4 = await P.ev(GSNAP)
    wk = [k for k in ['A', 'B', 'C', 'D'] if k != q4['game']['current']['answer']][0]
    await tap(P, f'#demure-breaker [data-act="answer"][data-key="{wk}"]', 100)
    await pg.wait_for_function("DHT.portal.game.screen === 'result'", timeout=8000)
    go = await P.ev(GSNAP)
    expect(tag, go['result']['reason'] == 'gameover' and go['result']['life'] == 0 and any(x.get('id') == 'gameOver' for x in go['audio']['log']), '怪人デミュールに不正解（ライフ 7 → 0）→ GAME OVER・ゲームオーバー.wav', go['result'])
    await shot(P, f'{tag}_game_result_gameover')
    # 途中退出：プレイ中に ✕ → ステージ選択（記録しない）→ EXIT GAME → 車内の BGM へ
    await tap(P, '#demure-breaker [data-act="retry"]', 300)
    await pg.wait_for_function("DHT.portal.game.game && DHT.portal.game.game.phase === 'select'", timeout=10000)
    pc0 = (await P.ev(GSNAP))['records']['japan-geography']['playCount']
    await tap(P, '#demure-breaker .dbg__hud [data-act="quit"]')
    q5 = await P.ev(GSNAP)
    expect(tag, q5['screen'] == 'stage' and q5['records']['japan-geography']['playCount'] == pc0, '途中退出：ステージ選択へ・記録しない', [q5['screen'], pc0])
    # 記録のリセット（OK）：ほかのデータは変わらない
    await tap(P, '#demure-breaker [data-act="settings"]')
    box = await pg.locator('#demure-breaker [data-hold="all"]').bounding_box()
    await pg.mouse.move(box['x'] + 20, box['y'] + box['height'] / 2); await pg.mouse.down(); await pg.wait_for_timeout(2400); await pg.mouse.up()
    await tap(P, '#demure-breaker [data-act="confirm-ok"]')
    rz = await P.ev("(() => ({ rec: localStorage.getItem('forestSchoolExpress.demureBreaker.records.v2'), audio: localStorage.getItem('forestSchoolExpress.audioSettings.v1'), coll: DHT.collection.summary().total }))()")
    expect(tag, rz['rec'] is None and rz['audio'] == other0['audio'] and rz['coll'] == 365, '全ステージの記録のリセット：ゲームの記録だけ消える', rz)
    await tap(P, '#demure-breaker [data-act="stage-select"]')
    await tap(P, '#demure-breaker [data-act="exit"]', 900)
    ex = await P.ev("({ game: DHT.portal.snapshot().gameOpen, view: DHT.portal.snapshot().view, held: DHT.audio.bgm.held, media: DHT.audio.mediaActive, hidden: document.getElementById('demure-breaker').hidden, gameBgm: DHT.portal.game.audio.bgmPlaying })")
    expect(tag, ex['game'] is None and ex['view'] == 'game' and not ex['held'] and not ex['media'] and ex['hidden'] and not ex['gameBgm'], 'EXIT GAME：ゲーム一覧へ戻る・ゲームの BGM 停止・車内の BGM を再開', ex)
    await P.ev("DHT.portal.close()")
    await P.runtime(tag)
    await P.close()

async def news_fail(browser, kind):
    tag = f'{kind}-{VP}-newsfail'
    log(f'== {tag}')
    for mode in ('abort', 'badjson'):
        P = Page(browser, tag)
        km = '200' if kind == 'train' else '1500'
        pg = await P.open(f'?date=2027-01-05&km={km}&prev={km}', news=mode)
        await P.ev("localStorage.removeItem('dht.news.lastGood.v1')")
        await P.board(kind)
        await pg.wait_for_function("DHT.interior.newsSource.last.status !== 'loading'", timeout=60000)
        st = await P.ev("(() => ({ status: DHT.interior.newsSource.last.status, items: DHT.interior.newsSource.last.items, failures: DHT.interior.newsSource.failures, active: DHT.interior.active }))()")
        expect(tag, st['active'] and st['failures'] >= 1 and st['status'] in ('error', 'cached'), f'ニュース：通信失敗（{mode}）でもアプリは動く', st)
        if mode == 'abort':
            await P.ev("DHT.interior.jumpTo('lounge')")
            await pg.wait_for_timeout(1000)
            hp = await P.ev("(() => { const H = DHT.interior.hologram; const i = H.signage.slides.findIndex((s) => s.kind === 'news'); H.slide = i; H.slideT = 0; H.fade = 1; H._draw(); return [H.group.position.x, H.group.position.z]; })()")
            await P.look(hp[0], hp[1] + 2.3, hp[0], hp[1], 8, f'{tag}_hologram_news_error', wait=1200)
        # 直近の正常なニュースの維持：成功 → 失敗
        await P.ev("(() => { const s = DHT.interior.newsSource; s.good = { items: ['A1', 'B2'], updatedAt: null }; return s.load(); })()")
        await pg.wait_for_timeout(500)
        st2 = await P.ev("({ status: DHT.interior.newsSource.last.status, items: DHT.interior.newsSource.last.items })")
        expect(tag, st2['status'] == 'cached' and st2['items'] == ['A1', 'B2'], f'ニュース：一時的な失敗（{mode}）では直近の正常なニュースを維持', st2)
        await P.runtime(f'{tag}-{mode}')
        await P.close()

async def newyear(browser):
    tag = f'newyear-{VP}'
    log(f'== {tag}')
    P = Page(browser, tag)
    pg = await P.open('?date=2027-01-01&km=200&prev=200')
    await P.board('train')
    await P.ev("DHT.interior.jumpTo('room2')")
    await pg.wait_for_timeout(1800)
    await P.wait_models(['dog', 'duck'])
    await pg.wait_for_timeout(800)
    ev = await P.ev("DHT.interior.events.snapshot()")
    mode = await P.ev("(() => { const I = DHT.interior; return { dog: I.characters.dog.schedule?.dialogue, loc: I.characters.dog.schedule?.location, duck: I.characters.duck.schedule?.location }; })()")
    expect(tag, ev['kakizomeVisible'] and '脱淑入変' in (mode['dog'] or '') and mode['loc'] == 'Room2' and mode['duck'] == 'Room2', '元日：Yさんの書き初めの会話と同時に額を表示', [ev, mode])
    k = ev['kakizomeWorld']
    await P.look(k[0] - 1.25, k[2] + 0.55, k[0], k[2], -14, f'{tag}_kakizome_front')
    await P.look(-1.2, 2.6, 1.7, 0.9, -12, f'{tag}_kakizome_surroundings')
    await P.look(k[0] - 0.75, k[2] + 0.05, k[0], k[2], -20, f'{tag}_kakizome_closeup')
    for cid in ('dog', 'duck'):
        nn, s = await P.talk(cid)
        expect(tag, nn['target'] == cid and s and s['charId'] == cid, f'元日：{cid} に話しかけられる（額が操作を妨げない）', [nn, s])
        await P.close_talk()
        if VP == 'pc': await pg.keyboard.press('Escape')
    # TIME SETTINGS で時刻を変えても元日のまま（日付の判定は変えない）
    for m in (180, 900, 1380):
        await P.ev(f"DHT.timeControl.set({m})")
        await pg.wait_for_timeout(1200)
        e2 = await P.ev("DHT.interior.events.snapshot().kakizomeVisible")
        expect(tag, e2, f'元日：TIME SETTINGS {m // 60:02d}:{m % 60:02d} でも額を表示（元日の会話は終日）', e2)
    # 当たり判定：プレイヤーの移動を妨げない（額の場所に collider が無い）
    col = await P.ev("(() => { const I = DHT.interior; const k = I.events.kakizome.root.position; return I.colliders.filter((c) => c.enabled !== false && c.min.x < k.x + 0.2 && c.max.x > k.x - 0.2 && c.min.z < k.z + 0.2 && c.max.z > k.z - 0.2).map((c) => c.name); })()")
    expect(tag, col == ['room2:bench'], '額は collider を足さない（ベンチの既存の当たり判定だけ）', col)
    await P.runtime(tag)
    await P.close()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        jobs = []
        if ONLY in (None, 'train', 'ship'):
            for kind in (['train', 'ship'] if not ONLY else [ONLY]):
                jobs.append(('run', kind))
        if ONLY in (None, 'newyear'): jobs.append(('newyear', None))
        if ONLY in (None, 'newsfail'): jobs.append(('newsfail', 'train'))
        for j, kind in jobs:
            try:
                if j == 'run': await run(browser, kind)
                elif j == 'newyear': await newyear(browser)
                else: await news_fail(browser, kind)
            except Exception as e:
                expect(f'{j}-{kind}-{VP}', False, f'exception {e!r}')
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['meta']['passed'] = sum(1 for c in R['checks'] if c['ok'])
    R['meta']['total'] = len(R['checks'])
    save()
    log(f"done {R['meta']['passed']}/{R['meta']['total']}")

asyncio.run(main())
