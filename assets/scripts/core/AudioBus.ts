import { AudioClip, AudioSource, game, Game, Node } from 'cc';
import { AssetHub } from './AssetHub';
import { Progress } from './Progress';

declare const wx: any;

/** BGM 常驻播放，音效走 one-shot，音量受设置面板控制 */
export class AudioBus {
  private hub: AssetHub;
  private progress: Progress;
  private bgm: AudioSource;
  private sfx: AudioSource;
  private currentBgm = '';
  /** 进入后台前是否在播放，用于 onShow 时决定是否恢复 */
  private wasPlayingBeforeHide = false;

  constructor(hub: AssetHub, progress: Progress, parent: Node) {
    this.hub = hub;
    this.progress = progress;
    const node = new Node('AudioBus');
    if (parent && parent.isValid) {
      parent.addChild(node);
    } else {
      // 兜底：parent 无效时不挂载，避免 addChild of null
      return;
    }
    this.bgm = node.addComponent(AudioSource);
    this.bgm.loop = true;
    this.bgm.volume = 0.55;
    this.sfx = node.addComponent(AudioSource);
    this.sfx.volume = 0.8;

    this.bindLifecycle();
  }

  /** 监听前后台切换：锁屏/最小化/切后台时暂停 BGM，回前台时恢复 */
  private bindLifecycle(): void {
    // 1) 微信小游戏：onHide / onShow
    try {
      if (typeof wx !== 'undefined') {
        if (wx.onHide) {
          wx.onHide(() => this.onHide());
        }
        if (wx.onShow) {
          wx.onShow(() => this.onShow());
        }
      }
    } catch {
      /* 忽略 */
    }

    // 2) Cocos 引擎：game 的 hide/show 事件（微信小游戏 + 原生都会触发）
    game.on(Game.EVENT_HIDE, this.onHide, this);
    game.on(Game.EVENT_SHOW, this.onShow, this);

    // 3) 浏览器端：visibilitychange（web 预览/桌面调试）
    try {
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) this.onHide();
          else this.onShow();
        });
      }
    } catch {
      /* 忽略 */
    }
  }

  private onHide(): void {
    this.wasPlayingBeforeHide = this.bgm.playing;
    if (this.bgm.playing) {
      this.bgm.pause();
    }
    this.sfx.stop();
  }

  private onShow(): void {
    if (this.wasPlayingBeforeHide && this.currentBgm && this.progress.settings.bgm) {
      this.bgm.play();
    }
    this.wasPlayingBeforeHide = false;
  }

  playBgm(name: 'bgm_home' | 'bgm_game'): void {
    if (this.currentBgm === name && this.bgm.playing) return;
    const clip = this.hub.clip(`bgm/${name}`);
    if (!clip) return;
    this.currentBgm = name;
    if (!this.progress.settings.bgm) return;
    this.bgm.stop();
    this.bgm.clip = clip;
    this.bgm.play();
  }

  refreshBgm(): void {
    if (!this.progress.settings.bgm) {
      this.bgm.pause();
    } else if (this.currentBgm) {
      const clip = this.hub.clip(`bgm/${this.currentBgm}`);
      if (clip) {
        this.bgm.clip = clip;
        this.bgm.play();
      }
    }
  }

  play(name: string, volume = 1): void {
    if (!this.progress.settings.sfx) return;
    const clip: AudioClip | null = this.hub.clip(`sfx/${name}`);
    if (clip) this.sfx.playOneShot(clip, volume);
  }

  click(): void {
    this.play('sfx_ui_click', 0.8);
  }

  vibrate(): void {
    if (!this.progress.settings.vibration) return;
    try {
      if (typeof wx !== 'undefined' && wx.vibrateShort) wx.vibrateShort({ type: 'light' });
    } catch {
      /* 平台不支持则忽略 */
    }
  }
}
