import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { PALETTE } from '../Theme';
import { image, text } from '../UIKit';
import { button, card, hornWallet, iconCell } from '../Widgets';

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
  }
}
