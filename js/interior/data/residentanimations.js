/**
 * interior/data/residentanimations.js — 【Phase 4B】住人 GLB の AnimationClip 棚卸し（生成ファイル。手で編集しない）
 *   生成：node tools/emit_resident_animations.mjs（tools/glb_anim_inventory.mjs が GLB の JSON / BIN を直接読む）
 *   idle … いま runtime で再生している clip（characters.js の選び方と同じ）。walk … GLB に実在し、ループでき、その場で足踏みする clip
 *   walk が null の住人は Phase 4B では歩かせない（stationary fallback）
 */
export const RESIDENT_ANIMATIONS = Object.freeze({
  "rin": {
    "model": "models/characters/rin.glb",
    "bones": 64,
    "skeletonRoot": "root",
    "clips": [],
    "idle": null,
    "walk": null,
    "walkRootMotion": null,
    "reason": "no AnimationClip in GLB"
  },
  "monkey": {
    "model": "models/characters/monkey.glb",
    "bones": 24,
    "skeletonRoot": "Root",
    "clips": [
      {
        "name": "Idle",
        "duration": 4
      },
      {
        "name": "Walk",
        "duration": 1
      },
      {
        "name": "Sit",
        "duration": 4
      },
      {
        "name": "SitDown",
        "duration": 1.4
      },
      {
        "name": "SitIdle",
        "duration": 6
      },
      {
        "name": "StandUp",
        "duration": 1.4
      },
      {
        "name": "Expr_Blink",
        "duration": 0.3
      },
      {
        "name": "Expr_MouthOpen",
        "duration": 1.2
      },
      {
        "name": "Expr_Smile",
        "duration": 1.6
      }
    ],
    "idle": "SitIdle",
    "walk": "Walk",
    "walkRootMotion": "in-place（腰の揺れ 1.4 cm・正味 0）",
    "reason": null
  },
  "squirrel": {
    "model": "models/characters/squirrel.glb",
    "bones": 27,
    "skeletonRoot": "Root",
    "clips": [
      {
        "name": "Idle",
        "duration": 4
      },
      {
        "name": "Walk",
        "duration": 0.6
      },
      {
        "name": "Sit",
        "duration": 4
      },
      {
        "name": "SitDown",
        "duration": 1.3
      },
      {
        "name": "SitIdle",
        "duration": 6
      },
      {
        "name": "StandUp",
        "duration": 1.3
      },
      {
        "name": "Expr_Blink",
        "duration": 0.3
      },
      {
        "name": "Expr_MouthOpen",
        "duration": 1.2
      },
      {
        "name": "Expr_Smile",
        "duration": 1.6
      }
    ],
    "idle": "SitIdle",
    "walk": "Walk",
    "walkRootMotion": "in-place（腰の揺れ 0.8 cm・正味 0）",
    "reason": null
  },
  "duck": {
    "model": "models/characters/duck.glb",
    "bones": 22,
    "skeletonRoot": "Root",
    "clips": [
      {
        "name": "Idle",
        "duration": 4
      },
      {
        "name": "Walk",
        "duration": 0.7
      },
      {
        "name": "Sit",
        "duration": 4
      },
      {
        "name": "SitDown",
        "duration": 1.2
      },
      {
        "name": "SitIdle",
        "duration": 6
      },
      {
        "name": "StandUp",
        "duration": 1.2
      },
      {
        "name": "Expr_Blink",
        "duration": 0.3
      },
      {
        "name": "Expr_MouthOpen",
        "duration": 1.2
      },
      {
        "name": "Expr_Smile",
        "duration": 1.6
      }
    ],
    "idle": "SitIdle",
    "walk": "Walk",
    "walkRootMotion": "in-place（腰の揺れ 2.4 cm・正味 0）",
    "reason": null
  },
  "dog": {
    "model": "models/characters/dog.glb",
    "bones": 31,
    "skeletonRoot": "Root",
    "clips": [
      {
        "name": "Idle",
        "duration": 2
      },
      {
        "name": "Sit",
        "duration": 2.4
      },
      {
        "name": "SitIdle",
        "duration": 2
      },
      {
        "name": "Stand",
        "duration": 0.0333
      },
      {
        "name": "TailWag",
        "duration": 1
      },
      {
        "name": "Walk",
        "duration": 1.0667
      }
    ],
    "idle": "SitIdle",
    "walk": "Walk",
    "walkRootMotion": "in-place（腰の揺れ 0.8 cm・正味 0）",
    "reason": null
  },
  "cat": {
    "model": "models/characters/hachiware_cat.glb",
    "bones": 32,
    "skeletonRoot": "root",
    "clips": [
      {
        "name": "idle",
        "duration": 4
      },
      {
        "name": "blink",
        "duration": 0.3667
      },
      {
        "name": "tail_wag",
        "duration": 2
      },
      {
        "name": "Walk",
        "duration": 1.0667
      }
    ],
    "idle": "idle",
    "walk": "Walk",
    "walkRootMotion": "in-place（腰の揺れ 0.4 cm・正味 0）",
    "reason": null
  },
  "pony": {
    "model": "models/characters/kouma.glb",
    "bones": 31,
    "skeletonRoot": "root",
    "clips": [
      {
        "name": "idle",
        "duration": 4
      },
      {
        "name": "tail_wag",
        "duration": 1.2
      },
      {
        "name": "blink",
        "duration": 0.3333
      },
      {
        "name": "Walk",
        "duration": 1.2
      }
    ],
    "idle": "idle",
    "walk": "Walk",
    "walkRootMotion": "in-place（腰の揺れ 0.8 cm・正味 0）",
    "reason": null
  },
  "tiger": {
    "model": "models/characters/baby_tiger.glb",
    "bones": 33,
    "skeletonRoot": "root",
    "clips": [
      {
        "name": "idle",
        "duration": 3
      },
      {
        "name": "tail_wag",
        "duration": 1.2
      },
      {
        "name": "blink",
        "duration": 0.6
      },
      {
        "name": "Walk",
        "duration": 1.0667
      }
    ],
    "idle": "idle",
    "walk": "Walk",
    "walkRootMotion": "in-place（腰の揺れ 0.0 cm・正味 0）",
    "reason": null
  },
  "rabbit": {
    "model": "models/characters/rabbit.glb",
    "bones": 26,
    "skeletonRoot": "hips",
    "clips": [
      {
        "name": "idle",
        "duration": 4
      },
      {
        "name": "blink",
        "duration": 0.36
      },
      {
        "name": "ear_twitch",
        "duration": 1.2
      },
      {
        "name": "nose_twitch",
        "duration": 0.8
      },
      {
        "name": "Walk",
        "duration": 1.0667
      }
    ],
    "idle": "idle",
    "walk": "Walk",
    "walkRootMotion": "in-place（腰の揺れ 0.0 cm・正味 0）",
    "reason": null
  }
});
