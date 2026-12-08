import { Graphics, Node } from 'cc';
import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { col, PALETTE } from '../Theme';
import { hairline, image, text, uiNode } from '../UIKit';
import { card, hint, levelChip, pill, topBar } from '../Widgets';
import { TOTAL_LEVELS } from '../../core/Progress';

const CHAPTERS = [
  '初入羊村', '羊肠小道', '石路初探', '障碍进阶', '三羊同行',
  '编队解套', '转向迷宫', '弯道进阶', '大力出栏', '推箱大师', '沉睡觉醒',
];
const PER_CHAPTER = 10;

export class LevelSelectPage extends Page {
  private params?: Record<string, unknown>;
  private chapter = 0;
  private tabOffset = 0;

  constructor(ctx: AppContext, params?: Record<string, unknown>) {
    super(ctx);
    this.params = params;
    const last = ctx.progress.data.lastLevel || 1;
    this.chapter = Math.max(0, Math.min(CHAPTERS.length - 1, Math.floor((last - 1) / PER_CHAPTER)));
  }

  protected build(): void {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;
    topBar(ctx, this.node, {
      title: '主线关卡',
      right: `★ ${ctx.progress.totalStars()}`,
      onBack: () => ctx.router.back(),
    });

    // 章节切换：单行可滑动，间距 10px，默认定位到当前章节
    const tabW = 124;
    const tabH = 56;
    const tabGap = 15;
    const totalW = CHAPTERS.length * tabW + (CHAPTERS.length - 1) * tabGap;
    // strip 以中心为原点，偏移量需让首尾页签都能完整显示
    const limit = Math.max(0, (totalW - ctx.width) / 2 + 20);
    const tabCenter = (i: number): number => totalW / 2 - tabW / 2 - i * (tabW + tabGap);
    const strip = uiNode('chapter-strip', this.node, totalW, tabH);
    strip.setPosition(0, top - 170, 0);
    CHAPTERS.forEach((name, i) => {
      const active = i === this.chapter;
      const x = -totalW / 2 + tabW / 2 + i * (tabW + tabGap);
      pill(strip, name, tabW, tabH, x, 0, active, () => {
        ctx.audio.click();
        if (active) return;
        this.chapter = i;
        this.tabOffset = Math.max(-limit, Math.min(limit, tabCenter(i)));
        this.node.removeAllChildren();
        this.build();
      });
    });
    this.tabOffset = Math.max(-limit, Math.min(limit, tabCenter(this.chapter)));
    strip.setPosition(this.tabOffset, top - 170, 0);
    let dragStart = 0;
    strip.on(Node.EventType.TOUCH_START, (e: any) => { dragStart = this.tabOffset - e.getUILocation().x; });
    strip.on(Node.EventType.TOUCH_MOVE, (e: any) => {
      this.tabOffset = Math.max(-limit, Math.min(limit, dragStart + e.getUILocation().x));
      strip.setPosition(this.tabOffset, top - 170, 0);
    });

    const panel = card(this.node, { w: 670, h: 858, y: top - 655 });

    // 本章进度
    const progressBar = uiNode('progress-pill', panel, 590, 64);
    progressBar.setPosition(0, 368, 0);
    const pg = progressBar.addComponent(Graphics);
    pg.fillColor = col(PALETTE.greenSoft);
    pg.roundRect(-295, -32, 590, 64, 20);
    pg.fill();
    const chapterStart = this.chapter * PER_CHAPTER + 1;
    const chapterEnd = chapterStart + PER_CHAPTER - 1;
    const clearedInChapter = Object.entries(ctx.progress.data.levels)
      .filter(([id, rec]) => {
        const n = Number(id.replace(/\D/g, ''));
        return n >= chapterStart && n <= chapterEnd && rec.cleared;
      }).length;
    text(progressBar, `本章进度 ${clearedInChapter} / ${PER_CHAPTER}`, {
      size: 27,
      color: PALETTE.greenDark,
      align: 'left',
      x: -260,
    });
    const flower = uiNode('flower', progressBar, 34, 34);
    flower.setPosition(258, 0, 0);
    const fg = flower.addComponent(Graphics);
    fg.fillColor = col(PALETTE.gold);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      fg.circle(Math.cos(a) * 8, Math.sin(a) * 8, 6);
    }
    fg.fill();
    fg.fillColor = col(PALETTE.white);
    fg.circle(0, 0, 4);
    fg.fill();

    // 关卡格：全局顺序解锁，章节页只展示本章 10 关
    const unlockedMax = Math.min(ctx.progress.clearedCount() + 1, TOTAL_LEVELS);
    const chipSize = 106;
    const gap = 22;
    for (let i = 0; i < PER_CHAPTER; i++) {
      const index = chapterStart + i;
      const levelId = `L${index}`; // 与关卡数据 id 一致（L1, L2...），否则星级读不到
      const row = i < 5 ? 0 : 1;
      const colIndex = i % 5;
      const x = (colIndex - 2) * (chipSize + gap);
      const y = row === 0 ? 250 : 100;
      const locked = index > unlockedMax;
      levelChip(panel, {
        x,
        y,
        index,
        stars: ctx.progress.starsOf(levelId),
        locked,
        size: chipSize,
        onTap: () => {
          ctx.audio.click();
          ctx.router.go('game', { level: index });
        },
      });
    }

    hairline(panel, -32, 590, 0, PALETTE.lineSoft);

    // 下一章预告
    const preview = uiNode('next-chapter', panel, 590, 250);
    preview.setPosition(0, -232, 0);
    const pr = preview.addComponent(Graphics);
    pr.fillColor = col(PALETTE.greenSoft);
    pr.roundRect(-295, -125, 590, 250, 26);
    pr.fill();

    const nextChapter = CHAPTERS[this.chapter + 1];
    text(preview, nextChapter ? `下一章预告 · ${nextChapter}` : '主线通关 · 高手挑战已开放', {
      size: 32, bold: true, color: PALETTE.brown, y: 74,
    });
    text(preview, nextChapter ? '继续解锁，羊群正在等你' : '101–110 关等你来挑战', {
      size: 22, color: PALETTE.brownSoft, y: 34,
    });
    [-120, 0, 120].forEach((x, i) => {
      const sheep = image(preview, ctx.hub.frame('sheep_base'), 84, 84, x, -16);
      sheep.setRotationFromEuler(0, 0, [18, -92, 6][i]);
    });
    const barW = 470;
    const barBg = uiNode('bar-bg', preview, barW, 18);
    barBg.setPosition(0, -84, 0);
    const bg = barBg.addComponent(Graphics);
    bg.fillColor = col(PALETTE.white);
    bg.roundRect(-barW / 2, -9, barW, 18, 9);
    bg.fill();
    const ratio = Math.min(1, ctx.progress.totalStars() / 9);
    if (ratio > 0) {
      const fillW = Math.max(18, barW * ratio);
      const barFill = uiNode('bar-fill', preview, fillW, 18);
      barFill.setPosition(-barW / 2 + fillW / 2, -84, 0);
      const fgr = barFill.addComponent(Graphics);
      fgr.fillColor = col(PALETTE.green);
      fgr.roundRect(-fillW / 2, -9, fillW, 18, 9);
      fgr.fill();
    }

    hint(this.node, '章节难度逐步提升 · 星级来自剩余碰撞与撤销', ctx.bottomY + 92);
  }

  onShow(): void {
    this.ctx.audio.playBgm('bgm_home');
  }
}
