import { AudioClip, resources, SpriteFrame } from 'cc';

const IMAGE_NAMES = [
  'sheep_base',
  'sheep_pusher',
  'sheep_formation',
  'sheep_stopper',
  'sheep_reverser',
  'sheep_jumper',
  'sheep_cleaner',
  'sheep_armor',
  'sheep_echo',
  'sheep_sleeper',
  'sheep_straw',
  'sheep_timid',
  'obstacle_crate',
  'obstacle_crate_break',
  'tile_turn',
  'icon_main',
  'icon_daily',
  'icon_expert',
  'icon_album',
  'icon_settings',
  'icon_undo',
  'icon_horn_active',
  'icon_horn_add',
  'obstacle_stone',
  'obstacle_wall',
  'obstacle_fence',
  'ui_pasture_gate',
  'ui_home_banner',
  'ui_fail_popup_bg',
  'ui_result_bg',
  'ui_share_card',
  'bg_grass',
  'default_avatar',
];

const CLIP_NAMES = [
  'bgm/bgm_home',
  'bgm/bgm_game',
  'sfx/sfx_ui_click',
  'sfx/sfx_sheep_start',
  'sfx/sfx_step_normal',
  'sfx/sfx_step_fast',
  'sfx/sfx_collision_bump',
  'sfx/sfx_adjacent_bump',
  'sfx/sfx_exit',
  'sfx/sfx_level_complete',
  'sfx/sfx_fail',
  'sfx/sfx_deadlock',
  'sfx/sfx_undo',
  'sfx/sfx_video_reward',
  'sfx/sfx_crate_break',
];

function loadSprite(path: string): Promise<[string, SpriteFrame]> {
  return new Promise((resolve, reject) => {
    resources.load(`${path}/spriteFrame`, SpriteFrame, (err, sf) => {
      if (err || !sf) reject(err ?? new Error(`sprite not found: ${path}`));
      else resolve([path.replace('images/', ''), sf]);
    });
  });
}

function loadClip(path: string): Promise<[string, AudioClip]> {
  return new Promise((resolve, reject) => {
    resources.load(`audio/${path}`, AudioClip, (err, clip) => {
      if (err || !clip) reject(err ?? new Error(`clip not found: ${path}`));
      else resolve([path, clip]);
    });
  });
}

/** 统一的图片 / 音频资源缓存，页面只按名字取用 */
export class AssetHub {
  private frames = new Map<string, SpriteFrame>();
  private clips = new Map<string, AudioClip>();
  loaded = false;

  async preload(): Promise<void> {
    if (this.loaded) return;
    const images = await Promise.all(
      IMAGE_NAMES.map((name) => loadSprite(`images/${name}`).catch(() => null)),
    );
    images.forEach((item) => {
      if (item) this.frames.set(item[0], item[1]);
    });
    const audio = await Promise.all(CLIP_NAMES.map((name) => loadClip(name).catch(() => null)));
    audio.forEach((item) => {
      if (item) this.clips.set(item[0], item[1]);
    });
    this.loaded = true;
  }

  frame(name: string): SpriteFrame | null {
    return this.frames.get(name) ?? null;
  }

  clip(name: string): AudioClip | null {
    return this.clips.get(name) ?? null;
  }
}
