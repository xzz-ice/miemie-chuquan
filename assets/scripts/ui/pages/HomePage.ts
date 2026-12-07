import { Graphics } from 'cc';
import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { col, PALETTE } from '../Theme';
import { image, text, uiNode } from '../UIKit';
import { button, card, hornWallet, iconCell } from '../Widgets';
import { todayStr } from '../../game/DailyGenerator';

export class HomePage extends Page {
  constructor(ctx: AppContext) {
    super(ctx);
  }

  protected build(): void {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;
    // 屏幕更高时按比例拉开纵向节奏，避免底部留白
    const k = Math.min(1.28, ctx.height / 1334);

    hornWallet(ctx, this.node, ctx.width / 2 - 110, top - 48);

    image(this.node, ctx.hub.frame('ui_home_banner'), 470, 300, 0, top - 200 * k);

    text(this.node, '咩咩出圈', { size: 68, bold: true, color: PALETTE.brown, y: top - 402 * k });
    text(this.node, '点击小羊，送它们回家', { size: 26, color: PALETTE.brownSoft, y: top - 452 * k });

    const hasProgress = ctx.progress.clearedCount() > 0;
    button(this.node, {
      w: 460,
      h: 96,
      y: top - 548 * k,
      label: hasProgress ? '继续游戏' : '开始游戏',
      size: 34,
      onTap: () => ctx.router.go('levels'),
    });

    const panel = card(this.node, { w: 670, h: 480, y: top - 850 * k });
    const cells: Array<{ icon: string; label: string; target: () => void }> = [
      { icon: 'icon_main', label: '主线', target: () => ctx.router.go('levels') },
      { icon: 'icon_daily', label: '每日', target: () => ctx.router.go('daily') },
      { icon: 'icon_album', label: '图鉴', target: () => ctx.router.go('album') },
      { icon: 'icon_settings', label: '设置', target: () => ctx.router.go('settings') },
      { icon: 'icon_undo', label: '排行', target: () => ctx.router.go('leaderboard') },
    ];
    const xs = [-212, 0, 212];
    cells.forEach((item, i) => {
      iconCell(ctx, panel, {
        x: xs[i % 3],
        y: i < 3 ? 112 : -78,
        icon: item.icon,
        label: item.label,
        onTap: item.target,
      });
    });

    const cleared = ctx.progress.clearedCount();
    const breeds = ctx.progress.data.breeds;
    text(this.node, `已通关 ${cleared} 关 · 收集 ${breeds} 只羊`, {
      size: 22,
      color: PALETTE.brownSoft,
      y: ctx.bottomY + 96,
    });
  }

  onShow(): void {
    this.ctx.audio.playBgm('bgm_home');
    this.maybeSharePopup();
  }

  /** 每日首次登录首页弹「分享送羊角」，分享回调 +1，可关闭 */
  private maybeSharePopup(): void {
    const ctx = this.ctx;
    const today = todayStr();
    if (ctx.progress.data.sharePopupDate === today) return;
    ctx.progress.data.sharePopupDate = today;
    ctx.progress.save();

    const overlay = ctx.overlay;
    // 半透明遮罩
    const mask = uiNode('share-mask', overlay, ctx.width, ctx.height);
    const mg = mask.addComponent(Graphics);
    mg.fillColor = col('#1F1A12', 150);
    mg.fillRect(-ctx.width / 2, -ctx.height / 2, ctx.width, ctx.height);

    const panel = card(mask, { w: 560, h: 460, r: 32 });
    panel.setPosition(0, 0, 0);
    text(panel, '分享送羊角', { size: 40, bold: true, color: PALETTE.brown, y: 148 });
    image(panel, ctx.hub.frame('icon_horn_active'), 96, 65, 0, 56);
    text(panel, '每日分享一次', { size: 28, color: PALETTE.greenDark, y: -6 });
    text(panel, '分享给好友，立即获得 1 个羊角', { size: 22, color: PALETTE.brownSoft, y: -48 });

    const close = () => { if (mask.isValid) mask.destroy(); };

    button(panel, {
      w: 400, h: 88, y: -104, label: '分享得羊角', size: 30, primary: true,
      onTap: () => {
        ctx.audio.click();
        const wxsys = (globalThis as any).wx;
        if (!wxsys || typeof wxsys.shareAppMessage !== 'function') {
          ctx.router.toast('当前环境不支持分享');
          return;
        }
        wxsys.shareAppMessage({
          title: '咩咩出圈 · 点击小羊送它们回家',
          query: 'from=share&gift=horn',
          success: () => {
            ctx.progress.addHorn(1);
            ctx.audio.play('sfx_video_reward', 0.8);
            ctx.router.toast('分享成功，获得 1 个羊角');
            close();
          },
          fail: () => ctx.router.toast('分享未拉起，请在真机点击'),
        });
      },
    });
    button(panel, {
      w: 400, h: 76, y: -186, label: '关闭', size: 26, primary: false,
      onTap: () => { ctx.audio.click(); close(); },
    });
  }
}
