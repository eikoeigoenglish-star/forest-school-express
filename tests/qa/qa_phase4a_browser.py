"""Phase 4A browser QA: resident schedule location -> actual zone / placement in the real app.
Usage: python3 tests/qa/qa_phase4a_browser.py <base_url> <out_dir> [parts=1,2,3,4,5] [chrome=/usr/bin/google-chrome]
  1 = focus times x train/ship: schedule location == zone ownership == actual zone, Box3 overlap (residents / furniture), floor contact,
      culling (Room Lock residents hidden from outside / public residents visible), screenshots
  2 = runtime DHT.debug.setTime sequence in one interior (train / ship) + vehicle switch + orphan / duplicate checks
  3 = interaction: talk anchor follows the model, dialogue == state.dialogue, sleeping resident -> no broken UI
  4 = mobile smoke (portrait / landscape)
  5 = performance sample + regression (Room Lock / Door / Warp from Phase 3 unchanged)"""
import asyncio, sys, json, os
from playwright.async_api import async_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
PARTS = set(OPT.get('parts', '1,2,3,4,5').split(','))
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
FOCUS = ['0230', '0530', '0630', '0830', '1030', '1230', '1530', '1730', '1830', '2030', '2130', '2330']
SHOTS = {'0230', '0830', '1230', '1530', '1830', '2330'}
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/browser_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k, d in [('focus', {}), ('runtime', {}), ('interaction', {}), ('mobile', {}), ('perf', {}), ('regression', {}), ('mismatches', []), ('errors', [])]:
    R.setdefault(k, d)
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a):
    print(*a, flush=True)

# 1 回の評価：住人 9 人の schedule / zone / 実位置、Box3（体どうし・家具・壁）、床、見える区画
EVAL_JS = r"""(opts) => { const I = window.DHT.interior;
  const m = window.DHT.schedule.getScheduleTime().minutesOfDay, v = I.kind;
  const snap = I.residentPlacementSnapshot();
  const truth = Object.fromEntries(window.DHT.residents.getAllResidentStates(m, v).map(s => [s.residentId, s]));
  const Z = window.DHT.placementZones[v];
  const out = { minute: m, vehicle: v, residents: [], errors: [], pairs: [], furniture: [], floor: [] };
  const boxes = {};
  for (const p of snap) {
    const s = truth[p.id], c = I.characters[p.id];
    const expZone = Z[s.location];
    const row = { id: p.id, code: p.code, schedule: s.location, expectedZone: expZone, roomId: p.roomId, actualZone: p.actualZone, placement: p.placement, visible: p.visible, placeholder: c.isPlaceholder, sleeping: s.sleeping, pos: p.pos };
    if (p.schedule !== s.location) out.errors.push(`${p.id} placer schedule ${p.schedule} != ${s.location}`);
    if (p.roomId !== expZone) out.errors.push(`${p.id} zone ownership ${p.roomId} != ${expZone} (${s.location})`);
    if (p.actualZone !== expZone) out.errors.push(`${p.id} actual zone ${p.actualZone} != ${expZone} (${s.location})`);
    // 話しかける位置がモデルと一緒
    const a = c.target.anchor; const k = c.def.talkAhead ?? 0;
    const ax = c.seat.x - Math.sin(c.facing) * k, az = c.seat.z - Math.cos(c.facing) * k;
    if (Math.hypot(a.x - ax, a.z - az) > 1e-6) out.errors.push(`${p.id} talk anchor not following`);
    if (Math.hypot(c.group.position.x - c.seat.x, c.group.position.z - c.seat.z) > 1e-6) out.errors.push(`${p.id} group != seat`);
    for (const { col } of c.colliders) {
      const cx = (col.min.x + col.max.x) / 2, cz = (col.min.z + col.max.z) / 2;
      if (Math.hypot(cx - c.seat.x, cz - c.seat.z) > 0.9) out.errors.push(`${p.id} collider ${col.name} far from model`);
    }
    // Box3（モデルの実際の形。body のみ。吹き出し sprite は除く）
    c.group.updateMatrixWorld(true);
    const box = c.body && !c.isPlaceholder ? new window.__THREE.Box3().setFromObject(c.body, true) : null;
    if (box) box.c = box.getCenter(new window.__THREE.Vector3());
    boxes[p.id] = box;
    row.box = box && [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].map(x => +x.toFixed(3));
    out.residents.push(row);
  }
  // 同じ場所にいる住人どうしの Box3（xz の重なり面積 / 小さい方の面積）
  const ids = Object.keys(boxes);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const A = truth[ids[i]], B = truth[ids[j]];
    if (A.location !== B.location || !boxes[ids[i]] || !boxes[ids[j]]) continue;
    const a = boxes[ids[i]], b = boxes[ids[j]];
    const ox = Math.max(0, Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x)), oz = Math.max(0, Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z));
    const oy = Math.max(0, Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y));
    const area = Math.min((a.max.x - a.min.x) * (a.max.z - a.min.z), (b.max.x - b.min.x) * (b.max.z - b.min.z));
    const ratio = oy > 0 ? (ox * oz) / area : 0;
    const d = Math.hypot(boxes[ids[i]].c.x - boxes[ids[j]].c.x, boxes[ids[i]].c.z - boxes[ids[j]].c.z);
    out.pairs.push({ loc: A.location, a: ids[i], b: ids[j], centerDist: +d.toFixed(3), overlapRatio: +ratio.toFixed(3) });
  }
  // 家具・壁：住人の Box3 と、住人以外の当たり判定（座っている家具 = 座面の点を含むものは除く）
  const own = new Set(Object.values(I.characters).flatMap(c => c.colliders.map(q => q.col)));
  for (const id of ids) {
    const c = I.characters[id], box = boxes[id]; if (!box) continue;
    const seatOn = (col) => c.seat.x >= col.min.x - 1e-3 && c.seat.x <= col.max.x + 1e-3 && c.seat.z >= col.min.z - 1e-3 && c.seat.z <= col.max.z + 1e-3;
    for (const col of I.colliders) {
      if (own.has(col) || !col.enabled && !col.name.includes('door')) continue;
      if (c.seat.y > 0.1 && seatOn(col)) continue; // 座っている椅子・ソファー・ベンチ・ベッド
      const ox = Math.min(box.max.x, col.max.x) - Math.max(box.min.x, col.min.x), oz = Math.min(box.max.z, col.max.z) - Math.max(box.min.z, col.min.z), oy = Math.min(box.max.y, col.max.y) - Math.max(box.min.y, col.min.y);
      if (ox > 0 && oz > 0 && oy > 0) out.furniture.push({ id, loc: truth[id].location, col: col.name, wall: !!col.wall, depth: +Math.min(ox, oz).toFixed(3) });
    }
    // 床・座面：Box3 の下端（人は足の裏 = 床、動物は座面 / 床）
    const base = c.def.kind === 'human' ? 0 : c.seat.y;
    out.floor.push({ id, loc: truth[id].location, seatY: c.seat.y, minY: +box.min.y.toFixed(3), gap: +(box.min.y - base).toFixed(3) });
  }
  // 見える区画・mixer（Phase 3 の culling に従う）
  out.visible = [...I.visible].sort();
  out.playerZone = I.zone?.id;
  out.activeMixers = Object.values(I.characters).filter(c => c.group.visible).map(c => c.id);
  for (const id of ids) {
    const c = I.characters[id], z = c.roomId;
    const shouldShow = I.visible.has(z);
    if (c.group.visible !== shouldShow) out.errors.push(`${id} visible ${c.group.visible} but zone ${z} visible=${shouldShow}`);
    if (I.access.isLockedOut(z) && c.group.visible) out.errors.push(`${id} in locked-out ${z} but visible`);
  }
  // 二重表示：同じ住人の body / group は 1 つだけ
  const names = []; I.scene.traverse(o => { if (o.name?.startsWith('char-')) names.push(o.name); });
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  if (dup.length) out.errors.push('duplicate char groups ' + dup.join(','));
  out.charGroups = names.length;
  out.colliderCount = I.colliders.length;
  out.targetCount = I.targets.filter(t => t.kind === 'char').length;
  return out; }"""

async def load(ctx, q):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: R['errors'].append(f'{q}: {e}'))
    pg.on('console', lambda m: m.type == 'error' and 'placement' in m.text and R['errors'].append(f'{q}: console {m.text}'))
    await pg.goto(BASE + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles.plan", timeout=180000)
    await pg.evaluate("""async () => { window.__THREE = await import('./js/vendor/three.module.js'); try { const m = await import('./js/interior/residentplacement.js'); window.DHT.placementZones = m.LOCATION_ZONES; } catch { /* Phase 3 の比較用ビルド */ } }""")
    await pg.wait_for_timeout(800)
    return pg

async def enter(pg, kind, wait_models=True):
    await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; b.openDialog('{kind}'); await b.board(); }})()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    if wait_models:
        await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder)", timeout=240000)
    await pg.wait_for_timeout(600)

async def leave(pg):
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(400)


async def set_time(pg, hhmm):
    ok = await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
    await pg.wait_for_timeout(250)
    return ok

def check_eval(tag, ev, strict_pairs=0.25, strict_furn=0.12):
    errs = [f'{tag} {e}' for e in ev['errors']]
    for p in ev['pairs']:
        if p['loc'].startswith('Room'): continue  # Room は既存の席（v12〜v17 のまま）
        if p['overlapRatio'] > strict_pairs: errs.append(f"{tag} overlap {p}")
    for f in ev['furniture']:
        if f['depth'] > strict_furn: errs.append(f"{tag} furniture {f}")
    for f in ev['floor']:
        if f['gap'] < -0.06 or f['gap'] > 0.06: errs.append(f"{tag} floor {f}")
    return errs

# 画面の構図（葉っぱの位置 = 区画、カメラ）。cam = [x, y, z, lookX, lookY, lookZ]
CAMS = {
  'train': {
    'lounge': dict(player=(11.2, 3.6), cam=[10.0, 2.35, 3.6, 18.0, 0.45, 1.5]),
    'lounge_rear': dict(player=(16.4, 3.0), cam=[16.4, 2.2, 3.3, 20.6, 0.4, 2.0]),
    'viewroom': dict(player=(-9.0, 1.8), cam=[-9.0, 2.45, 0.35, -12.0, 0.2, 2.7]),
    'corridor_w': dict(player=(1.6, 3.5), cam=[1.9, 2.0, 3.35, -7.0, 0.2, 4.0]),
    'corridor_e': dict(player=(8.6, 3.5), cam=[8.75, 2.1, 3.35, -2.0, 0.1, 4.0]),
  },
  'ship': {
    'lounge': dict(player=(7.6, 4.2), cam=[7.0, 2.4, 4.2, 13.0, 0.4, 5.0]),
    'lounge_rear': dict(player=(9.3, 5.0), cam=[9.0, 2.2, 4.4, 13.6, 0.4, 6.3]),
    'viewroom': dict(player=(-6.2, 4.0), cam=[-6.0, 2.55, 6.6, -9.6, 0.2, 2.8]),
    'aft': dict(player=(15.3, 4.1), cam=[14.9, 2.6, 4.1, 19.5, 0.2, 4.1]),
    'room4': dict(player=(3.45, 7.39), cam=[3.9, 2.3, 7.6, 1.2, 0.4, 6.2]),
  },
}

async def shot(pg, kind, where, path, select=None):
    c = CAMS[kind][where]
    await pg.evaluate("""([p, cam]) => { const I = window.DHT.interior; I._freeze = false; I.teleport(p[0], p[1]); I.update(0.016);
      I._freeze = true; I.camera.position.set(cam[0], cam[1], cam[2]); I.camera.lookAt(cam[3], cam[4], cam[5]); I._visKey = null; I.update(0.016); }""", [c['player'], c['cam']])
    if select:
        await pg.evaluate(f"window.DHT.scheduleDebug.select('{select}')")
    await pg.evaluate("window.DHT.scheduleDebug.update()")
    await pg.wait_for_timeout(700)
    await pg.screenshot(path=path)
    await pg.evaluate("window.DHT.interior._freeze = false")

SHOT_PLAN = {  # (time, vehicle) -> [(where, select)]
  ('0230', 'train'): [('corridor_w', 'tiger')],
  ('0230', 'ship'): [('aft', 'tiger')],
  ('0830', 'train'): [('corridor_e', 'pony'), ('viewroom', 'duck')],
  ('0830', 'ship'): [('aft', 'pony'), ('room4', 'tiger'), ('viewroom', 'duck')],
  ('1230', 'train'): [('lounge_rear', 'rin'), ('lounge', None)],
  ('1230', 'ship'): [('lounge_rear', 'rin'), ('lounge', None)],
  ('1530', 'train'): [('corridor_w', 'squirrel'), ('viewroom', 'pony')],
  ('1530', 'ship'): [('aft', 'squirrel'), ('viewroom', 'pony')],
  ('1730', 'train'): [('lounge', 'pony'), ('lounge_rear', None)],
  ('1730', 'ship'): [('lounge', 'pony'), ('lounge_rear', None)],
  ('1830', 'train'): [('lounge_rear', 'duck')],
  ('1830', 'ship'): [('lounge_rear', 'duck')],
  ('2330', 'train'): [('corridor_w', 'tiger')],
  ('2330', 'ship'): [('aft', 'tiger')],
}

async def part1(b):
    for kind in ['train', 'ship']:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg = await load(ctx, '?debug=1&time=0230&timeMode=day')
        await enter(pg, kind)
        for t in FOCUS:
            await set_time(pg, t)
            await pg.evaluate("() => { const I = window.DHT.interior; I.jumpTo(I.kind === 'ship' ? 'lounge' : 'lounge'); }")
            ev = await pg.evaluate(EVAL_JS, {})
            errs = check_eval(f'{kind} {t}', ev)
            # 公共エリアの住人は、その区画にいれば見える（Room Lock で消えない）。部屋の住人は Lock 中なら外から見えない
            zones = sorted({r['expectedZone'] for r in ev['residents']})
            vis = {}
            for z in zones:
                ok = await pg.evaluate(f"window.DHT.interior.jumpTo('{z}')")
                st = await pg.evaluate("""(z) => { const I = window.DHT.interior; return { ok: true, zone: I.zone.id, locked: I.access.isLocked(z),
                   shown: Object.values(I.characters).filter(c => c.roomId === z).map(c => [c.id, c.group.visible]) }; }""", z)
                st['jump'] = ok
                vis[z] = st
                if ok and any(not s for _, s in st['shown']): errs.append(f'{kind} {t} in {z} resident hidden {st}')
                if not ok and not st['locked']: errs.append(f'{kind} {t} cannot jump to unlocked {z}')
            # Lock 中の部屋の外（廊下）からは、その部屋の住人は描かれない・mixer 停止
            await pg.evaluate("window.DHT.interior.jumpTo('corridor')")
            lockview = await pg.evaluate("""() => { const I = window.DHT.interior; return Object.values(I.characters).map(c => ({ id: c.id, zone: c.roomId, lockedOut: I.access.isLockedOut(c.roomId), visible: c.group.visible })); }""")
            for r in lockview:
                if r['lockedOut'] and r['visible']: errs.append(f'{kind} {t} locked-out resident visible {r}')
            R['focus'][f'{kind}_{t}'] = {'eval': ev, 'zoneVisits': vis, 'lockView': lockview, 'errors': errs}
            R['mismatches'] += errs
            log(kind, t, 'errors', len(errs), ' '.join(f"{r['code']}:{r['schedule']}->{r['actualZone']}" for r in ev['residents']))
            for e in errs[:6]: log('   ', e)
            for where, sel in SHOT_PLAN.get((t, kind), []):
                await shot(pg, kind, where, f'{OUT}/{kind}_{t}_{where}.png', sel)
            save()
        await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        if '1' in PARTS: await part1(b)
        if '2' in PARTS: await part2(b)
        if '3' in PARTS: await part3(b)
        if '4' in PARTS: await part4(b)
        if '5' in PARTS: await part5(b)
        await b.close()
    save()
    log('TOTAL mismatches', len(R['mismatches']), 'page errors', len(R['errors']))

# 【Phase 4D】5 番目 = 歩いているか（Phase 4B/4C の patrol。歩いている住人は同じ location のままでも位置が毎フレーム変わる）
POS_JS = "() => Object.fromEntries(Object.values(window.DHT.interior.characters).map(c => [c.id, [c.roomId, +c.group.position.x.toFixed(3), +c.group.position.z.toFixed(3), c.group.visible, !!c.moving]]))"

async def part2(b):
    """同じ室内のまま DHT.debug.setTime で再配置 → 乗り物を切り替え → 戻る。各ステップは setTime 直後（同じ更新周期）に評価"""
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    pg = await load(ctx, '?debug=1&time=0759')
    out = {}
    train0830 = None
    for kind, seq in [('train', ['0759', '0800', '1200', '1230', '1500', '1600']), ('ship', ['0759', '0800', '1200', '1230', '1500', '1600']), ('train', ['0230', '0830'])]:
        await enter(pg, kind)
        steps = []
        prev = await pg.evaluate(POS_JS)
        # 乗車直後：今の時刻の配置になっている
        ev0 = await pg.evaluate(EVAL_JS, {})
        errs = check_eval(f'{kind} board', ev0)
        for t in seq:
            moves0 = await pg.evaluate("window.DHT.interior.placer.moves")
            await pg.evaluate(f"window.DHT.debug.setTime('{t}')")
            ev = await pg.evaluate(EVAL_JS, {})  # 同じ JS タスク内：フレームを待たずに評価（RoomAccess・置き場所・見える区画が同じ周期で揃う）
            cur = await pg.evaluate(POS_JS)
            # 【Phase 4D】置き直し（schedule relocation）の数え方：同じ movement zone で patrol を続けている walker（Phase 4C：C・S・H・Y・A・Sy・M）は、
            #   setTime の間に歩いた分だけ位置が変わるが、placer は置き直していない（location が同じ）。その位置の変化は relocation に数えない
            continuing = {k for k in cur if prev[k][4] and cur[k][4] and prev[k][0] == cur[k][0]}
            moved = sorted(k for k in cur if cur[k][:3] != prev[k][:3] and k not in continuing)
            moves = await pg.evaluate("window.DHT.interior.placer.moves") - moves0
            e = check_eval(f'{kind} setTime {t}', ev)
            if moves != len(moved) and not (moves > len(moved)): e.append(f'{kind} {t} moves {moves} vs moved {moved}')
            await pg.wait_for_timeout(700)
            ev2 = await pg.evaluate(EVAL_JS, {})
            e += check_eval(f'{kind} setTime {t} +700ms', ev2)
            if kind == 'train' and t == '0830': train0830 = cur
            steps.append({'time': t, 'moved': moved, 'continuingWalkers': sorted(continuing), 'placerMoves': moves, 'locations': {r['code']: r['schedule'] for r in ev['residents']}, 'errors': e, 'charGroups': ev['charGroups'], 'colliders': ev['colliderCount'], 'charTargets': ev['targetCount']})
            errs += e
            prev = cur
            log(kind, t, 'moved', moved, 'errors', len(e))
        # 時計の「分」が変わったのを tick で拾う経路（refreshSchedule を呼ばない）
        await pg.evaluate("window.DHT.schedule.setScheduleTimeOverride('1830')")
        # headless（SwiftShader）は 1 fps 前後・dt は 0.1 s で頭打ちなので、tick（0.5 s ごと）が分の変化を拾うまで待つ
        await pg.wait_for_function("window.DHT.interior.placer.minute === 1110 && window.DHT.interior.access.minute === 1110", timeout=60000)
        ev = await pg.evaluate(EVAL_JS, {})
        e = check_eval(f'{kind} tick 1830', ev)
        errs += e
        steps.append({'time': '1830 (tick path)', 'locations': {r['code']: r['schedule'] for r in ev['residents']}, 'errors': e})
        # 同じ分の間は置き直さない（10 秒）
        m0 = await pg.evaluate("window.DHT.interior.placer.moves")
        await pg.wait_for_timeout(3000)
        m1 = await pg.evaluate("window.DHT.interior.placer.moves")
        if m1 != m0: errs.append(f'{kind} placer moved within same minute {m0}->{m1}')
        out.setdefault(kind, []).append({'steps': steps, 'errors': errs, 'sameMinuteMoves': m1 - m0})
        R['mismatches'] += errs
        await leave(pg)
    # 乗り物を切り替えても前の乗り物の座標を持ち越さない（列車 / 船のインスタンスは別。同じ時刻で別の置き場所）
    await pg.evaluate("window.DHT.debug.setTime('0830')")
    await enter(pg, 'ship')
    ship = await pg.evaluate(POS_JS)
    ev = await pg.evaluate(EVAL_JS, {})
    e = check_eval('ship after train', ev)
    # 【Phase 4D】船 08:30 の D：Phase 4C の正式仕様（schedule 改定）では D は non-walker・movement zone 0 分で、08:00–11:00 は Dining & Lounge。
    #   期待値は resolver の location → zone から取り（決め打ちしない）、Phase 4C の仕様（lounge）とも照合。列車の座標を持ち越さないことも確認
    exp = await pg.evaluate("() => { const m = window.DHT.schedule.getScheduleTime().minutesOfDay; const s = window.DHT.residents.getResidentState('pony', m, 'ship'); return [s.location, window.DHT.placementZones.ship[s.location]]; }")
    if ship['pony'][0] != exp[1] or exp[1] != 'lounge': e.append(f'ship pony zone {ship["pony"]} != schedule {exp}')
    if ship['pony'][4]: e.append(f'ship pony (non-walker) moving {ship["pony"]}')
    if train0830 and train0830['pony'][1:3] == ship['pony'][1:3]: e.append(f'ship pony kept train coordinates {train0830["pony"]} -> {ship["pony"]}')
    out['switch'] = {'ship0830': ship, 'errors': e}
    R['mismatches'] += e
    await leave(pg)
    R['runtime'] = out
    save()
    await ctx.close()

async def part3(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    pg = await load(ctx, '?debug=1&time=1230')
    res = {}
    for kind in ['train', 'ship']:
        await enter(pg, kind)
        await pg.evaluate("window.DHT.debug.setTime('1230')")
        r = await pg.evaluate("""() => { const I = window.DHT.interior, out = {};
          for (const id of ['rin', 'monkey', 'squirrel']) {
            const c = I.characters[id]; I.jumpTo('lounge');
            // 話しかける位置の手前（体の当たり判定の外）に立つ
            const a = c.target.anchor; const fx = -Math.sin(c.facing), fz = -Math.cos(c.facing);
            let best = null;
            for (let k = 0; k < 64 && !best; k++) { const ang = k / 64 * Math.PI * 2; for (const d of [0.55, 0.7, 0.85]) {
              const x = a.x + Math.cos(ang) * d, z = a.z + Math.sin(ang) * d;
              if (I.colliders.some(q => q.enabled && q.block && x > q.min.x - 0.15 && x < q.max.x + 0.15 && z > q.min.z - 0.15 && z < q.max.z + 0.15)) continue;
              I.teleport(x, z); I.update(0.016); const t = I._nearestTarget(); if (t?.char === c) { best = [x, z]; break; } } }
            if (!best) { out[id] = { reachable: false }; continue; }
            I._interact();
            const s = window.DHT.residents.getResidentState(id, 750, I.kind);
            out[id] = { reachable: true, at: best, talkOpen: !!I.talk, text: I.$talkText.textContent, expected: s.dialogue, match: I.$talkText.textContent === s.dialogue, name: I.$talkName.textContent };
            I._closeTalk();
          }
          // 元の部屋（Room1 のリンさんの席）には話しかける対象が残っていない
          const home = I.characters.rin.homeSeat; I.jumpTo('room1'); I.teleport(home.x - Math.sin(home.facing) * 0.6, home.z - Math.cos(home.facing) * 0.6); I.update(0.016);
          const t = I._nearestTarget(); out.oldRoomTarget = t ? (t.kind + ':' + (t.id ?? '')) : null;
          return out; }""")
        # sleeping の住人（Lock 中の部屋の中に入った場合）：会話は開かず、表示は「💤 おやすみ中」
        await pg.evaluate("window.DHT.debug.setTime('0230')")
        r['sleeping'] = await pg.evaluate("""() => { const I = window.DHT.interior; const c = I.characters.rin; const s = c.seat;
          I.teleport(s.x - Math.sin(c.facing) * 0.75, s.z - Math.cos(c.facing) * 0.75); I.update(0.016); I.update(0.016);
          const t = I._nearestTarget(); const label = t ? I._promptLabel(t) : null; I._interact();
          return { target: t?.id ?? null, label, talkOpen: !!I.talk, toast: I.$toast.textContent, lines: c.lines.length, dialogue: c.schedule?.dialogue ?? null }; }""")
        await pg.screenshot(path=f'{OUT}/{kind}_0230_sleeping_rin_prompt.png')
        e = []
        for id in ['rin', 'monkey', 'squirrel']:
            if not r[id].get('reachable') or not r[id].get('match'): e.append(f'{kind} talk {id} {r[id]}')
        if r['oldRoomTarget'] and r['oldRoomTarget'].startswith('char'): e.append(f'{kind} old room still has char target {r["oldRoomTarget"]}')
        sl = r['sleeping']
        if sl['talkOpen'] or 'undefined' in (sl['toast'] or '') or sl['label'] not in ('💤 おやすみ中', None): e.append(f'{kind} sleeping UI {sl}')
        r['errors'] = e
        R['mismatches'] += e
        res[kind] = r
        log(kind, 'interaction', json.dumps(r, ensure_ascii=False)[:400])
        await leave(pg)
    R['interaction'] = res
    save()
    await ctx.close()

async def part4(b):
    res = {}
    for name, vp in [('portrait', {'width': 390, 'height': 844}), ('landscape', {'width': 844, 'height': 390})]:
        ctx = await b.new_context(viewport=vp, is_mobile=True, has_touch=True, device_scale_factor=2)
        pg = await load(ctx, '?debug=1&time=0230')
        await enter(pg, 'ship')
        ev = await pg.evaluate(EVAL_JS, {})
        e = check_eval(f'mobile {name}', ev)
        touch = await pg.evaluate("() => ({ touchUI: !!window.DHT.interior.touchUI, isTouch: document.body.classList.contains('is-touch') || document.documentElement.classList.contains('is-touch') })")
        # 現在地メニューをタップ → Aft Observation Deck（Syさんがいる）
        await pg.tap('[data-room1="zone-btn"]') if await pg.query_selector('[data-room1="zone-btn"]') else None
        await pg.wait_for_timeout(300)
        btn = await pg.query_selector('[data-room1="zone-menu"] [data-zone="aft"]')
        if btn: await btn.tap()
        await pg.wait_for_timeout(1200)
        st = await pg.evaluate("() => { const I = window.DHT.interior; return { zone: I.zone.id, tiger: [I.characters.tiger.roomId, I.characters.tiger.group.visible], room2Btn: document.querySelector('[data-room1=zone-menu] [data-zone=room2]')?.disabled }; }")
        if st['zone'] != 'aft' or st['tiger'] != ['aft', True]: e.append(f'mobile {name} aft {st}')
        await pg.screenshot(path=f'{OUT}/mobile_{name}_ship_0230_aft.png')
        res[name] = {'touch': touch, 'state': st, 'placements': {r['code']: r['actualZone'] for r in ev['residents']}, 'errors': e}
        R['mismatches'] += e
        log('mobile', name, st, touch, e)
        await ctx.close()
    R['mobile'] = res
    save()

async def part5(b):
    """performance：廊下の中央・個室の扉をすべて開けた状態（Phase 3 と同じ条件）で 3 秒の平均。Room Lock・mixer の数"""
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    res = {}
    for kind in ['train', 'ship']:
        for t in ['0230', '0830', '1830']:
            pg = await load(ctx, f'?debug=1&time={t}')
            await enter(pg, kind)
            await pg.evaluate("() => { const I = window.DHT.interior; I.jumpTo('corridor'); }")
            r = await pg.evaluate("""async () => { const I = window.DHT.interior; I.jumpTo('corridor');
              for (const z of I.access.zoneIds) { const d = I.doorById[z + '-door']; if (!I.access.isLockedOut(z)) { d.target = 1; d.open = 1; I._applyDoor(d); } }
              I._visKey = null; await new Promise(r => setTimeout(r, 1500));
              let draws = 0, tris = 0, n = 0; const t0 = performance.now();
              while (performance.now() - t0 < 3000) { await new Promise(r => requestAnimationFrame(r)); draws += I.renderer.info.render.calls; tris += I.renderer.info.render.triangles; n++; }
              // placer の 1 回の sync のコスト（9 人・分が変わったときだけ）
              let syncMs = null; if (I.placer) { const s0 = performance.now(); for (let i = 0; i < 200; i++) I.placer.sync(true); syncMs = (performance.now() - s0) / 200; }
              return { frames: n, draws: Math.round(draws / n), tris: Math.round(tris / n), activeMixers: Object.values(I.characters).filter(c => c.group.visible).map(c => c.id), visible: [...I.visible].sort(), syncMs: syncMs == null ? null : +syncMs.toFixed(3) }; }""")
            res[f'{kind}_{t}'] = r
            log('perf', kind, t, r)
            await pg.close()
    R['perf'][OPT.get('perfTag', 'phase4a')] = res
    save()
    await ctx.close()

if __name__ == '__main__':
    asyncio.run(main())
