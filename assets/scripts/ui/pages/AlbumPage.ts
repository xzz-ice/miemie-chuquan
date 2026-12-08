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
  { name: '白绒羊', frame: 'sheep_base', need: 1, tag: '小羊', desc: '最基础的绵羊。点击后沿羊头方向直线前进，碰到障碍会停下并消耗一只羊角。' },
  { name: '大力羊', frame: 'sheep_pusher', need: 5, tag: '小羊', desc: '头戴小黄帽的力气羊。撞碎挡路的木箱后就会变成普通小羊；每只最多撞碎 1 个木箱，破箱不消耗羊角。' },
  { name: '编队羊', frame: 'sheep_formation', need: 30, tag: '小羊', desc: '三只小羊并排成一队，占 2 格整体同步移动。前方任意一格被挡就整队停下，必须让出通道才能一起出栏。' },
  { name: '急停羊', frame: 'sheep_stopper', need: 40, tag: '小羊', desc: '头戴蓝色停车牌。每次点击只向前跑 2 格就停下，要连点几次才能出栏；前进本身不消耗羊角。' },
  { name: '倒退羊', frame: 'sheep_reverser', need: 45, tag: '小羊', desc: '身上有粉色反向箭头。它实际会朝羊头的反方向跑，点之前先看清箭头指向，别被羊头骗了。' },
  { name: '弹跳羊', frame: 'sheep_jumper', need: 50, tag: '小羊', desc: '穿着弹簧鞋。前进时若被一只羊挡路，能直接跳过它继续跑（每次只能跳 1 只）；落点被堵就跳不过。' },
  { name: '清扫羊', frame: 'sheep_cleaner', need: 55, tag: '小羊', desc: '戴着清洁口罩。撞碎挡路的木箱后会继续往前冲（大力羊撞碎后是停下），每只最多清扫 1 个木箱。' },
  { name: '铁甲羊', frame: 'sheep_armor', need: 60, tag: '小羊', desc: '披着骑士盔甲。撞上障碍时不会消耗羊角，可以放心让它去试探路线，是后期保命的关键。' },
  { name: '回声羊', frame: 'sheep_echo', need: 70, tag: '小羊', desc: '挂着金色铃铛。成功出栏时会回复 1 点羊角（最多 3 点），留到最后出栏能多攒一次容错。' },
  { name: '冬眠羊', frame: 'sheep_sleeper', need: 80, tag: '小羊', desc: '戴着蓝睡帽、闭着眼睛。沉睡时点它不会动，要等其他小羊从它身边经过才能唤醒；醒来后就跟普通羊一样直线出栏。' },
  { name: '稻草羊', frame: 'sheep_straw', need: 90, tag: '小羊', desc: '裹着一身稻草。它自己永远不会走，只能靠别的羊从后面撞着它，一格一格推到边界外才算解。' },
  { name: '胆小羊', frame: 'sheep_timid', need: 100, tag: '小羊', desc: '胆子很小，眼睛瞪得圆圆的。别的小羊走到它旁边时，它会吓得朝反方向躲开 1 格；没地方躲就原地发抖。' },
  { name: '木箱', frame: 'obstacle_crate', need: 5, tag: '道具', desc: '挡路的木箱。普通羊撞上会停下并消耗羊角；大力羊撞碎后木箱消失，大力羊同时变成普通小羊。' },
  { name: '转向格', frame: 'tile_turn', need: 100, tag: '道具', desc: '地面上的暖黄箭头。小羊踏入后按标识左转、右转或向后转，继续沿新方向前进。第 100 关后才会出现。' },
];

export class AlbumPage extends Page {
  private preview: Node | null = null;

  protected build(): void {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;
    const cleared = ctx.progress.clearedCount();
    const unlocked = ITEMS.filter((it) => cleared + 1 >= it.need).length;

    topBar(ctx, this.node, {
      title: '羊圈图鉴',
      right: `${unlocked} / ${ITEMS.length}`,
      onBack: () => ctx.router.back(),
    });

    const panel = card(this.node, { w: 670, h: 930, y: top - 660 });

    const cardW = 178;
    const cardH = 152;
    const gapX = 26;
    const gapY = 12;
    ITEMS.forEach((item, i) => {
      const row = Math.floor(i / 3);
      const colIndex = i % 3;
      const x = (colIndex - 1) * (cardW + gapX);
      const y = 352 - row * (cardH + gapY);
      const cell = uiNode(`album-${i}`, panel, cardW, cardH);
      cell.setPosition(x, y, 0);
      const g = cell.addComponent(Graphics);
      const isUnlocked = cleared + 1 >= item.need;
      g.fillColor = col(isUnlocked ? PALETTE.panelSoft : PALETTE.panelMuted);
      g.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 24);
      g.fill();
      g.strokeColor = col(isUnlocked ? PALETTE.lineSoft : '#E6E2D4');
      g.lineWidth = 2;
      g.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 24);
      g.stroke();

      if (item.frame && isUnlocked) {
        const sp = image(cell, ctx.hub.frame(item.frame), 66, 66, 0, 14);
        const sprite = sp.getComponent(Sprite);
        if (sprite) sprite.color = new Color(255, 255, 255, 255);
      } else if (!isUnlocked && item.frame) {
        const sp = image(cell, ctx.hub.frame(item.frame), 66, 66, 0, 14);
        const sprite = sp.getComponent(Sprite);
        if (sprite) sprite.color = new Color(195, 195, 195, 150);
      } else if (item.name === '转向格') {
        this.drawTurnPreview(cell, isUnlocked);
      } else {
        text(cell, '编队', { size: 30, bold: true, color: isUnlocked ? PALETTE.green : '#C9C2B0', y: 18 });
      }

      text(cell, item.name, { size: 23, color: isUnlocked ? PALETTE.brown : '#B7B0A0', y: -46 });
      text(cell, isUnlocked ? item.tag : `${item.need}关解锁`, {
        size: 17, color: PALETTE.brownLight, y: -65,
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
    text(box, unlocked ? item.desc : `第 ${item.need} 关解锁 · ${item.desc}`, {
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
