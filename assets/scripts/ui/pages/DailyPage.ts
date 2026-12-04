import { Graphics } from 'cc';
import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { col, PALETTE } from '../Theme';
import { image, text, uiNode } from '../UIKit';
import { button, card, hint, statLine, topBar } from '../Widgets';

export class DailyPage extends Page {
  constructor(ctx: AppContext) {
    super(ctx);
  }

  protected build(): void {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;
    // 屏幕更高时按比例拉开纵向节奏，避免底部留白
    const k = Math.min(1.28, ctx.height / 1334);

    topBar(ctx, this.node, { title: '每日挑战', onBack: () => ctx.router.back() });

    image(this.node, ctx.hub.frame('icon_daily'), 210, 210, 0, top - 300 * k);

    const now = new Date();
    text(this.node, `${now.getMonth() + 1} 月 ${now.getDate()} 日`, {
      size: 64, bold: true, color: PALETTE.brown, y: top - 452 * k,
    });
    text(this.node, '全服同题 · 难度 15–20 级', { size: 24, color: PALETTE.brownSoft, y: top - 502 * k });

    button(this.node, {
      w: 460,
      h: 96,
      y: top - 590 * k,
      label: '开始今日挑战',
      size: 32,
      onTap: () => {
        ctx.audio.click();
        ctx.router.go('game', { mode: 'daily' });
      },
    });

    const panel = card(this.node, { w: 670, h: 400, y: top - 828 * k });

    const doneToday = ctx.progress.data.dailyCleared;
    statLine(panel, '今日状态', doneToday ? '已完成' : '未挑战', 122, 590);
    const line1 = uiNode('line', panel, 590, 2);
    line1.setPosition(0, 58, 0);
    const g1 = line1.addComponent(Graphics);
    g1.fillColor = col(PALETTE.lineSoft);
    g1.rect(-295, -1, 590, 2);
    g1.fill();

    statLine(panel, '连续挑战', `${ctx.progress.data.dailyStreak} 天`, 18, 590);

    const streak = uiNode('streak', panel, 590, 150);
    streak.setPosition(0, -100, 0);
    const sg = streak.addComponent(Graphics);
    sg.fillColor = col(PALETTE.greenSoft);
    sg.roundRect(-295, -75, 590, 150, 24);
    sg.fill();

    text(streak, `连续挑战 ${ctx.progress.data.dailyStreak} 天`, { size: 32, bold: true, color: PALETTE.brown, y: 28 });
    text(streak, '可获得限定羊角装饰', { size: 22, color: PALETTE.brownSoft, y: -18 });

    // 7 天进度点
    const days = 7;
    const dotGap = 52;
    const startX = (-(days - 1) * dotGap) / 2;
    for (let i = 0; i < days; i++) {
      const dot = uiNode(`dot-${i}`, streak, 26, 26);
      dot.setPosition(startX + i * dotGap, -54, 0);
      const dg = dot.addComponent(Graphics);
      const reached = i < Math.min(ctx.progress.data.dailyStreak, days);
      dg.fillColor = col(reached ? PALETTE.gold : PALETTE.white, reached ? 255 : 220);
      dg.circle(0, 0, 9);
      dg.fill();
    }

    button(this.node, {
      w: 420, h: 88, y: ctx.bottomY + 176, label: '查看今日榜单', size: 30, primary: false,
      onTap: () => { ctx.audio.click(); ctx.router.go('dailyLeaderboard'); },
    });
    hint(this.node, '按日期 seed 生成 · 人人一局', ctx.bottomY + 96);
  }

  onShow(): void {
    this.ctx.audio.playBgm('bgm_home');
  }
}
