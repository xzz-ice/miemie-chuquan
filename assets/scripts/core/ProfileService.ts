import { sys, view } from 'cc';

declare const wx: any;

const KEY_PROFILE = 'mmcq_profile_v1';
const KEY_PRIVACY = 'mmcq_privacy_agreed_v1';
const MAX_AUTO_RETRY = 2;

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
  /** 最近一次授权按钮位置，供自动重新拉起时复用 */
  private lastRect: { x: number; y: number; w: number; h: number } | null = null;
  /** 用户拒绝隐私指引时停止自动重试，避免反复弹窗 */
  private autoRetryAllowed = true;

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

  /** 用户是否同意过隐私指引；未同意时启动阶段不主动调用 getUserInfo，避免自动弹窗 */
  get privacyAgreed(): boolean {
    try { return sys.localStorage.getItem(KEY_PRIVACY) === '1'; } catch { return false; }
  }

  markPrivacyAgreed(agreed: boolean): void {
    try { sys.localStorage.setItem(KEY_PRIVACY, agreed ? '1' : '0'); } catch { /* ignore */ }
  }

  /** 用户在隐私弹窗点「暂不同意」后调用，停止头像授权自动重试 */
  abortAutoRetry(): void {
    this.autoRetryAllowed = false;
  }

  /**
   * 在指定区域覆盖透明的微信原生按钮。用户点击授权后回调并销毁按钮。
   * x/y 为 Cocos 页面逻辑坐标（相对屏幕中心，y 向上），w/h 为逻辑宽高。
   * 未拿到用户信息时自动重新拉起授权，最多重试 MAX_AUTO_RETRY 次。
   */
  request(x: number, y: number, w: number, h: number, onDone: (p: WechatProfile | null) => void): void {
    this.lastRect = { x, y, w, h };
    this.autoRetryAllowed = true;
    this.showButton(x, y, w, h, onDone, 0);
  }

  private showButton(
    x: number, y: number, w: number, h: number,
    onDone: (p: WechatProfile | null) => void, attempt: number,
  ): void {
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

    const retry = () => {
      this.destroyButton();
      if (this.autoRetryAllowed && attempt < MAX_AUTO_RETRY) {
        console.warn(`[授权调试] 未获取到用户信息，自动重新拉起授权 ${attempt + 1}/${MAX_AUTO_RETRY}`);
        setTimeout(() => this.showButton(x, y, w, h, onDone, attempt + 1), 300);
      } else {
        console.warn('[授权调试] 停止自动重试（用户拒绝隐私指引或已达上限）');
        onDone(null);
      }
    };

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
        // 小游戏官方：回调直接返回 userInfo；判定 errMsg:ok + rawData 才有效
        const ok = res && typeof res.errMsg === 'string' && res.errMsg.indexOf(':ok') > -1 && !!res.rawData;
        console.log('[授权调试] tap回调 errMsg=', res?.errMsg, '有rawData=', !!res?.rawData, '有userInfo=', !!res?.userInfo);
        const info = ok ? res.userInfo : null;
        const profile: WechatProfile | null = info
          ? { nickName: info.nickName || '微信用户', avatarUrl: info.avatarUrl || '', gender: info.gender ?? 0 }
          : null;
        console.log('[授权调试] 按钮回调 avatarUrl=', profile?.avatarUrl || '(空)');
        if (!profile) { retry(); return; }
        this.cached = profile;
        try { sys.localStorage.setItem(KEY_PROFILE, JSON.stringify(profile)); } catch { /* ignore */ }
        this.destroyButton();
        onDone(profile);
      });
    } catch (err) {
      console.warn('[授权调试] 创建授权按钮失败', err);
      retry();
    }
  }

  /** 资料刷新拿不到用户信息时，复用上次按钮位置自动重新拉起授权 */
  private relaunchAuth(onDone: (p: WechatProfile | null) => void): void {
    const rect = this.lastRect ?? { x: 0, y: 0, w: 360, h: 120 };
    console.log('[授权调试] 自动重新拉起授权按钮', JSON.stringify(rect));
    this.request(rect.x, rect.y, rect.w, rect.h, onDone);
  }

  /**
   * 已授权时按官方推荐用 wx.getSetting + wx.getUserInfo 刷新资料。
   * 按钮授权只在首次使用；之后昵称/头像可能被用户修改，需重新获取。
   * 注意：部分真机 getSetting 返回 auth_item 数组而非 authSetting，且不含 userInfo 项，
   * 因此不能因判定失败就跳过 getUserInfo，否则头像永远不刷新。
   */
  refreshIfAuthorized(
    onUpdated?: (p: WechatProfile) => void,
    retryRect?: { x: number; y: number; w: number; h: number },
  ): void {
    const wxsys = typeof wx !== 'undefined' ? wx : (globalThis as any).wx;
    if (!wxsys || typeof wxsys.getUserInfo !== 'function') return;
    if (retryRect) this.lastRect = retryRect;
    // 未在设置页同意隐私指引前，不主动调用 getUserInfo，避免触发隐私弹窗
    if (!this.privacyAgreed) return;

    const relaunch = () => this.relaunchAuth((p) => {
      if (p && onUpdated) onUpdated(p);
    });

    const fetch = () => {
      wxsys.getUserInfo({
        success: (res: any) => {
          let info = res?.userInfo;
          if (!info && typeof res?.rawData === 'string') {
            try { info = JSON.parse(res.rawData); } catch { /* ignore */ }
          }
          if (!info) { console.warn('[授权调试] getUserInfo 无 userInfo，自动重新授权'); relaunch(); return; }
          const next: WechatProfile = {
            nickName: info.nickName || '微信用户',
            avatarUrl: info.avatarUrl || '',
            gender: info.gender ?? 0,
          };
          console.log('[授权调试] getUserInfo 刷新 avatarUrl=', next.avatarUrl || '(空)');
          // 未授权时接口可能返回匿名资料，忽略以免覆盖真实缓存
          if (next.nickName === '微信用户' && !next.avatarUrl) {
            console.warn('[授权调试] 返回匿名资料，自动重新授权');
            relaunch();
            return;
          }
          const changed = !this.cached
            || next.nickName !== this.cached.nickName
            || next.avatarUrl !== this.cached.avatarUrl
            || next.gender !== this.cached.gender;
          this.cached = next;
          try { sys.localStorage.setItem(KEY_PROFILE, JSON.stringify(next)); } catch { /* ignore */ }
          if (changed && onUpdated) onUpdated(next);
        },
        fail: (err: any) => {
          console.warn('[授权调试] getUserInfo 失败，自动重新授权', err?.errMsg || err);
          relaunch();
        },
      });
    };

    console.log('[授权调试] 启动缓存头像=', this.cached?.avatarUrl || '(无缓存)');
    if (typeof wxsys.getSetting !== 'function') { fetch(); return; }
    wxsys.getSetting({
      success: (setting: any) => {
        const byObject = setting?.authSetting?.['scope.userInfo'] === true;
        const byList = Array.isArray(setting?.auth_item)
          && setting.auth_item.some((i: any) => i?.scope === 'scope.userInfo' && Number(i?.state) === 1);
        const scopes = Array.isArray(setting?.auth_item)
          ? setting.auth_item.map((i: any) => `${i?.scope}:${i?.state}`).join(',')
          : Object.keys(setting?.authSetting ?? {}).join(',');
        console.log('[授权调试] getSetting 判定已授权=', byObject || byList, '| scopes=', scopes);
        // 判定仅用于诊断：部分真机不返回 userInfo 项，仍需继续调用 getUserInfo
        fetch();
      },
      fail: (err: any) => { console.warn('[授权调试] getSetting 失败', err?.errMsg || err); fetch(); },
    });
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
