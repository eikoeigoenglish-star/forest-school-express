"""【Final】FINAL フェーズのブラウザ確認（PC 1440×900・スマートフォン 390×844 のエミュレーション）
Usage: python3 -I tests/qa/qa_final_browser.py <url> <out_dir> only=items|game|special|ranking vp=pc|sp
  共通部分（Page・ニュースの GAS のモック・tap など）は tests/qa/qa_demure_browser.py の先頭（async def run の前まで）を読み込んで使う。
  items   … 列車・船の 18 か所の私物（2026-12-31 / 2027-01-01 / 2027-01-02 の切り替え・TIME SETTINGS・左右・全時間帯の重なり・二重生成・raycast）
  game    … DEMURE BREAKER（ステージ選択・築地市場・新パラメーター・正解 / 不正解・記録の分離・3D 復帰）
  special … DIALOGUE COLLECTION の SPECIAL DIALOGUES（公開前・公開後・再生・365 件・履歴）
  ranking … ホログラムの DOHENTAI RANKING 2027 の TOTAL（showcase=1：DHT API も受領したレスポンスでモック）
"""
import sys, os, json, time, asyncio, math

HERE = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(HERE, 'qa_demure_browser.py'), encoding='utf-8').read()
exec(compile(_src[:_src.index('async def run(browser, kind):')], 'qa_demure_browser.py', 'exec'))
PATH = f'{OUT}/final_qa_results_{ONLY}_{VP}.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'data': {}, 'meta': {'base': BASE, 'vp': VP, 'only': ONLY, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False, default=str)[:600] if data is not None else ""}')
        log('  FAIL', tag, msg, json.dumps(data, ensure_ascii=False, default=str)[:800] if data is not None else '')
    else:
        log('  ok  ', tag, msg)
    save()


async def at(P, hhmm, wait=1200):
    """【GLBProps】schedule clock を hhmm（"HHMM"）へ。DHT.debug.setTime は "HHMM" だけを受け付ける
    （旧：P.at('10:00') … 'HH:MM' は不正な値として黙って無視され、時刻が変わっていなかった）。変わったことを確かめる"""
    ok = await P.ev(f"DHT.debug.setTime('{hhmm}')")
    await P.pg.wait_for_timeout(wait)
    m = await P.ev("DHT.interior?.placer?.minute ?? null")
    want = int(hhmm[:2]) * 60 + int(hhmm[2:])
    if ok is not True or m != want:
        expect(f'time-{VP}', False, f'schedule clock を {hhmm} にできない', {'ok': ok, 'placerMinute': m})

PSNAP = "DHT.interior.personal.snapshot()"
SHIP_KM = 1500

# 私物の近くから見る（アイテムの位置から部屋の中央の方へ d m 離れ、アイテムを見下ろす）
VIEW = """(s) => { const I = DHT.interior; const it = I.personal.snapshot().items.find((x) => x.id === s.id); const [x, y, z] = it.world;
  const P = { ...s.from }; I.teleport(P.x, P.z, Math.atan2(-(x - P.x), -(z - P.z))); I.viewPitch = s.pitch * Math.PI / 180; I.update(0); return it; }"""
VIEWS = {
    # [視点の位置（x, z）, pitch]（その部屋の中から私物が見える位置。住人・家具の陰にならない側）
    'train:rin': ((-5.1, 1.2), -34), 'train:monkey': ((-0.6, 0.95), -26), 'train:squirrel': ((-0.6, 0.85), -26), 'train:duck': ((-0.3, 1.45), -40),
    'train:dog': ((0.55, 1.6), 4), 'train:cat': ((3.5, 1.1), -30), 'train:pony': ((3.45, 2.0), -32), 'train:tiger': ((4.85, 1.6), 4), 'train:rabbit': ((5.0, 1.0), -26),
    'ship:rin': ((-3.0, 1.5), -36), 'ship:monkey': ((2.4, 1.7), -30), 'ship:squirrel': ((2.9, 1.7), -30), 'ship:duck': ((2.1, 6.6), -40),
    'ship:dog': ((-2.7, 6.3), 4), 'ship:cat': ((-2.9, 6.5), -36), 'ship:pony': ((1.9, 6.4), -36), 'ship:tiger': ((2.6, 6.3), 4), 'ship:rabbit': ((-1.6, 6.6), -34),
}

async def board_at(P, kind, date, debug=False):
    km = SHIP_KM if kind == 'ship' else 200
    pg = await P.open(f'?date={date}&km={km}&prev={km}' + ('&debug=1' if debug else ''))  # debug=1：DHT.debug.setTime（全時間帯の確認）
    await P.board(kind)
    return pg

async def items(browser):
    for kind in OPT.get('kinds', 'train,ship').split(','):  # kinds=ship：船だけ
        tag = f'items-{kind}-{VP}'
        log('==', tag)
        # 1) 2026-12-31 / 2027-01-01：出さない（2027-01-01 の列車は既存の元日の額のまま）
        if kind == 'train':
            for date, mode in (('2026-12-31', 'prelaunch'), ('2027-01-01', 'newyear')):
                P = Page(browser, tag)
                await board_at(P, kind, date)
                s = await P.ev(PSNAP)
                ev = await P.ev("DHT.interior.events.snapshot()")
                expect(tag, not s['visible'] and s['builds'] == 0, f'{date}：私物は出さない（作りもしない）', s)
                if date == '2027-01-01':
                    expect(tag, ev['kakizomeVisible'], '2027-01-01：既存の元日の書き初めの額（ベンチに立てかけ）はそのまま', ev)
                    await P.ev("DHT.interior.jumpTo('room2')")
                    await P.look(0.6, 1.95, 1.9, 1.2, -8, f'{tag}_kakizome_0101_bench')
                for m in (360, 1320):
                    await P.ev(f"DHT.timeControl.set({m})")
                    await P.pg.wait_for_timeout(500)
                    s2 = await P.ev(PSNAP)
                    expect(tag, not s2['visible'], f'{date}：TIME SETTINGS {m // 60:02d}:00 でも出さない', s2['visible'])
                await P.runtime(f'{tag}-{date}')
                await P.close()
        # 2) 2027-01-02：9 か所を常設
        P = Page(browser, tag)
        pg = await board_at(P, kind, '2027-01-02', debug=True)
        await P.wait_models(['rin', 'monkey', 'squirrel', 'duck', 'dog', 'cat', 'pony', 'tiger', 'rabbit'])
        await at(P, '1000', 1500)
        s = await P.ev(PSNAP)
        expect(tag, s['visible'] and s['count'] == 9 and s['builds'] == 1 and all(i['visible'] for i in s['items']), '2027-01-02：9 か所を表示', [s['count'], s['builds'], s['meshes']])
        expect(tag, s['meshes'] <= 30, f'軽量：私物 9 か所の Mesh は {s["meshes"]} 個（GLB・大きな画像なし）', s['meshes'])
        ev = await P.ev("DHT.interior.events.snapshot()")
        expect(tag, not ev['kakizomeVisible'], '2027-01-02：元日の額（ベンチ）は出さない（壁の額だけ）', ev)
        # 本人の席（c.homeSeat）が personalitems.js の OWNER_SEATS と同じで、左右が本人の向きの基準どおり
        side = await P.ev("""(v) => import(new URL('js/interior/personalitems.js', location.href).href).then((m) => {
            const I = DHT.interior; const out = [];
            for (const it of m.PERSONAL_ITEMS[v]) { if (!it.side) continue; const o = m.ownerOf(it); const c = I.characters[o]; const hs = c.homeSeat;
              const ref = m.OWNER_SEATS[v][o]; const rel = m.relativeToSeat(hs, it.x, it.z);
              out.push({ id: it.id, side: it.side, right: +rel.right.toFixed(3), seatDiff: +Math.hypot(hs.x - ref.x, hs.z - ref.z).toFixed(4), facingDiff: +Math.abs(hs.facing - ref.facing).toFixed(4) }); }
            return out; })""", kind)
        expect(tag, all(x['seatDiff'] < 0.01 and x['facingDiff'] < 0.01 for x in side), '左右の基準：本人の席・向き（c.homeSeat）と一致', side)
        expect(tag, all((x['right'] > 0) == (x['side'] == 'right') for x in side), '左右：本人から見た左右（カメラの左右ではない）', side)
        # raycast・collider なし（話しかけ・移動を妨げない）
        rc = await P.ev("""(() => { const I = DHT.interior; let n = 0, bad = 0; for (const b of I.personal.built) b.root.traverse((o) => { if (o.isMesh) { n++; if (o.raycast.toString().length > 20) bad++; } });
            const cols = I.colliders.filter((c) => /personal/.test(c.name || '')).length; return { n, bad, cols }; })()""")
        expect(tag, rc['bad'] == 0 and rc['cols'] == 0, '私物は raycast・当たり判定なし', rc)
        # 3) TIME SETTINGS で時刻を変えても出たまま
        for m in (0, 360, 720, 1320):
            await P.ev(f"DHT.timeControl.set({m})")
            await pg.wait_for_timeout(400)
            s2 = await P.ev(PSNAP)
            expect(tag, s2['visible'] and s2['builds'] == 1, f'TIME SETTINGS {m // 60:02d}:00 でも表示（作り直さない）', [s2['visible'], s2['builds']])
        await P.ev("DHT.timeControl.reset?.()")
        # 4) 全時間帯（15 分ごと 96 回）：住人と重ならない・私物は動かない
        over = await P.ev("""async () => { const I = DHT.interior; const pm = await import(new URL('js/interior/personalitems.js', location.href).href);
            const rp = await import(new URL('js/interior/residentplacement.js', location.href).href); const BR = rp.BODY_RADIUS;
            const zones = { Room1: 'room1', Room2: 'room2', Room3: 'room3', Room4: 'room4' }; const bad = []; let min = Infinity; let moved = 0; const first = JSON.stringify(I.personal.snapshot().items.map((i) => i.world));
            let applied = 0; // 【GLBProps】時刻が本当に変わった回数（旧：'HH:MM' を渡していて 1 回も変わっていなかった）
            for (let t = 0; t < 1440; t += 15) { DHT.debug.setTime(`${String(Math.floor(t / 60)).padStart(2, '0')}${String(t % 60).padStart(2, '0')}`); I.update(0.016); if (I.placer?.minute === t) applied++;
              const snap = I.residentPlacementSnapshot();
              for (const it of pm.PERSONAL_ITEMS[I.kind]) { const r = pm.ITEM_RADIUS[it.kind]; if (r == null) continue;
                for (const p of snap) { if (p.unplaced || !p.pos || p.roomId !== zones[it.room]) continue; const d = Math.hypot(p.pos[0] - it.x, p.pos[2] - it.z) - (BR[p.id] ?? 0.2) - r;
                  if (Math.abs((p.pos[1] ?? 0) - it.y) > 0.6) continue; min = Math.min(min, d); if (d < 0) bad.push({ t, id: it.id, who: p.id, d: +d.toFixed(3) }); } }
              if (JSON.stringify(I.personal.snapshot().items.map((i) => i.world)) !== first) moved++; }
            return { bad: bad.slice(0, 12), n: bad.length, min: +min.toFixed(3), moved, builds: I.personal.builds, applied }; }""")
        expect(tag, over['applied'] == 96 and over['n'] == 0 and over['moved'] == 0 and over['builds'] == 1, f'全時間帯（96 回・時刻が変わったことも確認）：住人と重ならない（最小のすき間 {over["min"]} m）・私物は動かない', over)
        await at(P, '1000', 1200)
        # 5) 近くから見る（昼）
        await P.ev("DHT.interior.player.group.visible = false")  # スクリーンショットだけ葉っぱ（プレイヤー）を隠す
        for it in s['items']:
            (x, z), pitch = VIEWS[it['id']]
            await P.ev(f"DHT.interior.jumpTo('{it['room'].lower()}')")
            await pg.wait_for_timeout(300)
            await P.ev(VIEW, {'id': it['id'], 'from': {'x': x, 'z': z}, 'pitch': pitch})
            await pg.wait_for_timeout(1300)
            await P.ev("(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = 'hidden'; })()")
            await pg.screenshot(path=f'{OUT}/{tag}_{it["id"].replace(":", "_")}_day.png')
        # 夜（照明の変化に合わせて暗くなる）：Room の 1 枚ずつ
        await at(P, '2230', 1500)
        for it in [i for i in s['items'] if i['id'] in (f'{kind}:monkey', f'{kind}:tiger', f'{kind}:dog')]:
            (x, z), pitch = VIEWS[it['id']]
            await P.ev(f"DHT.interior.jumpTo('{it['room'].lower()}')")
            await P.ev(VIEW, {'id': it['id'], 'from': {'x': x, 'z': z}, 'pitch': pitch})
            await pg.wait_for_timeout(1300)
            await pg.screenshot(path=f'{OUT}/{tag}_{it["id"].replace(":", "_")}_night.png')
        await P.ev("DHT.interior.player.group.visible = true")
        # 6) 降りてもう一度乗る：二重に作らない
        await P.ev("DHT.boarding.leave()")
        await pg.wait_for_timeout(1500)
        await P.board(kind)
        s3 = await P.ev("(() => { const I = DHT.interior; let n = 0; I.scene.traverse((o) => { if (/^personal:/.test(o.name)) n++; }); return { n, builds: I.personal.builds, vis: I.personal.visible }; })()")
        expect(tag, s3['n'] == 9 and s3['vis'], '乗り直し・部屋の移動で私物を二重に作らない（シーンに 9 個）', s3)
        R['data'][tag] = {'items': s['items'], 'side': side, 'overlap': over}
        await P.runtime(tag)
        await P.close()

async def game(browser):
    tag = f'game-{VP}'
    log('==', tag)
    P = Page(browser, tag)
    pg = await board_at(P, 'train', '2027-01-05')
    await P.ev("localStorage.setItem('forestSchoolExpress.demureBreaker.records.v1', JSON.stringify({ version: 1, stages: { 'japan-geography': { highScore: 99, maxCombo: 9, playCount: 3, perfectRuns: 0 } } }))")
    await portal_open(P)
    await P.ev("DHT.portal.select('game')")
    await pg.wait_for_timeout(500)
    await P.ev("DHT.portal.openGame('demure-breaker')")
    await pg.wait_for_function("DHT.portal.game && DHT.portal.game.screen === 'stage'", timeout=20000)
    await pg.wait_for_timeout(600)
    st = await P.ev("[...document.querySelectorAll('#demure-breaker [data-stage]')].map((b) => [b.dataset.stage, b.innerText.replace(/\\s+/g, ' ')])")
    expect(tag, [x[0] for x in st] == ['japan-geography', 'tsukiji-market'], 'ステージ選択：日本地理・築地市場', st)
    hs = await P.ev("document.querySelector('#demure-breaker [data-rec=\"highScore\"]')?.textContent")
    expect(tag, hs == '0', '旧ルール（records.v1）の HIGH SCORE 99 を新ルールの表示に混ぜない', hs)
    await shot(P, f'{tag}_stage_select')
    await P.ev("document.querySelector('#demure-breaker details.dbg__rules').open = true")
    await pg.wait_for_timeout(300)
    await P.ev("document.querySelector('#demure-breaker details.dbg__rules').scrollIntoView({ block: 'start' })")
    await pg.wait_for_timeout(300)
    rules = await P.ev("document.querySelector('#demure-breaker [data-dbg=\"rules\"]').textContent")
    tbl = await P.ev("[...document.querySelectorAll('#demure-breaker .dbg__enemytable li')].map((l) => l.innerText.replace(/\\s+/g, ' '))")
    expect(tag, '即' not in rules and 'スコア -6・ライフ -7' in rules and '0 未満' in rules, 'ルール説明：新ルール（減点・下限 0・怪人 -6／-7・即 GAME OVER なし）', rules)
    expect(tag, len(tbl) == 5 and '+20' in tbl[4] and '-6' in tbl[4] and '-7' in tbl[4], '敵の表：正解 +・不正解（スコア／ライフ）', tbl)
    await shot(P, f'{tag}_rules')
    await tap(P, '#demure-breaker [data-stage="tsukiji-market"]')
    await tap(P, '#demure-breaker [data-act="start"]', 200)
    await pg.wait_for_function("DHT.portal.game.game && DHT.portal.game.game.phase === 'select'", timeout=10000)
    await pg.wait_for_timeout(600)
    # 5 種類の敵カード（新パラメーター）：3 枚 + 2 枚の 2 画面
    await P.ev("import(new URL('js/games/demurebreaker/config.js', location.href).href).then((m) => { window.__E = m.ENEMIES; })")
    cards = []
    for k, ids in enumerate(([0, 1, 2], [3, 4])):
        await P.ev("(ids) => { const ui = DHT.portal.game; const g = ui.game; g.maxTier = 4; g.cards = ids.map((i, s) => ({ slot: s, enemy: window.__E[i] })); ui._renderBattle(); }", ids)
        await pg.wait_for_timeout(700)
        cards += await P.ev("[...document.querySelectorAll('#demure-breaker .dbg__card')].map((c) => c.innerText.replace(/\\s+/g, ' '))")
        await shot(P, f'{tag}_cards_{k + 1}')
    exp = [('+1', '-1', '-1'), ('+2', '-1', '-2'), ('+5', '-2', '-3'), ('+10', '-3', '-5'), ('+20', '-6', '-7')]
    expect(tag, len(cards) == 5 and all(f'正解 {a}' in c and f'不正解 {b} ライフ {l}' in c for c, (a, b, l) in zip(cards, exp)), '5 種類の敵カード：正解 +／不正解 スコア −・ライフ −', cards)
    # 築地市場の出題（EASY のカード → 正解）
    await P.ev("(() => { const ui = DHT.portal.game; const g = ui.game; g.maxTier = 4; g.cards = [0, 2, 4].map((i, s) => ({ slot: s, enemy: window.__E[i] })); ui._renderBattle(); })()")
    await pg.wait_for_timeout(500)
    await tap(P, '#demure-breaker [data-act="card"][data-slot="0"]')
    q = await P.ev(GSNAP)
    expect(tag, q['screen'] == 'quiz' and q['game']['current']['questionId'].startswith('tsukiji-'), '築地市場の問題を出題', q['game']['current'])
    await shot(P, f'{tag}_tsukiji_quiz')
    s0 = q['game']['score']
    await P.ev("(k) => document.querySelector(`#demure-breaker [data-act=\"answer\"][data-key=\"${k}\"]`).click()", q['game']['current']['answer'])
    await pg.wait_for_timeout(250)
    f1 = await P.ev(GSNAP)
    vtxt = await P.ev("document.querySelector('#demure-breaker [data-dbg=\"verdict\"]').textContent")
    expect(tag, f1['game']['score'] == s0 + 1 and f1['game']['defeatCount'] == 1 and '撃破人数 +1' in vtxt, '正解：スコア +1・撃破人数 +1', [f1['game']['score'], f1['game']['defeatCount'], vtxt])
    await shot(P, f'{tag}_correct')
    await pg.wait_for_function("DHT.portal.game.game.phase === 'select'", timeout=5000)
    # 怪人デミュールに不正解：スコア -6（下限 0）・ライフ -7・即 GAME OVER ではない
    await P.ev("(() => { const ui = DHT.portal.game; const g = ui.game; g.score = 3; g.cards = [0, 4, 1].map((i, s) => ({ slot: s, enemy: window.__E[i] })); ui._renderBattle(); })()")
    await pg.wait_for_timeout(500)
    await tap(P, '#demure-breaker [data-act="card"][data-slot="1"]')
    q2 = await P.ev(GSNAP)
    life0 = q2['game']['life']
    wrongk = [k for k in 'ABCD' if k != q2['game']['current']['answer']][0]
    await P.ev("(k) => document.querySelector(`#demure-breaker [data-act=\"answer\"][data-key=\"${k}\"]`).click()", wrongk)
    await pg.wait_for_timeout(200)
    w = await P.ev(GSNAP)
    wv = await P.ev("(() => ({ verdict: document.querySelector('#demure-breaker [data-dbg=\"verdict\"]').textContent, fx: [...document.querySelectorAll('#demure-breaker .dbg__fxitem')].map((n) => n.className + ':' + n.textContent), pen: document.querySelector('#demure-breaker .dbg__hudscore').classList.contains('is-penalty') }))()")
    expect(tag, w['game']['score'] == 0 and w['game']['life'] == life0 - 7 and w['game']['phase'] != 'over' and w['game']['defeatCount'] == 1, '怪人に不正解：スコア 3 → 0（下限 0）・ライフ -7・GAME OVER ではない・撃破人数は減らない', w['game'])
    expect(tag, 'スコア -3' in wv['verdict'] and 'ライフ -7' in wv['verdict'] and any('penalty' in x for x in wv['fx']) and wv['pen'], '不正解の演出：減点（SCORE −）とライフ減少を表示', wv)
    await shot(P, f'{tag}_wrong_boss')
    await pg.wait_for_function("DHT.portal.game.game.phase === 'select'", timeout=5000)
    # もう一度怪人に不正解：ライフ 3 → 0 で GAME OVER
    await P.ev("(() => { const ui = DHT.portal.game; const g = ui.game; g.cards = [4, 0, 1].map((i, s) => ({ slot: s, enemy: window.__E[i] })); ui._renderBattle(); })()")
    await pg.wait_for_timeout(400)
    await tap(P, '#demure-breaker [data-act="card"][data-slot="0"]')
    q3 = await P.ev(GSNAP)
    wrongk = [k for k in 'ABCD' if k != q3['game']['current']['answer']][0]
    await P.ev("(k) => document.querySelector(`#demure-breaker [data-act=\"answer\"][data-key=\"${k}\"]`).click()", wrongk)
    await pg.wait_for_function("DHT.portal.game.screen === 'result'", timeout=8000)
    await pg.wait_for_timeout(600)
    res = await P.ev("(() => ({ end: document.querySelector('#demure-breaker [data-dbg=\"end\"]').textContent, score: document.querySelector('#demure-breaker [data-res=\"score\"]').textContent, kills: document.querySelector('#demure-breaker [data-res=\"defeatCount\"]').textContent }))()")
    expect(tag, res == {'end': 'GAME OVER', 'score': '0', 'kills': '1'}, 'ライフ 0 で GAME OVER。リザルトに撃破人数（換算）', res)
    await shot(P, f'{tag}_result')
    keys = await P.ev("({ v1: localStorage.getItem('forestSchoolExpress.demureBreaker.records.v1'), v2: JSON.parse(localStorage.getItem('forestSchoolExpress.demureBreaker.records.v2') || 'null') })")
    expect(tag, '"highScore":99' in (keys['v1'] or '') and keys['v2'] and keys['v2']['ruleVersion'] == 2 and 'tsukiji-market' in keys['v2']['stages'], '記録：新ルールは records.v2（ruleVersion 2・ステージ別）。旧記録 v1 は消さない', keys)
    await tap(P, '#demure-breaker [data-act="exit"]')
    await pg.wait_for_timeout(800)
    back = await P.ev("({ dbg: document.body.classList.contains('is-dbg'), open: !!DHT.portal.gameOpen })")
    expect(tag, not back['dbg'] and not back['open'], 'EXIT GAME：3D 画面へ戻る（is-dbg を外す）', back)
    await P.runtime(tag)
    await P.close()

async def special(browser):
    # 【Final:specialDate】公開判定の日付は ?date= ＞ GSS today（2026-12-19 02:05 のご指示）。旧：DHT.portal.now（端末の時計）を差し替えて確認
    tag = f'special-{VP}'
    log('==', tag)
    async def page(q):
        P = Page(browser, tag)
        pg = await P.open(q)
        await P.board('train') if 'km=' in q else None
        await pg.wait_for_function("(() => { try { return !!DHT.portal.getCollection()?.special; } catch { return false; } })()", timeout=30000)
        return P, pg
    async def coll(P, pg, name):
        await portal_open(P)
        await P.ev("DHT.portal.select('collection')")
        await pg.wait_for_timeout(500)
        await P.ev("document.querySelector('[data-coll=\"special\"]')?.scrollIntoView({ block: 'center' })")
        await pg.wait_for_timeout(300)
        await shot(P, f'{tag}_{name}')
        return await P.ev("(() => ({ total: document.querySelector('[data-coll=\"total\"]').textContent.replace(/\\s+/g, ' '), events: [...document.querySelectorAll('.coll__spevent')].filter((e) => ['prelaunch-2026', 'newyear-2027'].includes(e.dataset.event)).map((e) => ({ id: e.dataset.event, open: e.classList.contains('is-open'), text: e.innerText.replace(/\\s+/g, ' ') })), html: document.querySelector('[data-coll=\"special\"]').innerHTML }))()")
    # 【YearEnd】.coll__spevent は既存の 2 件（出発前・元日）だけを見る（年末の 3 件は qa_yearend_browser.py）
    # 1) ?date=2027-01-01（端末の時計を 2027-06-01 にしても）：出発前だけ公開・元日は公開前
    P, pg = await page('?date=2027-01-01&km=200&prev=200')
    await P.ev("DHT.portal.now = () => new Date('2027-06-01T12:00:00+09:00')")
    a = await coll(P, pg, 'before_newyear_publish')
    expect(tag, [e['open'] for e in a['events']] == [True, False], '?date=2027-01-01：出発前（12/26〜31）は公開済み・元日は公開前（端末の時計が先でも ?date= を優先）', a['events'])
    expect(tag, 'あけましておめでとう' not in a['html'] and '01_' not in a['html'] and '2027/01/02 00:00 公開' in a['events'][1]['text'], '公開前：字幕・音声を出さない（公開日時だけ）', a['events'][1])
    expect(tag, a['total'].replace(' ', '').endswith('/3650.0%') or '/ 365' in a['total'], '通常会話の総数 365（限定会話を含めない）', a['total'])
    ok = await P.ev("DHT.portal.openCollectionSpecial('newyear-2027')")
    expect(tag, ok is False, '公開前のイベントの一覧は開けない', ok)
    await P.ev("DHT.timeControl.set(1430)")
    await portal_open(P)
    await P.ev("DHT.portal.select('collection')")
    await pg.wait_for_timeout(400)
    c = await P.ev("[...document.querySelectorAll('.coll__spevent')].filter((e) => ['prelaunch-2026', 'newyear-2027'].includes(e.dataset.event)).map((e) => e.classList.contains('is-open'))")
    expect(tag, c == [True, False], 'TIME SETTINGS を 23:50 にしても判定は変わらない', c)
    await P.runtime(f'{tag}-0101')
    await P.close()
    # 2) ?date=2027-01-07（端末の時計は 2026-12 のまま）：両方公開・当日聞いていなくても再生できる
    P, pg = await page('?date=2027-01-07&km=200&prev=200')
    await P.ev("DHT.portal.now = () => new Date('2026-12-19T02:05:00+09:00')")
    heard0 = await P.ev("localStorage.getItem('forestSchoolExpress.dialogueCollection.v1')")
    b = await coll(P, pg, 'after_newyear_publish')
    expect(tag, [e['open'] for e in b['events']] == [True, True], '?date=2027-01-07：元日の限定会話も公開（端末の時計が 2026-12-19 でも）', b['events'])
    await tap(P, '.coll__spevent[data-event="newyear-2027"]', 600)
    lst = await P.ev("[...document.querySelectorAll('.coll--special .dlg')].map((d) => ({ id: d.dataset.dialogue, text: d.querySelector('.dlg__text').textContent, voice: d.querySelector('[data-act=\"dlg-play\"]').dataset.voice }))")
    expect(tag, len(lst) == 9 and all(x['voice'].endswith('_newyear') for x in lst), '元日の限定会話 9 件（字幕・再生ボタン）', lst)
    await shot(P, f'{tag}_newyear_list')
    await P.ev("DHT.audio.settings.voiceEnabled = true")
    await tap(P, '.coll--special [data-act="dlg-play"]', 300)
    try:
        await pg.wait_for_function("(() => { const s = DHT.audio.player.current; return s && (s.status === 'playing' || s.status === 'failed'); })()", timeout=30000)
    except Exception:
        pass
    sess = await P.ev(SESS)
    expect(tag, sess and sess['voiceId'] == '01_rin_newyear' and sess['status'] == 'playing', '限定会話の音声を再生（既存の会話ボイスのチャンネル）', sess)
    await shot(P, f'{tag}_newyear_playing')
    heard1 = await P.ev("localStorage.getItem('forestSchoolExpress.dialogueCollection.v1')")
    expect(tag, heard0 == heard1, '限定会話の再生で取得履歴は変えない', [heard0, heard1])
    await P.runtime(f'{tag}-0107')
    await P.close()
    # 3) ?date= なし・GSS に届かない（日付不明）：端末の時計で判定
    P, pg = await page('')
    for iso, exp in (('2026-12-31T23:59:59+09:00', [False, False]), ('2027-01-02T00:00:00+09:00', [True, True])):
        await P.ev("(t) => { DHT.portal.now = () => new Date(t); }", iso)
        await P.ev("(() => { DHT.portal.close(); DHT.portal.open({}); })()")  # 日付が不明 = 乗車前なので、総合メニューを直接開く
        await pg.wait_for_timeout(400)
        await P.ev("DHT.portal.select('collection')")
        await pg.wait_for_timeout(400)
        c = await P.ev("[...document.querySelectorAll('.coll__spevent')].filter((e) => ['prelaunch-2026', 'newyear-2027'].includes(e.dataset.event)).map((e) => e.classList.contains('is-open'))")
        expect(tag, c == exp, f'日付が不明（?date= なし・GSS 取得失敗）のときだけ端末の時計：{iso}', c)
    await P.runtime(f'{tag}-nodate')
    await P.close()

async def ranking(browser):
    tag = f'ranking-{VP}'
    log('==', tag)
    P = Page(browser, tag)
    pg = await board_at(P, 'train', '2027-01-05')
    await portal_open(P)
    await P.ev("DHT.portal.select('ranking')")
    try:
        await pg.wait_for_function("document.querySelectorAll('[data-room1=\"holo\"] [data-holo=\"list\"] li:not(.is-msg)').length > 1", timeout=20000)
    except Exception:
        pass
    await pg.wait_for_timeout(500)
    r = await P.ev("(() => { const h = document.querySelector('[data-room1=\"holo\"]'); return { year: h.dataset.year, rows: [...h.querySelectorAll('[data-holo=\"list\"] li')].map((l) => l.className + '|' + l.innerText.replace(/\\s+/g, ' ')) }; })()")
    tot = [x for x in r['rows'] if x.startswith('is-total')]
    nums = [int(x.split(' ')[-1].replace(',', '')) for x in r['rows'] if not x.startswith('is-total') and x.split(' ')[-1].replace(',', '').isdigit()]
    expect(tag, r['year'] == '2027' and len(tot) == 1 and r['rows'][0].startswith('is-total') and int(tot[0].split(' ')[-1].replace(',', '')) == 15, '2027：先頭に TOTAL（API の totals.currentYear = 15。人物別の合計 %d とは別）' % sum(nums), r)
    await shot(P, f'{tag}_2027_total')
    await P.runtime(tag)
    await P.close()

# 【GLBProps】GLB の小物（バナナ・ドングリ・サウナハット・ニンジン）と View Room のバナナ。tag=before で変更前の版も同じ視点で撮る
GLB_IDS = ('monkey', 'squirrel', 'cat', 'rabbit')
VIEWROOM = {'train': {'slot': (-10.64, 0.49, 1.62), 'from': (-11.6, 0.75), 'pitch': -30}, 'ship': {'slot': (-8.24, 0.49, 1.87), 'from': (-8.24, 0.8), 'pitch': -30}}
# 私物を近くから：私物から部屋の中央の方へ d m 離れて私物を向く（葉っぱは隠す）
VIEW_NEAR = """async (a) => { const I = DHT.interior; const it = I.personal.snapshot().items.find((x) => x.id === a.id); const [x, , z] = it.world;
  const L = await import(new URL('js/interior/layout.js', location.href).href); const S = await import(new URL('js/interior/shiplayout.js', location.href).href);
  const zone = it.room.toLowerCase(); let c;
  if (I.kind === 'train') c = { x: L.COMPARTMENTS.find((r) => r.id === zone).cx, z: 1.5 }; else c = S.cabinXZ(S.CABINS.find((r) => r.id === zone), 2.7, 1.7);
  const dx = c.x - x, dz = c.z - z, n = Math.hypot(dx, dz) || 1; const px = x + dx / n * a.d, pz = z + dz / n * a.d;
  I.teleport(px, pz, Math.atan2(-(x - px), -(z - pz))); I.viewPitch = a.pitch * Math.PI / 180; I.update(0); }"""
HIDE_DEBUG = "(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = 'hidden'; })()"
async def glb(browser):
    label = OPT.get('tag', 'after')
    for kind in OPT.get('kinds', 'train,ship').split(','):
        tag = f'glb-{kind}-{VP}-{label}'
        log('==', tag)
        P = Page(browser, tag)
        pg = await board_at(P, kind, '2027-01-02', debug=True)
        await P.wait_models(['monkey', 'squirrel', 'cat', 'rabbit'])
        await at(P, '1000', 1500)
        st = await P.ev("(async () => { const L = DHT.interior.personal; return L.ready ? await L.ready() : null; })()")
        s = await P.ev(PSNAP)
        if label == 'after':
            m = {i['id'].split(':')[1]: i.get('model') for i in s['items']}
            expect(tag, all(m[x] == 'glb' for x in GLB_IDS) and all(m[x] == 'procedural' for x in m if x not in GLB_IDS), 'バナナ・ドングリ・サウナハット・ニンジンは GLB（ほかの私物は従来どおり）', m)
            info = await P.ev("""(async () => { const I = DHT.interior; const pm = await import(new URL('js/interior/propmodels.js', location.href).href); const geo = new Set(), mat = new Set(); let n = 0, tris = 0;
                for (const b of I.personal.built) b.root.traverse((o) => { if (o.isMesh && o.userData.sharedProp) { n++; geo.add(o.geometry.uuid); mat.add(o.material.uuid); tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
                const texMax = []; for (const b of I.personal.built) b.root.traverse((o) => { if (o.isMesh && o.userData.sharedProp) for (const k of ['map', 'normalMap', 'roughnessMap']) { const im = o.material[k]?.image; if (im) texMax.push(Math.max(im.width, im.height)); } });
                return { meshes: n, geometries: geo.size, materials: mat.size, tris, texMax: Math.max(...texMax), status: pm.propModelStatus() }; })()""")
            expect(tag, info['meshes'] == 8 and info['geometries'] == 4 and info['materials'] == 4 and info['texMax'] <= 512, 'GLB の Mesh 8 個（バナナ 3・ニンジン 3・ドングリ 1・ハット 1）がジオメトリ・マテリアルを共有。テクスチャは 512 px 以下', info)
            rc = await P.ev("(() => { let bad = 0; for (const b of DHT.interior.personal.built) b.root.traverse((o) => { if (o.isMesh && o.raycast.toString().length > 20) bad++; }); return bad; })()")
            expect(tag, rc == 0, 'GLB の小物も raycast なし（話しかけを妨げない）', rc)
        await P.ev("DHT.interior.player.group.visible = false")
        for it in [i for i in s['items'] if i['id'].split(':')[1] in GLB_IDS]:
            await P.ev(f"DHT.interior.jumpTo('{it['room'].lower()}')")
            await pg.wait_for_timeout(300)
            await P.ev(HIDE_DEBUG)
            await P.ev(VIEW_NEAR, {'id': it['id'], 'd': 0.75, 'pitch': -38})
            await pg.wait_for_timeout(1200)
            await pg.screenshot(path=f'{OUT}/{tag}_{it["id"].replace(":", "_")}_close.png')
            # 通常のカメラ距離：部屋に入った位置（ワープの位置）から私物の方を向いた視点（葉っぱも表示）
            await P.ev("DHT.interior.player.group.visible = true")
            await P.ev(f"DHT.interior.jumpTo('{it['room'].lower()}')")
            await pg.wait_for_timeout(300)
            await P.ev("""(id) => { const I = DHT.interior; const it = I.personal.snapshot().items.find((x) => x.id === id); const [x, , z] = it.world; const p = I.player.group.position;
                I.teleport(p.x, p.z, Math.atan2(-(x - p.x), -(z - p.z))); I.update(0); }""", it['id'])
            await pg.wait_for_timeout(1200)
            await P.ev(HIDE_DEBUG)
            await pg.screenshot(path=f'{OUT}/{tag}_{it["id"].replace(":", "_")}_normal.png')
            await P.ev("DHT.interior.player.group.visible = false")
        # 夜
        await at(P, '2230', 1500)
        for it in [i for i in s['items'] if i['id'].split(':')[1] in GLB_IDS]:  # 夜：持ち主が部屋にいる時間（重なりの目視）
            await P.ev(f"DHT.interior.jumpTo('{it['room'].lower()}')")
            await P.ev(HIDE_DEBUG)
            await P.ev(VIEW_NEAR, {'id': it['id'], 'd': 0.75, 'pitch': -38})
            await pg.wait_for_timeout(1300)
            await pg.screenshot(path=f'{OUT}/{tag}_{it["id"].replace(":", "_")}_night.png')
        # View Room の C のバナナ（18:15。夕食のバナナ）と 19:00（消える）
        v = VIEWROOM[kind]
        await at(P, '1815', 1500)
        await P.ev("DHT.interior.jumpTo('viewroom')")
        await pg.wait_for_timeout(600)
        meal = None
        for _ in range(40):
            meal = await P.ev("(DHT.interior.meals?.snapshot?.() ?? []).filter((m) => m.type === 'banana')")
            if not meal or meal[0].get('model', 'procedural') != 'loading':
                break
            await pg.wait_for_timeout(250)
        await P.ev(HIDE_DEBUG)
        await P.ev("DHT.interior.player.group.visible = false")
        await P.ev("(a) => { const I = DHT.interior; I.teleport(a.from[0], a.from[1], Math.atan2(-(a.slot[0] - a.from[0]), -(a.slot[2] - a.from[1]))); I.viewPitch = a.pitch * Math.PI / 180; I.update(0); }", v)
        await pg.wait_for_timeout(1300)
        await pg.screenshot(path=f'{OUT}/{tag}_viewroom_banana_1815.png')
        if label == 'after':
            vb = await P.ev("""(() => { let n = 0, glb = 0; for (const s of DHT.interior.meals.slots.values()) if (s.meshes.banana) s.meshes.banana.traverse((o) => { if (o.isMesh) { n++; if (o.userData.sharedProp) glb++; } }); return { n, glb }; })()""")
            expect(tag, len(meal) == 1 and meal[0]['model'] == 'glb' and meal[0]['residentId'] == 'monkey' and vb == {'n': 4, 'glb': 3}, 'View Room 18:15：C のバナナは小皿 + GLB のバナナ 3 本の房（二重表示なし）', [meal, vb])
        await at(P, '1905', 1200)
        meal2 = await P.ev("(DHT.interior.meals?.snapshot?.() ?? []).filter((m) => m.type === 'banana')")
        if label == 'after':
            expect(tag, meal2 == [], '19:05：食事の時間が終わるとバナナは消える（出る・消える条件は従来どおり）', meal2)
        # 乗り直し：GLB を読み直さない・二重に作らない
        if label == 'after':
            await P.ev("DHT.interior.player.group.visible = true")
            await P.ev("DHT.boarding.leave()")
            await pg.wait_for_timeout(1500)
            await P.board(kind)
            await P.ev("(async () => { await DHT.interior.personal.ready(); })()")
            s3 = await P.ev("(() => { const I = DHT.interior; let n = 0, shared = 0; I.scene.traverse((o) => { if (/^personal:/.test(o.name)) n++; if (o.isMesh && o.userData.sharedProp && o.visible) shared++; }); return { n, shared, builds: I.personal.builds }; })()")
            req = await P.ev("performance.getEntriesByType('resource').filter((e) => /media\\/models\\/props\\//.test(e.name)).map((e) => e.name.split('/').pop())")
            expect(tag, s3['n'] == 9 and len(req) == len(set(req)) == 4, '乗り直しても私物は 9 個・GLB は 1 回ずつしか読まない', [s3, req])
        await P.runtime(tag)
        await P.close()

async def glbfail(browser):
    """【GLBProps】GLB を読めないとき（通信の失敗）：手作りの形に戻り、アプリは止まらない・二重表示なし"""
    global route_news
    orig = route_news
    blocked = []
    async def route_fail(ctx, news='ok'):
        await orig(ctx, news)
        async def abort(r):
            blocked.append(r.request.url.rsplit('/', 1)[-1])
            await r.abort('failed')
        await ctx.route('**/media/models/props/*.glb', abort)
    route_news = route_fail
    for kind in OPT.get('kinds', 'train,ship').split(','):
        tag = f'glbfail-{kind}-{VP}'
        log('==', tag)
        blocked.clear()
        P = Page(browser, tag)
        pg = await board_at(P, kind, '2027-01-02', debug=True)
        await P.wait_models(['monkey', 'squirrel', 'cat', 'rabbit'])
        await at(P, '1000', 1500)
        await P.ev("(async () => { const L = DHT.interior.personal; return L.ready ? await L.ready() : null; })()")
        s = await P.ev(PSNAP)
        m = {i['id'].split(':')[1]: i.get('model') for i in s['items']}
        cnt = await P.ev("(() => { const o = {}; for (const b of DHT.interior.personal.built) { let n = 0, sh = 0; b.root.traverse((x) => { if (x.isMesh) { n++; if (x.userData.sharedProp) sh++; } }); o[b.item.id.split(':')[1]] = [n, sh]; } return o; })()")
        expect(tag, all(m[x] == 'fallback' for x in GLB_IDS) and all(cnt[x][0] > 0 and cnt[x][1] == 0 for x in GLB_IDS) and len(s['items']) == 9, 'GLB を読めない：4 種は手作りの形で表示（GLB の Mesh なし・二重表示なし）・私物は 9 個', {'model': m, 'meshes': cnt, 'blocked': sorted(set(blocked))})
        await at(P, '1815', 1500)
        await P.ev("DHT.interior.jumpTo('viewroom')")
        await pg.wait_for_timeout(600)
        for _ in range(40):
            meal = await P.ev("""(() => { const b = (DHT.interior.meals?.snapshot?.() ?? []).find((m) => m.type === 'banana'); let n = 0, sh = 0; for (const s of DHT.interior.meals.slots.values()) if (s.meshes.banana) s.meshes.banana.traverse((o) => { if (o.isMesh) { n++; if (o.userData.sharedProp) sh++; } }); return { b, n, sh }; })()""")
            if meal['b'] and meal['b'].get('model') != 'loading':
                break
            await pg.wait_for_timeout(250)
        expect(tag, meal['b'] and meal['b'].get('model') == 'fallback' and meal['n'] == 1 and meal['sh'] == 0, 'GLB を読めない：View Room のバナナは従来の形（18:15・1 つだけ）', meal)
        await P.ev(HIDE_DEBUG)
        await P.ev("DHT.interior.player.group.visible = false")
        await P.ev("(a) => { const I = DHT.interior; I.teleport(a.from[0], a.from[1], Math.atan2(-(a.slot[0] - a.from[0]), -(a.slot[2] - a.from[1]))); I.viewPitch = a.pitch * Math.PI / 180; I.update(0); }", VIEWROOM[kind])
        await pg.wait_for_timeout(1300)
        await pg.screenshot(path=f'{OUT}/{tag}_viewroom_banana_fallback.png')
        await P.runtime(tag)
        await P.close()
    route_news = orig

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        try:
            await {'items': items, 'game': game, 'special': special, 'ranking': ranking, 'glb': glb, 'glbfail': glbfail}[ONLY](browser)
        except Exception as e:
            import traceback
            expect(f'{ONLY}-{VP}', False, f'exception {e!r}', traceback.format_exc()[-1500:])
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['meta']['passed'] = sum(1 for c in R['checks'] if c['ok'])
    R['meta']['total'] = len(R['checks'])
    save()
    log(f"done {R['meta']['passed']}/{R['meta']['total']}")

asyncio.run(main())
