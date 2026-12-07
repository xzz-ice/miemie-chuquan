import { sys, view } from 'cc';

declare const wx: any;

const KEY_PROFILE = 'mmcq_profile_v1';

export interface WechatProfile {
  nickName: string;
  avatarUrl: string;
  /** 1=男 2=女 0=未知 */
  gender: number;
}

/** 微信用户资料：原生按钮授权 + 本地缓存。拒绝授权可重试，不阻断游戏 */
class ProfileService {
  private cached: WechatProfile | null = null;
  private button: any = null;

  constructor() {
    try {
      const raw = sys.localStorage.getItem(KEY_PROFILE);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.nickName === 'string' && typeof parsed.avatarUrl === 'string') {
          this.cached = { ...parsed, gender: typeof parsed.gender === 'number' ? parsed.gender : 0 };
        }
      }
    } catch {
      /* 存档损坏视为未授权 */
    }
  }

  get profile(): WechatProfile | null {
    return this.cached;
  }

  get avatarUrl(): string {
    return this.cached?.avatarUrl ?? '';
  }

  get nickName(): string {
    return this.cached?.nickName || '微信用户';
  }

  get gender(): number {
    return this.cached?.gender ?? 0;
  }

  /**
   * 在指定区域覆盖透明的微信原生按钮。用户点击授权后回调并销毁按钮。
   * x/y 为 Cocos 页面逻辑坐标（相对屏幕中心，y 向上），w/h 为逻辑宽高。
   */
  request(x: number, y: number, w: number, h: number, onDone: (p: WechatProfile | null) => void): void {
    const wxsys = typeof wx !== 'undefined' ? wx : (globalThis as any).wx;
    if (!wxsys || typeof wxsys.createUserInfoButton !== 'function') {
      onDone(null);
      return;
    }
    this.destroyButton();
    const vs = view.getVisibleSize();
    // wx 原生按钮坐标单位是 windowWidth/windowHeight（px），
    // Cocos getVisibleSize 是设计分辨率；必须按 windowWidth/设计宽 换算，否则按钮偏移点不到。
    let winW = vs.width;
    let winH = vs.height;
    try {
      const info = wxsys.getSystemInfoSync?.();
      if (info && info.windowWidth > 0) { winW = info.windowWidth; winH = info.windowHeight; }
    } catch { /* 用设计分辨率兜底 */ }
    const scale = winW / vs.width;
    const left = (winW / 2 + x * scale - w * scale / 2);
    const top = (winH / 2 - y * scale - h * scale / 2);
    try {
      this.button = wxsys.createUserInfoButton({
        type: 'text',
        text: '',
        style: {
          left, top, width: w * scale, height: h * scale,
          backgroundColor: '#00000000', color: '#00000000',
          textAlign: 'center', fontSize: 1, lineHeight: 1,
        },
      });
      this.button.onTap((res: any) => {
        const finish = (info: any) => {
          const profile: WechatProfile | null = info
            ? { nickName: info.nickName || '微信用户', avatarUrl: info.avatarUrl || '', gender: info.gender ?? 0 }
            : null;
          if (profile) {
            this.cached = profile;
            try { sys.localStorage.setItem(KEY_PROFILE, JSON.stringify(profile)); } catch { /* ignore */ }
          }
          this.destroyButton();
          onDone(profile);
        };
        // 新版基础库：button 回调不再带 userInfo，需再调 getUserProfile 才会弹授权窗
        const direct = res?.userInfo;
        if (direct) { finish(direct); return; }
        if (typeof wxsys.getUserProfile === 'function') {
          try {
            wxsys.getUserProfile({
              desc: '用于展示你的头像和昵称',
              success: (r: any) => finish(r?.userInfo ?? null),
              fail: () => finish(null),
            });
            return;
          } catch { /* 落到下面的失败处理 */ }
        }
        finish(null);
      });
    } catch {
      onDone(null);
    }
  }

  /** 页面销毁或不再需要时移除原生按钮 */
  destroyButton(): void {
    if (this.button) {
      try { this.button.destroy(); } catch { /* ignore */ }
      this.button = null;
    }
  }
}

export const profileService = new ProfileService();
