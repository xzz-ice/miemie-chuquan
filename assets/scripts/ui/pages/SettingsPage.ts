import { Graphics } from 'cc';
import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { col, PALETTE } from '../Theme';
import { onTap, text, uiNode } from '../UIKit';
import { card, hint, topBar } from '../Widgets';
import { toggle, ToggleHandle } from '../UIKit';

export class SettingsPage extends Page {
  private toggles: ToggleHandle[] = [];

  constructor(ctx: AppContext) {
    super(ctx);
  }

  protected build(): void {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;
    // 屏幕更高时按比例拉开纵向节奏，避免底部留白
    const k = Math.min(1.28, ctx.height / 1334);
    const settings = ctx.progress.settings;

    topBar(ctx, this.node, { title: '设置', onBack: () => ctx.router.back() });

    const panel = card(this.node, { w: 670, h: 680, y: top - 530 * k });

    const header = uiNode('section', panel, 590, 64);
    header.setPosition(0, 220, 0);
    const hg = header.addComponent(Graphics);
    hg.fillColor = col(PALETTE.greenSoft);
    hg.roundRect(-295, -32, 590, 64, 18);
    hg.fill();
    text(header, '声音与触感', { size: 26, color: PALETTE.greenDark, align: 'left', x: -260 });

    const rows = [
      { label: '背景音乐', key: 'bgm' as const },
      { label: '音效', key: 'sfx' as const },
      { label: '震动', key: 'vibration' as const },
    ];

    rows.forEach((row, i) => {
      const y = 118 - i * 148;
      const box = uiNode(`row-${row.key}`, panel, 590, 128);
      box.setPosition(0, y, 0);
      const g = box.addComponent(Graphics);
      g.fillColor = col(PALETTE.panel);
      g.roundRect(-295, -64, 590, 128, 24);
      g.fill();
      g.strokeColor = col(PALETTE.lineSoft);
      g.lineWidth = 2;
      g.roundRect(-295, -64, 590, 128, 24);
      g.stroke();

      text(box, row.label, { size: 32, color: PALETTE.brown, align: 'left', x: -252 });

      const handle = toggle(box, {
        x: 218,
        value: settings[row.key],
        onChange: (v) => {
          settings[row.key] = v;
          ctx.progress.save();
          ctx.audio.click();
          if (row.key === 'bgm') ctx.audio.refreshBgm();
          if (row.key === 'vibration' && v) ctx.audio.vibrate();
        },
      });
      this.toggles.push(handle);
    });

    // 隐私保护指引：仅在此处点击才弹出，不自动弹出
    const privacy = uiNode('privacy-row', panel, 590, 128);
    privacy.setPosition(0, -326, 0);
    const pg = privacy.addComponent(Graphics);
    pg.fillColor = col(PALETTE.panel);
    pg.roundRect(-295, -64, 590, 128, 24);
    pg.fill();
    pg.strokeColor = col(PALETTE.lineSoft);
    pg.lineWidth = 2;
    pg.roundRect(-295, -64, 590, 128, 24);
    pg.stroke();
    text(privacy, '隐私保护指引', { size: 32, color: PALETTE.brown, align: 'left', x: -252 });
    text(privacy, '点击查看详情 ›', { size: 22, color: PALETTE.brownLight, align: 'right', x: 252 });
    onTap(privacy, () => {
      ctx.audio.click();
      ctx.openPrivacyAuthorization?.();
    });

    hint(this.node, '设置自动保存到本机', top - 900 * k);
    text(this.node, '版本 0.1.0 · 微信小游戏', {
      size: 20,
      color: PALETTE.brownLight,
      y: ctx.bottomY + 96,
    });
  }

  onShow(): void {
    this.ctx.audio.playBgm('bgm_home');
  }
}
