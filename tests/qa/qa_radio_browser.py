"""【Radio3】旅人ラジオ 第1回〜第3回のブラウザ確認（PC 1440×900・スマートフォン 390×844 のエミュレーション）
Usage: python3 -I tests/qa/qa_radio_browser.py <url> <out_dir> vp=pc|sp
  共通部分は tests/qa/qa_demure_browser.py の先頭（async def run の前まで）を読み込んで使う。
  一覧（順番・表示名・重複なし）・3 本の音声（URL・HTTP 200・長さ = ファイル）・再生 / 一時停止・シーク・10 秒送り・音量・ミュート・
  回の切り替えで同時に鳴らないこと・メディアの再生中は BGM を止める既存の動き・runtime error / 404 = 0
"""
import sys, os, json, time, asyncio

HERE = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(HERE, 'qa_demure_browser.py'), encoding='utf-8').read()
exec(compile(_src[:_src.index('async def run(browser, kind):')], 'qa_demure_browser.py', 'exec'))
PATH = f'{OUT}/radio_qa_results_{VP}.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'data': {}, 'meta': {'base': BASE, 'vp': VP, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False, default=str)[:600] if data is not None else ""}')
        log('  FAIL', tag, msg, json.dumps(data, ensure_ascii=False, default=str)[:900] if data is not None else '')
    else:
        log('  ok  ', tag, msg)
    save()

EPS = [('episode-001', '第1回', '築地', 'episode-001-tsukiji.m4a', 1128.93), ('episode-002', '第2回', '皇居', 'episode-002-imperial-house.m4a', 1339.81), ('episode-003', '第3回', '浅草・スカイツリー', 'episode-003-asakusa.m4a', 1271.25)]
LIST = "[...document.querySelectorAll('[data-item=\"episode\"]')].map((b) => ({ id: b.dataset.episode, no: b.querySelector('.portal__cardtext small').textContent, title: b.querySelector('.portal__cardtext b').textContent, sub: b.querySelector('.portal__cardtext em').textContent, disabled: b.disabled }))"
# ページの中で鳴っている <audio> / <video>（一時停止していないもの）
PLAYING = "[...document.querySelectorAll('audio, video')].filter((m) => !m.paused && !m.ended).map((m) => (m.currentSrc || m.src).split('/').pop())"
PLAYER = """(() => { const a = document.querySelector('[data-radio="el"]'); const r = document.querySelector('[data-portal="radio-player"]');
  return { open: !r.hidden, src: (a.currentSrc || a.src).split('/').pop(), paused: a.paused, t: a.currentTime, dur: a.duration, vol: a.volume, muted: a.muted, ready: a.readyState,
    no: r.querySelector('[data-radio="no"]').textContent, title: r.querySelector('[data-radio="title"]').textContent, sub: r.querySelector('[data-radio="sub"]').textContent,
    cur: r.querySelector('[data-radio="cur"]').textContent, total: r.querySelector('[data-radio="total"]').textContent, volpct: r.querySelector('[data-radio="volpct"]').textContent,
    media: DHT.audio.snapshot().media, bgm: DHT.audio.snapshot().bgm }; })()"""

async def wait_play(P, sec=0.6, timeout=20000):
    try:
        await P.pg.wait_for_function(f"(() => {{ const a = document.querySelector('[data-radio=\"el\"]'); return !a.paused && a.currentTime > {sec}; }})()", timeout=timeout)
        return True
    except Exception:
        return False

async def main():
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        tag = f'radio-{VP}'
        log('==', tag)
        P = Page(browser, tag)
        resp = {}
        try:
            pg = await P.open('?date=2027-01-05&km=200&prev=200&debug=1')
            pg.on('response', lambda r: resp.__setitem__(r.url.split('/')[-1], r.status) if '/media/radio/' in r.url else None)
            await P.board('train')
            await portal_open(P)
            menu = await P.ev("[...document.querySelectorAll('[data-item]')].map((b) => b.innerText.replace(/\\s+/g, ' ')).find((t) => t.includes('旅人ラジオ')) ?? null")
            expect(tag, menu and '第3回「浅草・スカイツリー」配信中' in menu, 'メニュー：最新回の案内（第3回「浅草・スカイツリー」配信中）', menu)
            await P.ev("DHT.portal.select('radio')")
            await pg.wait_for_timeout(500)
            lst = await P.ev(LIST)
            expect(tag, [(x['id'], x['no'], x['title'], x['sub'], x['disabled']) for x in lst] == [(i, n, f'旅人ラジオ {n}', s, False) for i, n, s, f, d in EPS],
                   '一覧：第1回 築地 → 第2回 皇居 → 第3回 浅草・スカイツリー（3 件・重複なし・3 件とも再生できる）', lst)
            await shot(P, f'{tag}_list')
            prev_id = None
            for i, (eid, no, sub, fname, dur) in enumerate(EPS):
                await tap(P, f'[data-item="episode"][data-episode="{eid}"]', 700)
                s0 = await P.ev(PLAYER)
                expect(tag, s0['open'] and s0['src'] == fname and s0['no'] == no and s0['sub'] == sub and abs(s0['vol'] - 1) < 1e-6 and not s0['muted'],
                       f'{no}：プレイヤーを開く・音声 {fname}・表示「{sub}」・音量 100%（開くたびに 0 秒・100% から）', s0)
                # 再生
                await tap(P, '[data-act="radio-toggle"]', 300)
                ok = await wait_play(P)
                s1 = await P.ev(PLAYER)
                expect(tag, ok and not s1['paused'] and abs(s1['dur'] - dur) < 1.0 and s1['total'] != '--:--' and s1['media'].get('active') and s1['media'].get('kind') == 'radio',
                       f'{no}：再生できる（長さ {s1["dur"]:.1f} 秒 = ファイル {dur} 秒・表示 {s1["total"]}）・再生中はメディアとして BGM を止める', {k: s1[k] for k in ('paused', 't', 'dur', 'total', 'media', 'bgm')})
                playing = await P.ev(PLAYING)
                expect(tag, playing == [fname], f'{no}：鳴っているのは 1 本だけ（{fname}）', playing)
                # 一時停止 → 再開
                await tap(P, '[data-act="radio-toggle"]', 400)
                s2 = await P.ev(PLAYER)
                t2 = s2['t']
                await pg.wait_for_timeout(700)
                s3 = await P.ev(PLAYER)
                expect(tag, s2['paused'] and abs(s3['t'] - t2) < 0.05, f'{no}：一時停止（位置が止まる）', [s2['paused'], t2, s3['t']])
                # シーク（スライダーを半分 → 約 dur/2）・10 秒戻る・10 秒進む
                await P.ev("(() => { const s = document.querySelector('[data-radio=\"seek\"]'); s.value = '500'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()")
                await pg.wait_for_timeout(600)
                s4 = await P.ev(PLAYER)
                expect(tag, abs(s4['t'] - dur / 2) < 2, f'{no}：シーク（半分 → {s4["t"]:.1f} 秒）', s4['t'])
                await tap(P, '[data-act="radio-back10"]', 400)
                s5 = await P.ev(PLAYER)
                await tap(P, '[data-act="radio-fwd10"]', 400)
                await tap(P, '[data-act="radio-fwd10"]', 400)
                s6 = await P.ev(PLAYER)
                expect(tag, abs((s4['t'] - s5['t']) - 10) < 1.0 and abs((s6['t'] - s5['t']) - 20) < 1.0, f'{no}：10 秒戻る・10 秒進む', [s4['t'], s5['t'], s6['t']])
                # 末尾の近くへ（再生位置が長さを超えても止まらない：最後の 3 秒 → 終わり）
                await P.ev(f"(() => {{ const s = document.querySelector('[data-radio=\"seek\"]'); s.value = '999'; s.dispatchEvent(new Event('input', {{ bubbles: true }})); s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
                await pg.wait_for_timeout(400)
                s7 = await P.ev(PLAYER)
                expect(tag, s7['t'] <= s7['dur'] + 0.01, f'{no}：シークは長さの中に収まる（{s7["t"]:.1f} / {s7["dur"]:.1f}）', [s7['t'], s7['dur']])
                await P.ev("(() => { const s = document.querySelector('[data-radio=\"seek\"]'); s.value = '0'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()")
                # 音量 40% → ミュート → 解除
                await P.ev("(() => { const v = document.querySelector('[data-radio=\"volume\"]'); v.value = '40'; v.dispatchEvent(new Event('input', { bubbles: true })); })()")
                await pg.wait_for_timeout(250)
                s8 = await P.ev(PLAYER)
                await tap(P, '[data-act="radio-mute"]', 300)
                s9 = await P.ev(PLAYER)
                await tap(P, '[data-act="radio-mute"]', 300)
                s10 = await P.ev(PLAYER)
                expect(tag, abs(s8['vol'] - 0.4) < 1e-6 and s8['volpct'] == '40%' and s9['muted'] and not s10['muted'] and abs(s10['vol'] - 0.4) < 1e-6, f'{no}：音量 40%・ミュート・解除', [s8['vol'], s8['volpct'], s9['muted'], s10['muted'], s10['vol']])
                # 再生したまま一覧へ戻らずに、次の回へ切り替える（i < 2）：前の回は止まる
                await tap(P, '[data-act="radio-toggle"]', 300)
                await wait_play(P, 0.2)
                await shot(P, f'{tag}_{eid}_player')
                if i < len(EPS) - 1:
                    nxt = EPS[i + 1][0]
                    await P.ev(f"DHT.portal.openEpisode('{nxt}')")  # プレイヤーを開いたまま別の回を開く（一覧からの選択と同じ入口）
                    await pg.wait_for_timeout(400)
                    playing = await P.ev(PLAYING)
                    expect(tag, playing == [], f'{no} 再生中に {EPS[i + 1][1]} を開く：前の回は止まり、同時に鳴らない（新しい回は再生ボタンで始まる）', playing)
                    await P.ev("DHT.portal._closeMedia(true)")
                    await pg.wait_for_timeout(300)
                    await P.ev("DHT.portal.select('radio')")
                    await pg.wait_for_timeout(300)
                else:
                    # 閉じる → 止まる・BGM（メディアの状態）が戻る
                    await tap(P, '[data-portal="radio-player"] [data-act="media-close"]', 500)
                    s11 = await P.ev(PLAYER)
                    playing = await P.ev(PLAYING)
                    expect(tag, not s11['open'] and playing == [] and not s11['media'].get('active'), '閉じる：止まる・メディアの再生中が解除される', {'open': s11['open'], 'playing': playing, 'media': s11['media']})
            expect(tag, all(resp.get(f) in (200, 206) for _, _, _, f, _ in EPS), '3 本とも読み込める（HTTP 200 / 206）', resp)
        except Exception as e:
            expect(tag, False, f'exception {e!r}')
        await P.runtime(tag)
        await P.close()
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    save()
    log('done', sum(c['ok'] for c in R['checks']), '/', len(R['checks']), 'failures', len(R['failures']))

asyncio.run(main())
