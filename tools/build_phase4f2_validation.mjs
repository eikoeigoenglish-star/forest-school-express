// 【Phase 4F-2】docs/phase4f2_validation.json を作る（repo のルートから）
//   node tools/build_phase4f2_validation.mjs <phase4f2_qa_results.json> [phase4f1_qa_results.json] [unit_pass/unit_total]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const [qaPath, f1Path, unit] = process.argv.slice(2);
const Q = JSON.parse(readFileSync(qaPath, 'utf8'));
const F1 = f1Path && existsSync(f1Path) ? JSON.parse(readFileSync(f1Path, 'utf8')) : null;
const css = readFileSync(root('css/style.css'), 'utf8');
const tok = (n) => (new RegExp(`${n}\\s*:\\s*([^;]+);`).exec(css.replace(/\/\*[\s\S]*?\*\//g, '')) ?? [])[1]?.trim() ?? null;

const urls = Q.urls;
const day = urls.day;
const [unitPass, unitTotal] = (unit ?? '').split('/').map(Number);
const out = {
  phase: '4F-2 HUD / Branding Unification',
  generated_by: 'tools/build_phase4f2_validation.mjs',
  dht_brand_text_present: Object.values(urls).some((u) => u.dhtBrandInHud),
  dht_route_label_visible_elsewhere: Math.max(...Object.values(urls).map((u) => u.dhtRouteLabelsVisible ?? 0)) > 0, // MAP の経路ラベル「DHT EXPRESS 0 km」（HUD ではない。known issue）
  journey_progress_theme: { theme: day.theme, background: day.slabBg, backdrop_filter: day.slabBackdrop },
  today_hud_theme: { theme: urls['day compact'].theme, background: 'var(--hud-dark-bg-strong)', number_text: urls['day compact'].miniText },
  today_number_font: { css_hook: tok('--hud-num-font'), computed: day.todayFont, senobi_gothic_available: false, status: 'FONT ASSET REQUIRED (fallback in use)' },
  today_number_scale: {
    expanded: { before_px: 34, after_px: day.todaySize, ratio: +(day.todaySize / 34).toFixed(2), km_px: day.todayKmSize, yesterday_px: day.prevSize, label_px: day.capSize },
    compact: { before_px: 21, after_px: urls['day compact'].miniSize, ratio: +(urls['day compact'].miniSize / 21).toFixed(2), km_px: urls['day compact'].miniKmSize },
    method: 'font-size / line-height / letter-spacing only (transform: none)',
  },
  ship_hidden_at_1325: urls.boundary_train.shipHidden === true && urls.boundary_train.shipDisplay === 'none',
  ship_visible_at_1326: urls.boundary_ship.shipHidden === false && urls.boundary_ship.shipDisplay !== 'none',
  journey_state_regression: {
    spec_urls: Object.fromEntries(Object.entries(urls).map(([k, u]) => [k, u.state])),
    prelaunch: Q.prelaunch,
    phase4f1_browser_qa: F1 ? { failures: F1.failures.length, runtime_errors: F1.errors.length, urls: Object.keys(F1.urls).length } : null,
  },
  digits: Object.fromEntries(Object.entries(Q.digits).map(([k, d]) => [k, { shown: d.today, state: d.state, number_width_px: d.todayRect && Math.round(d.todayRect.w), panel_width_px: d.panel && Math.round(d.panel.w), overflow: d.overflow, inside_panel: d.inside, overlaps: d.overlaps }])),
  responsive: Q.responsive,
  timeModes: ['morning', 'day', 'evening', 'night'].map((t) => ({ timeMode: t, ok: !Q.failures.some((f) => f.startsWith(t)) })),
  interior: Object.fromEntries(Object.entries(Q.interior).map(([k, v]) => [k, { theme: v.hudTheme, zone: v.zone, plate_radius: v.plateRadius, controls_bg: v.keysBg, controls_radius: v.keysRadius, dht_in_hud: v.dhtInHud }])),
  unit_tests: { pass: unitPass || null, total: unitTotal || null },
  runtime_errors: Q.errors.length + (F1 ? F1.errors.length : 0),
  qa_failures: Q.failures.length,
  nan_present: Q.failures.some((f) => /NaN/.test(f)),
};
writeFileSync(root('docs/phase4f2_validation.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log('docs/phase4f2_validation.json', out.dht_brand_text_present, out.ship_hidden_at_1325, out.ship_visible_at_1326);
