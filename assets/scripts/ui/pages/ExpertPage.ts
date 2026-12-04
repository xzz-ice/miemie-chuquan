import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { PALETTE } from '../Theme';
import { image, text } from '../UIKit';
import { button, card, hint, levelChip, topBar } from '../Widgets';
import { TOTAL_LEVELS } from '../../core/Progress';

const OPEN_FROM = 31;
const OPEN_TO = 40;

export class ExpertPage extends Page {
  constructor(ctx: AppContext) {
    super(ctx);
  }

  protected build(): void {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;
    // 屏幕更高时按比例拉开纵向节奏，避免底部留白
    const k = Math.min(1.28, ctx.height / 1334);

    topBar(ctx, this.node, { title: '高手挑战', onBack: () => ctx.router.back() });

    image(this.node, ctx.hub.frame('icon_expert'), 200, 200, 0, top - 280 * k);

    text(this.node, '30+ 高难度', { size: 56, bold: true, color: PALETTE.brown, y: top - 428 * k });
    text(this.node, '亡羊补牢 · 顺手牵羊 · 三羊开泰', { size: 24, color: PALETTE.brownSoft, y: top - 474 * k });

    button(this.node, {
      w: 460,
      h: 96,
      y: top - 560 * k,
      label: '开始挑战',
      size: 32,
      onTap: () => {
        ctx.audio.click();
        ctx.router.go('game', { mode: 'expert', level: 1 });
      },
    });

    const panel = card(this.node, { w: 670, h: 470, y: top - 862 * k });

    // 通关主线第 10 关后开放高手挑战；按通关进度逐关解锁
    const mainCleared = ctx.progress.clearedCount() >= TOTAL_LEVELS;
    // 逐关解锁：主线通关后解锁第 31 关，通关第 N 关解锁第 N+1 关
    let unlockedMax = 0;
    if (mainCleared) {
      unlockedMax = OPEN_FROM; // 至少解锁第一关
      for (let n = OPEN_FROM; n <= OPEN_TO; n++) {
        const id = `L${String(n).padStart(3, '0')}`;
        if (ctx.progress.isCleared(id)) {
          unlockedMax = Math.max(unlockedMax, n + 1);
        }
      }
      unlockedMax = Math.min(unlockedMax, OPEN_TO);
    }

    const chipSize = 100;
    const gap = 18;
    for (let i = 0; i < 10; i++) {
      const number = OPEN_FROM + i;
      const row = i < 5 ? 0 : 1;
      const colIndex = i % 5;
      const x = (colIndex - 2) * (chipSize + gap);
      const y = row === 0 ? 108 : -24;
      const locked = !mainCleared || number > unlockedMax;
      levelChip(panel, {
        x,
        y,
        index: number,
        stars: ctx.progress.starsOf(`L${String(number).padStart(3, '0')}`),
        locked,
        size: chipSize,
        onTap: () => {
          ctx.audio.click();
          if (!mainCleared) {
            ctx.router.toast('通关主线 10 关后开放');
            return;
          }
          ctx.router.go('game', { mode: 'expert', level: number - OPEN_FROM + 1 });
        },
      });
    }

    hint(this.node, mainCleared ? '成语关卡：亡羊补牢 · 顺手牵羊 · 三羊开泰' : '通关主线全部 10 关后开放', ctx.bottomY + 96);
  }

  onShow(): void {
    this.ctx.audio.playBgm('bgm_home');
  }
}
