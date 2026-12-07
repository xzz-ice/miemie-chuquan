import { Graphics, Node } from 'cc';
import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { col, PALETTE } from '../Theme';
import { button, card, topBar } from '../Widgets';
import { text, uiNode } from '../UIKit';
import { avatar } from '../Avatar';
import { profileService } from '../../core/ProfileService';
import { loadRemoteLeaderboard, saveRemoteScore, type RemoteRankRow } from '../../cloud/CloudSync';

interface RankRow {
  name: string;
  avatarUrl?: string | null;
  gender?: number;
  score: number;
  stars?: number;
  cleared?: number;
  me?: boolean;
}

function genderMark(g: number | undefined): string {
  return g === 1 ? ' ♂' : g === 2 ? ' ♀' : '';
}

export class LeaderboardPage extends Page {
  private remoteRows: RemoteRankRow[] | null = null;
  private remoteLoaded = false;
  private avatarBtnX = 0;
  private avatarBtnY = 0;

  protected build(): void {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;
    const k = Math.min(1.28, ctx.height / 1334);

    topBar(ctx, this.node, {
      title: '排行榜',
      right: `★ ${ctx.progress.totalStars()}`,
      onBack: () => ctx.router.back(),
    });

    const panel = card(this.node, { w: 670, h: 930, y: top - 520 * k });

    text(panel, '全服排行', { size: 36, bold: true, color: PALETTE.greenDark, align: 'left', x: -260, y: 412 });
    text(panel, '头像 · 昵称 · 闯关', { size: 20, color: PALETTE.brownLight, align: 'right', x: 260, y: 414 });

    const myScore = ctx.progress.totalStars() * 10 + ctx.progress.clearedCount() * 3;
    // 未拿到云端数据前不渲染示例榜单，避免先闪一屏假数据
    if (this.remoteRows === null) {
      text(panel, '加载中…', { size: 26, color: PALETTE.brownLight, y: 120 });
      return;
    }
    const myName = profileService.nickName;
    const source: RankRow[] = this.remoteRows.length > 0
      ? this.remoteRows.map((r) => ({
        name: r.owner_name || '微信用户', avatarUrl: r.avatar_url, gender: r.gender,
        score: r.score, stars: r.stars, cleared: r.cleared,
        me: r.owner_name === myName, // 云端已含自己则标记，避免重复追加
      }))
      : [];
    const me: RankRow = {
      name: myName,
      avatarUrl: profileService.avatarUrl,
      gender: profileService.gender,
      score: myScore,
      stars: ctx.progress.totalStars(),
      cleared: ctx.progress.clearedCount(),
      me: true,
    };
    // 云端已有自己（已上报）就不再追加本地 me，否则会出现两条相同数据
    const hasMeInCloud = source.some((r) => r.me);
    const rows: RankRow[] = (hasMeInCloud ? source : [...source, me]).sort((a, b) => b.score - a.score);
    const myRank = rows.findIndex((r) => r.me) + 1;

    rows.slice(0, 10).forEach((row, i) => this.addRow(ctx, panel, i + 1, row, 330 - i * 66));

    const mine = uiNode('my-rank', panel, 590, 118);
    mine.setPosition(0, -370, 0);
    const mg = mine.addComponent(Graphics);
    mg.fillColor = col(PALETTE.goldSoft);
    mg.roundRect(-295, -59, 590, 118, 24);
    mg.fill();

    // 我的头像：点击可授权微信头像昵称（原生按钮覆盖）
    this.avatarBtnX = -242;
    this.avatarBtnY = (top - 520 * k) - 370;
    avatar(ctx, mine, me.avatarUrl, 76, this.avatarBtnX, 0);
    if (!profileService.profile) {
      text(mine, '点击头像授权', { size: 18, color: PALETTE.greenDark, align: 'center', x: -242, y: -48 });
    }

    text(mine, `我的当前排名：第 ${myRank} 名`, {
      size: 30, bold: true, color: PALETTE.brown, align: 'left', x: -185, y: 22, width: 420,
    });
    text(mine, `积分 ${myScore} · 通关 ${ctx.progress.clearedCount()} 关 · 星星 ${ctx.progress.totalStars()}`, {
      size: 20, color: PALETTE.brownSoft, align: 'left', x: -185, y: -20, width: 420,
    });
    // 昵称文案与上方积分文案的视觉上间距为 5px（两行 lineHeight 均为 25，中心距 30）
    text(mine, me.name, { size: 20, color: PALETTE.greenDark, align: 'left', x: -185, y: -50, width: 420 });

    button(this.node, {
      w: 420, h: 88, y: ctx.bottomY + 120, label: '返回首页', size: 30, primary: false,
      onTap: () => { ctx.audio.click(); ctx.router.go('home'); },
    });
  }

  /** 每次进入页面都挂授权按钮（onHide 会销毁原生按钮，必须重建） */
  private ensureAuthButton(): void {
    if (profileService.profile || this.remoteRows === null) return;
    // 隐私弹窗只在设置页手动触发；未同意前不调用授权按钮，避免自动弹窗
    if (!profileService.privacyAgreed) {
      this.ctx.router.toast('请先在设置页同意隐私保护指引');
      return;
    }
    const wxsys = (globalThis as any).wx;
    if (!wxsys || typeof wxsys.createUserInfoButton !== 'function') return;
    const ctx = this.ctx;
    profileService.request(this.avatarBtnX, this.avatarBtnY, 76, 76, (p) => {
      if (!this.node.isValid) return;
      if (p) {
        ctx.router.toast('授权成功');
        saveRemoteScore(
          ctx.progress.totalStars() * 10 + ctx.progress.clearedCount() * 3,
          ctx.progress.totalStars(), ctx.progress.clearedCount(),
        ).catch(() => { /* 断网时下次再同步 */ });
        this.node.removeAllChildren();
        this.build();
        this.ensureAuthButton();
      } else {
        ctx.router.toast('未授权，使用默认头像');
      }
    });
  }

  onShow(): void {
    this.ctx.audio.playBgm('bgm_home');
    if (this.remoteLoaded) {
      this.ensureAuthButton();
      return;
    }
    this.remoteLoaded = true;
    const finish = (rows: RemoteRankRow[]) => {
      if (!this.node.isValid) return;
      this.remoteRows = rows;
      this.node.removeAllChildren();
      this.build();
      this.ensureAuthButton();
    };
    loadRemoteLeaderboard().then(finish).catch(() => finish([]));
  }

  onHide(): void {
    profileService.destroyButton();
  }

  private addRow(ctx: AppContext, parent: Node, rank: number, row: RankRow, y: number): void {
    const node = uiNode(`rank-${rank}`, parent, 590, 58);
    node.setPosition(0, y, 0);
    const g = node.addComponent(Graphics);
    g.fillColor = col(row.me ? PALETTE.goldSoft : rank % 2 === 0 ? PALETTE.panelSoft : PALETTE.panel);
    g.roundRect(-295, -29, 590, 58, 16);
    g.fill();
    avatar(ctx, node, row.avatarUrl, 42, -258, 0);
    text(node, `${rank}`, { size: 24, bold: true, color: rank <= 3 ? PALETTE.gold : PALETTE.brownSoft, align: 'left', x: -222 });
    text(node, `${row.name}${genderMark(row.gender)}`, { size: 23, color: row.me ? PALETTE.greenDark : PALETTE.brown, align: 'left', x: -186, width: 190 });
    const detail = row.cleared !== undefined ? `${row.stars ?? 0}★ ${row.cleared}关` : '示例';
    text(node, detail, { size: 17, color: PALETTE.brownLight, align: 'left', x: 16, width: 150 });
    text(node, `${row.score}`, { size: 24, bold: true, color: PALETTE.brown, align: 'right', x: 262 });
  }
}
