// 【Phase 4B】GLB の棚卸し → js/interior/data/residentanimations.js（生成ファイル）・qa/phase4b/animation_inventory.json
// usage: node tools/emit_resident_animations.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { inventory, classify } from './glb_anim_inventory.mjs';
const MODELS = { rin: 'rin.glb', monkey: 'monkey.glb', squirrel: 'squirrel.glb', duck: 'duck.glb', dog: 'dog.glb', cat: 'hachiware_cat.glb', pony: 'kouma.glb', tiger: 'baby_tiger.glb', rabbit: 'rabbit.glb' };
const out = {};
const full = {};
for (const [id, f] of Object.entries(MODELS)) {
  const inv = inventory(`models/characters/${f}`);
  const cl = classify(inv);
  full[id] = { ...inv, classification: cl };
  out[id] = { model: `models/characters/${f}`, bones: inv.bones, skeletonRoot: inv.skins[0]?.roots?.[0] ?? null, clips: inv.clips.map((c) => ({ name: c.name, duration: c.duration })), idle: cl.idle, walk: cl.walk, walkRootMotion: cl.walkRootMotion, reason: cl.reason };
}
const js = `/**
 * interior/data/residentanimations.js — 【Phase 4B】住人 GLB の AnimationClip 棚卸し（生成ファイル。手で編集しない）
 *   生成：node tools/emit_resident_animations.mjs（tools/glb_anim_inventory.mjs が GLB の JSON / BIN を直接読む）
 *   idle … いま runtime で再生している clip（characters.js の選び方と同じ）。walk … GLB に実在し、ループでき、その場で足踏みする clip
 *   walk が null の住人は Phase 4B では歩かせない（stationary fallback）
 */
export const RESIDENT_ANIMATIONS = Object.freeze(${JSON.stringify(out, null, 2)});
`;
writeFileSync('js/interior/data/residentanimations.js', js);
mkdirSync('qa/phase4b', { recursive: true });
writeFileSync('qa/phase4b/animation_inventory.json', JSON.stringify(full, null, 1));
console.log(Object.entries(out).map(([id, v]) => `${id}: idle=${v.idle} walk=${v.walk} ${v.reason ?? ''}`).join('\n'));
