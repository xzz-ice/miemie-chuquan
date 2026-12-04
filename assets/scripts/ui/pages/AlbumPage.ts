import { Color, Graphics, Node, Sprite } from 'cc';
import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { col, PALETTE } from '../Theme';
import { image, onTap, text, uiNode } from '../UIKit';
import { card, topBar } from '../Widgets';

interface AlbumItem {
  name: string;
  frame?: string;
  desc: string;
  need: number;
  tag: string;
}

/** 图鉴：只展示不同品种的小羊与道具，解锁前置灰，点击查看作用说明 */
const ITEMS: AlbumItem[] = [
  { name: '白绒羊', frame: 'sheep_base', need: 0, tag: '小羊', desc: '最基础的绵羊。点击后沿羊头方向直线前进，碰到障碍会停下并消耗一只羊角。' },
  { name: '大力羊', frame: 'sheep_pusher', need: 81, tag: '小羊', desc: '头戴小黄帽的力气羊。撞到木箱时可把木箱推开一格，推箱不消耗羊角。' },
  { name: '石头', frame: 'obstacle_stone', need: 21, tag: '道具', desc: '固定障碍。任何小羊撞上都会停下并计一次碰撞，无法移动。' },
  { name: '木箱', frame: 'obstacle_crate', need: 81, tag: '道具', desc: '可被大力羊推动的箱子。普通羊撞上会碰撞，换成大力羊即可推开，且不消耗羊角。' },
  { name: '转向格', frame: 'tile_turn', need: 61, tag: '道具', desc: '地面上的暖黄箭头。小羊踏入后按标识左转、右转或向后转，继续沿新方向前进。' },
  { name: '围栏', frame: 'obstacle_fence', need: 31, tag: '道具', desc: '边缘挡板，挡住该段边界，撞上算碰撞，需要改从其他方向出栏。' },
];

export class AlbumPage extends Page {
  private preview: Node | null = null;

  protected build(): void {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;
    const cleared = ctx.progress.clearedCount();
    const unlocked = ITEMS.filter((it) => cleared >= it.need).length;

    topBar(ctx, this.node, {
      title: '羊圈图鉴',
      right: `${unlocked} / ${ITEMS.length}`,
      onBack: () => ctx.router.back(),
    });

    const panel = card(this.node, { w: 670, h: 930, y: top - 660 });

    const cardW = 178;
    const cardH = 190;
    const gapX = 26;
    const gapY = 14;
    ITEMS.forEach((item, i) => {
      const row = Math.floor(i / 3);
      const colIndex = i % 3;
      const x = (colIndex - 1) * (cardW + gapX);
      const y = 345 - row * (cardH + gapY);
      const cell = uiNode(`album-${i}`, panel, cardW, cardH);
      cell.setPosition(x, y, 0);
      const g = cell.addComponent(Graphics);
      const isUnlocked = cleared >= item.need;
      g.fillColor = col(isUnlocked ? PALETTE.panelSoft : PALETTE.panelMuted);
      g.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 24);
      g.fill();
      g.strokeColor = col(isUnlocked ? PALETTE.lineSoft : '#E6E2D4');
      g.lineWidth = 2;
      g.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 24);
      g.stroke();

      if (item.frame && isUnlocked) {
        const sp = image(cell, ctx.hub.frame(item.frame), 84, 84, 0, 14);
        const sprite = sp.getComponent(Sprite);
        if (sprite) sprite.color = new Color(255, 255, 255, 255);
      } else if (!isUnlocked && item.frame) {
        const sp = image(cell, ctx.hub.frame(item.frame), 84, 84, 0, 14);
        const sprite = sp.getComponent(Sprite);
        if (sprite) sprite.color = new Color(195, 195, 195, 150);
      } else if (item.name === '转向格') {
        this.drawTurnPreview(cell, isUnlocked);
      } else {
        text(cell, '编队', { size: 34, bold: true, color: isUnlocked ? PALETTE.green : '#C9C2B0', y: 22 });
      }

      text(cell, item.name, { size: 24, color: isUnlocked ? PALETTE.brown : '#B7B0A0', y: -58 });
      text(cell, isUnlocked ? item.tag : `${item.need}关解锁`, {
        size: 18, color: PALETTE.brownLight, y: -80,
      });

      onTap(cell, () => this.showPreview(item, isUnlocked));
    });

    text(this.node, '点击卡片查看作用说明', { size: 22, color: PALETTE.brownSoft, y: ctx.bottomY + 100 });
  }

  private drawTurnPreview(parent: Node, unlocked: boolean): void {
    const g = parent.addComponent(Graphics);
    g.fillColor = col(unlocked ? '#F0DFB6' : '#DDD8C8');
    g.circle(0, 22, 46);
    g.fill();
    g.strokeColor = col(unlocked ? '#7A5B32' : '#B7B0A0');
    g.lineWidth = 7;
    g.moveTo(0, -8);
    g.lineTo(0, 45);
    g.lineTo(-26, 45);
    g.moveTo(0, 45);
    g.lineTo(26, 45);
    g.stroke();
  }

  private showPreview(item: AlbumItem, unlocked: boolean): void {
    this.closePreview();
    const { ctx } = this;
    const overlay = uiNode('album-preview', this.node, ctx.width, ctx.height);
    overlay.setPosition(0, 0, 0);
    const dim = overlay.addComponent(Graphics);
    dim.fillColor = col('#1F1A12', 170);
    dim.rect(-ctx.width / 2, -ctx.height / 2, ctx.width, ctx.height);
    dim.fill();
    const box = card(overlay, { w: 600, h: 620, y: 0 });

    if (item.frame) {
      const sp = image(box, ctx.hub.frame(item.frame), 200, 200, 0, 110);
      const sprite = sp.getComponent(Sprite);
      if (sprite && !unlocked) sprite.color = new Color(195, 195, 195, 150);
    } else if (item.name === '转向格') {
      const g = box.addComponent(Graphics);
      g.fillColor = col(unlocked ? '#F0DFB6' : '#DDD8C8');
      g.circle(0, 120, 100);
      g.fill();
    } else {
      text(box, '羊队', { size: 72, bold: true, color: unlocked ? PALETTE.green : '#C9C2B0', y: 120 });
    }

    text(box, item.name, { size: 42, bold: true, color: PALETTE.brown, y: -30 });
    text(box, unlocked ? item.desc : `${item.need} 关后解锁 · ${item.desc}`, {
      size: 25, color: PALETTE.brownSoft, y: -130, width: 520, lineHeight: 38,
    });
    const closeNode = uiNode('close', box, 200, 72);
    closeNode.setPosition(0, -240, 0);
    const cg = closeNode.addComponent(Graphics);
    cg.fillColor = col(PALETTE.green);
    cg.roundRect(-100, -36, 200, 72, 36);
    cg.fill();
    text(closeNode, '知道了', { size: 28, bold: true, color: PALETTE.white });
    onTap(closeNode, () => this.closePreview());
    this.preview = overlay;
  }

  private closePreview(): void {
    if (this.preview && this.preview.isValid) this.preview.destroy();
    this.preview = null;
  }

  onShow(): void {
    this.ctx.audio.playBgm('bgm_home');
  }
}
