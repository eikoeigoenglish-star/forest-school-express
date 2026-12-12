/**
 * interior/data/residents.js — 【v21】動物 8 匹のユーザー向け表示名（唯一の定義）
 * ---------------------------------------------------------------------------
 * 内部 ID（キー）・GLB・アニメーション・部屋の ID は変えない。表示名とアイコンだけをここで持つ。
 *   characters.js / shipcharacters.js … 会話の名前・名札
 *   data/dohentai.js                  … DOHENTAI Ranking（API の人物コード code ⇔ 内部 ID）
 *   data/signage.js                   … News の文言
 */
export const RESIDENTS = {
  monkey: { code: 'C', name: 'Cさん', emoji: '🐵' },
  squirrel: { code: 'S', name: 'Sさん', emoji: '🐿️' },
  duck: { code: 'H', name: 'Hさん', emoji: '🦆' },
  dog: { code: 'Y', name: 'Yさん', emoji: '🐶' },
  cat: { code: 'A', name: 'Aさん', emoji: '🐱' },
  pony: { code: 'D', name: 'Dさん', emoji: '🐴' },
  tiger: { code: 'Sy', name: 'Syさん', emoji: '🐯' },
  rabbit: { code: 'M', name: 'Mさん', emoji: '🐰' },
};

/** 表示名（内部 ID → 'Cさん' など。未知の ID はそのまま） */
export const residentName = (id) => RESIDENTS[id]?.name ?? id;
