import { Graphics, Node } from 'cc';
import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { col, PALETTE } from '../Theme';
import { button, card, topBar } from '../Widgets';
import { text, uiNode } from '../UIKit';
import { avatar } from '../Avatar';
import { profileService } from '../../core/ProfileService';
import { loadDailyLeaderboard, type RemoteRankRow } from '../../cloud/CloudSync';
import { todayStr } from '../../game/DailyGenerator';

export class DailyLeaderboardPage extends Page {
  private loaded = false;
  private rows: RemoteRankRow[] | null = null;

  protected build(): void {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;
    const k = Math.min(1.28, ctx.height / 1334);
    const date = todayStr();

    topBar(ctx, this.node, { title: '每日榜单', onBack: () => ctx.router.back() });

    text(this.node, date, { size: 56, bold: true, color: PALETTE.brown, y: top - 280 * k });
    text(this.node, '全服同题 · 当日成绩', { size: 24, color: PALETTE.brownSoft, y: top - 344 * k });

    const panel = card(this.node, { w: 670, h: 700, y: top - 760 * k });

    if (this.rows === null) {
      text(panel, '加载中…', { size: 28, color: PALETTE.brownLight, y: 0 });
    } else if (!this.rows.length) {
      text(panel, '今日暂无成绩', { size: 28, color: PALETTE.brownLight, y: 0 });
      text(panel, '完成今日挑战即可上榜', { size: 22, color: PALETTE.brownLight, y: -46 });
    } else {
      this.rows.slice(0, 10).forEach((r, i) => this.addRow(ctx, panel, i + 1, r, 280 - i * 56));
    }

    button(this.node, {
      w: 420, h: 88, y: ctx.bottomY + 120, label: '返回每日挑战', size: 30, primary: false,
      onTap: () => { ctx.audio.click(); ctx.router.back(); },
    });
  }

  onShow(): void {
    this.ctx.audio.playBgm('bgm_home');
    if (this.loaded) return;
    this.loaded = true;
    loadDailyLeaderboard(todayStr()).then((rows) => {
      if (!this.node.isValid) return;
      this.rows = rows;
      this.node.removeAllChildren();
      this.build();
    }).catch(() => { /* 断网时显示空榜 */ });
  }

  private addRow(ctx: AppContext, parent: Node, rank: number, row: RemoteRankRow, y: number): void {
    const node = uiNode(`daily-rank-${rank}`, parent, 590, 52);
    node.setPosition(0, y, 0);
    const g = node.addComponent(Graphics);
    g.fillColor = col(rank % 2 === 0 ? PALETTE.panelSoft : PALETTE.panel);
    g.roundRect(-295, -26, 590, 52, 14);
    g.fill();
    avatar(ctx, node, row.avatar_url, 38, -256, 0);
    text(node, `${rank}`, { size: 23, bold: true, color: rank <= 3 ? PALETTE.gold : PALETTE.brownSoft, align: 'left', x: -220 });
    const mark = row.gender === 1 ? ' ♂' : row.gender === 2 ? ' ♀' : '';
    text(node, `${row.owner_name || '微信用户'}${mark}`, { size: 22, color: PALETTE.brown, align: 'left', x: -184, width: 190 });
    text(node, `${row.stars ?? 0}★`, { size: 18, color: PALETTE.gold, align: 'left', x: 30, width: 70 });
    text(node, `${row.score}`, { size: 23, bold: true, color: PALETTE.brown, align: 'right', x: 262 });
  }
}
