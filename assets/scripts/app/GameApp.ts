import { _decorator, Component, Graphics, Node, ResolutionPolicy, UITransform, view } from 'cc';
import { AppContext } from './AppContext';
import { Router } from './Router';
import { AssetHub } from '../core/AssetHub';
import { AudioBus } from '../core/AudioBus';
import { Progress } from '../core/Progress';
import { AdManager } from '../core/AdManager';
import { loadRemoteProgress, flushPendingReports, saveRemoteScore } from '../cloud/CloudSync';
import { profileService } from '../core/ProfileService';
import { buildBackdrop } from '../ui/Backdrop';
import { col, PALETTE } from '../ui/Theme';
import { text, uiNode } from '../ui/UIKit';
import { button, card } from '../ui/Widgets';

const { ccclass } = _decorator;

/** 激励视频广告位 ID：流量主开通后填写，留空走 mock */
const REWARDED_AD_UNIT_ID = '';

@ccclass('GameApp')
export class GameApp extends Component {
  private ctx: AppContext | null = null;
  private booting = false;
  /** 隐私授权挂起的 resolver，需由用户点击弹窗按钮后 resolve */
  private privacyResolver: ((arg: { event: string }) => void) | null = null;
  private privacyMask: Node | null = null;
  /** 仅设置页主动点击时才弹窗；其他隐私接口调用直接拒绝并提示去设置页 */
  private privacyFromSettings = false;

  async start(): Promise<void> {
    if (this.booting) return;
    this.booting = true;

    view.setDesignResolutionSize(750, 1334, ResolutionPolicy.FIXED_WIDTH);

    const size = view.getVisibleSize();
    const width = size.width || 750;
    const height = size.height || 1334;

    const hub = new AssetHub();
    const splash = this.buildSplash(width, height);

    await hub.preload();

    if (splash.isValid) splash.destroy();

    const progress = new Progress();
    // 云端进度优先；未登录或断网时保留本地存档
    const remote = await loadRemoteProgress();
    if (remote) progress.applyRemote(remote);
    // 补发断网期间未上报的闯关/每日结果
    flushPendingReports().catch(() => { /* 断网时保留队列 */ });

    const canvas = this.node;
    canvas.getComponent(UITransform)?.setContentSize(width, height);

    const audio = new AudioBus(hub, progress, canvas);
    const ad = new AdManager(REWARDED_AD_UNIT_ID);

    // 背景常驻，切页不重建
    const backdrop = buildBackdrop(canvas, width, height);
    backdrop.setSiblingIndex(0);

    const host = uiNode('pages', canvas, width, height);
    const overlay = uiNode('overlay', canvas, width, height);

    const ctx: AppContext = {
      width,
      height,
      topY: height / 2,
      bottomY: -height / 2,
      topSafeArea: this.getTopSafeArea(width, height),
      hub,
      audio,
      progress,
      ad,
      router: null as unknown as AppContext['router'],
      host,
      overlay,
    };

    const router = new Router(ctx);
    ctx.router = router;
    ctx.openPrivacyAuthorization = () => this.openPrivacyAuthorization();
    this.ctx = ctx;

    // 必须在任何隐私接口（授权按钮/getUserInfo）之前注册，否则真机会报 errno=1026
    this.registerPrivacyAuthorization();

    // 已授权用户按官方推荐用 wx.getUserInfo 刷新昵称/头像；拿不到资料时自动重拉授权按钮
    // 重试按钮覆盖首页「开始游戏」位置，避免原生按钮随机遮挡页面
    const homeTop = height / 2 - this.getTopSafeArea(width, height);
    const homeK = Math.min(1.28, height / 1334);
    profileService.refreshIfAuthorized(() => {
      saveRemoteScore(
        progress.totalStars() * 10 + progress.clearedCount() * 3,
        progress.totalStars(), progress.clearedCount(),
      ).catch(() => { /* 断网时下次再同步 */ });
    }, { x: 0, y: homeTop - 548 * homeK, w: 460, h: 96 });

    const startPage = this.startPage();
    router.go(startPage);

  }

  /** 注册隐私授权事件：必须在隐私接口调用前完成，否则真机报 errno=1026 */
  private registerPrivacyAuthorization(): void {
    const wxsys = (globalThis as any).wx;
    if (!wxsys || typeof wxsys.onNeedPrivacyAuthorization !== 'function') return;
    wxsys.onNeedPrivacyAuthorization((resolve: (arg: { event: string }) => void, info: any) => {
      console.log('[隐私调试] 需要授权，触发接口=', info?.referrer, '来自设置页=', this.privacyFromSettings);
      if (!this.privacyFromSettings) {
        // 不自动弹窗：直接拒绝并提示用户到设置页开启
        try { resolve({ event: 'disagree' }); } catch { /* ignore */ }
        this.ctx?.router.toast('请先在设置页同意隐私保护指引');
        return;
      }
      this.privacyResolver = resolve;
      try { resolve({ event: 'exposureAuthorization' }); } catch (err) { console.warn('[隐私调试] 曝光上报失败', err); }
      this.showPrivacyPopup();
    });
  }

  /** 设置页点击「隐私保护指引」时主动拉起，不自动弹出 */
  openPrivacyAuthorization(): void {
    const wxsys = (globalThis as any).wx;
    if (!wxsys || typeof wxsys.requirePrivacyAuthorize !== 'function') {
      this.ctx?.router.toast('当前微信版本不支持隐私设置');
      return;
    }
    this.privacyFromSettings = true;
    wxsys.requirePrivacyAuthorize({
      success: () => {
        this.privacyFromSettings = false;
        profileService.markPrivacyAgreed(true);
        this.ctx?.router.toast('已同意隐私保护指引');
        profileService.refreshIfAuthorized();
      },
      fail: () => {
        this.privacyFromSettings = false;
      },
    });
  }

  /** 自定义隐私弹窗：同意后 resolve 放行原授权操作，拒绝则放弃 */
  private showPrivacyPopup(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.closePrivacyPopup();

    const mask = uiNode('privacy-mask', ctx.overlay, ctx.width, ctx.height);
    const g = mask.addComponent(Graphics);
    g.fillColor = col('#1F1A12', 150);
    g.fillRect(-ctx.width / 2, -ctx.height / 2, ctx.width, ctx.height);
    this.privacyMask = mask;

    const panel = card(mask, { w: 600, h: 430, r: 32 });
    panel.setPosition(0, 0, 0);
    text(panel, '隐私保护指引', { size: 38, bold: true, color: PALETTE.brown, y: 158 });
    text(panel, '为了展示你的头像和昵称、同步排行榜成绩，需要你同意《隐私保护指引》。', {
      size: 24, color: PALETTE.brownSoft, y: 62, width: 520, align: 'center', lineHeight: 36,
    });
    button(panel, {
      w: 460, h: 64, y: 6, label: '查看《隐私保护指引》', size: 22, primary: false,
      onTap: () => {
        const wxsys = (globalThis as any).wx;
        if (wxsys && typeof wxsys.openPrivacyContract === 'function') {
          wxsys.openPrivacyContract({ fail: () => { /* 用户取消查看 */ } });
        }
      },
    });
    button(panel, {
      w: 240, h: 80, x: -126, y: -108, label: '暂不同意', size: 26, primary: false,
      onTap: () => this.resolvePrivacy(false),
    });
    button(panel, {
      w: 240, h: 80, x: 126, y: -108, label: '同意并继续', size: 26, primary: true,
      onTap: () => this.resolvePrivacy(true),
    });
  }

  private resolvePrivacy(agree: boolean): void {
    const resolver = this.privacyResolver;
    this.privacyResolver = null;
    this.privacyFromSettings = false;
    this.closePrivacyPopup();
    profileService.markPrivacyAgreed(agree);
    if (!resolver) return;
    try {
      resolver({ event: agree ? 'agree' : 'disagree' });
      console.log('[隐私调试] 已上报用户选择=', agree ? 'agree' : 'disagree');
    } catch (err) {
      console.warn('[隐私调试] resolve 失败', err);
    }
    if (agree) {
      profileService.refreshIfAuthorized();
    } else {
      this.ctx?.router.toast('未同意隐私指引，暂不使用头像昵称');
    }
  }

  private closePrivacyPopup(): void {
    if (this.privacyMask && this.privacyMask.isValid) this.privacyMask.destroy();
    this.privacyMask = null;
  }

  /** 调试/截图用：?page=levels|daily|album|settings|expert */
  private startPage(): 'home' | 'levels' | 'daily' | 'album' | 'settings' | 'expert' {
    try {
      const search = typeof location !== 'undefined' ? location.search : '';
      const page = new URLSearchParams(search).get('page');
      if (page === 'levels' || page === 'daily' || page === 'album' || page === 'settings' || page === 'expert') {
        return page;
      }
    } catch {
      /* 非浏览器环境忽略 */
    }
    return 'home';
  }

  /**
   * 计算顶部安全区高度（状态栏 + 右上角胶囊按钮）。
   * 微信小游戏用 wx.getMenuButtonBoundingClientRect() 获取胶囊位置反推；
   * 拿不到时按设计分辨率比例给默认值（约 88 逻辑像素）。
   */
  private getTopSafeArea(width: number, height: number): number {
    try {
      const wxsys = (globalThis as any).wx;
      if (wxsys && typeof wxsys.getMenuButtonBoundingClientRect === 'function') {
        const btn = wxsys.getMenuButtonBoundingClientRect();
        if (btn && btn.top > 0) {
          // 胶囊按钮 top 即状态栏底部，安全区 = 胶囊顶部 + 胶囊高度 + 一点余量
          const sysInfo = wxsys.getSystemInfoSync?.();
          const screenH = sysInfo?.screenHeight ?? height;
          const scale = height / screenH; // 设计分辨率 / 实际屏幕高
          const safePx = (btn.top + btn.height + 8) * scale;
          return Math.max(60, safePx);
        }
      }
    } catch {
      /* 忽略，走默认值 */
    }
    // 默认：按设计高度比例预留约 88 逻辑像素（iPhone 刘海屏标准安全区）
    return Math.round(88 * (height / 1334));
  }

  private buildSplash(width: number, height: number): Node {
    const node = uiNode('splash', this.node, width, height);
    const bg = uiNode('bg', node, width, height);
    const g = bg.addComponent(Graphics);
    g.fillColor = col(PALETTE.cream);
    g.rect(-width / 2, -height / 2, width, height);
    g.fill();
    text(node, '咩咩出圈', { size: 56, bold: true, color: PALETTE.brown, y: 20 });
    text(node, '正在把羊赶进圈…', { size: 24, color: PALETTE.brownSoft, y: -40 });
    return node;
  }
}
