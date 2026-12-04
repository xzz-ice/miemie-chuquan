import { Graphics, Node } from 'cc';
import { TEST_MODE } from '../core/Progress';
import { AppContext } from '../app/AppContext';
import { col, PALETTE } from './Theme';
import { drawStar, hairline, image, onTap, paintRound, roundRect, starRow, text, uiNode } from './UIKit';

export interface TopBarOptions {
  title: string;
  right?: string;
  showBack?: boolean;
  onBack?: () => void;
}

/** 通用顶部栏：返回 / 标题 / 右侧信息 + 发际线 */
export function topBar(ctx: AppContext, parent: Node, opt: TopBarOptions): Node {
  const root = uiNode('topBar', parent, ctx.width, 120);
  root.setPosition(0, ctx.topY - ctx.topSafeArea - 60, 0);

  if (opt.showBack !== false) {
    const back = uiNode('back', root, 140, 64);
    back.setPosition(-ctx.width / 2 + 84, 8, 0);
    text(back, '‹  返回', { size: 27, color: PALETTE.brownSoft, align: 'center' });
    onTap(back, () => {
      ctx.audio.click();
      if (opt.onBack) opt.onBack();
      else ctx.router.back();
    });
  }

  text(root, opt.title, { size: 38, bold: true, color: PALETTE.brown, y: 4 });

  if (opt.right) {
    text(root, opt.right, { size: 26, color: PALETTE.brownSoft, align: 'right', x: ctx.width / 2 - 40, y: 6 });
  }

  hairline(root, -52, ctx.width - 80);
  return root;
}

export interface CardOptions {
  w: number;
  h: number;
  x?: number;
  y?: number;
  r?: number;
  fill?: string;
  shadow?: boolean;
  stroke?: string;
}

export function card(parent: Node, opt: CardOptions): Node {
  return roundRect(parent, {
    w: opt.w,
    h: opt.h,
    r: opt.r ?? 30,
    fill: opt.fill ?? PALETTE.panel,
    stroke: opt.stroke ?? PALETTE.line,
    strokeWidth: 2,
    shadow: opt.shadow ?? true,
  }, opt.x ?? 0, opt.y ?? 0, 'card');
}

/** 章节 / 状态小胶囊 */
export function pill(parent: Node, label: string, w: number, h: number, x: number, y: number, active = false, onTapCb?: () => void): Node {
  const node = uiNode('pill', parent, w, h);
  node.setPosition(x, y, 0);
  const g = node.addComponent(Graphics);
  paintRound(g, {
    w, h, r: h / 2,
    fill: active ? PALETTE.green : PALETTE.panel,
    stroke: active ? undefined : PALETTE.line,
    strokeWidth: 2,
  });
  text(node, label, { size: 25, color: active ? PALETTE.white : PALETTE.brownSoft, bold: active });
  if (onTapCb) onTap(node, onTapCb);
  return node;
}

export interface IconCellOptions {
  x: number;
  y: number;
  icon: string;
  label: string;
  onTap: () => void;
}

/** 首页六宫格入口 */
export function iconCell(ctx: AppContext, parent: Node, opt: IconCellOptions): Node {
  const cell = uiNode(`cell-${opt.label}`, parent, 180, 190);
  cell.setPosition(opt.x, opt.y, 0);

  const iconNode = image(cell, ctx.hub.frame(opt.icon), 128, 128, 0, 34);
  const label = text(cell, opt.label, { size: 26, color: PALETTE.brown, y: -70 });

  onTap(cell, () => {
    ctx.audio.click();
    opt.onTap();
  });

  cell.on(Node.EventType.TOUCH_START, () => {
    iconNode.setScale(0.94, 0.94, 1);
    label.color = col(PALETTE.greenDark);
  });
  cell.on(Node.EventType.TOUCH_END, () => {
    iconNode.setScale(1, 1, 1);
    label.color = col(PALETTE.brown);
  });
  cell.on(Node.EventType.TOUCH_CANCEL, () => {
    iconNode.setScale(1, 1, 1);
    label.color = col(PALETTE.brown);
  });

  return cell;
}

export interface LevelChipOptions {
  x: number;
  y: number;
  index: number;
  stars: number;
  locked: boolean;
  size?: number;
  onTap: () => void;
}

export function levelChip(parent: Node, opt: LevelChipOptions): Node {
  const size = opt.size ?? 112;
  const node = uiNode(`level-${opt.index}`, parent, size, size);
  node.setPosition(opt.x, opt.y, 0);

  const g = node.addComponent(Graphics);
  const radius = size * 0.22;
  if (opt.locked) {
    g.fillColor = col(PALETTE.panelMuted);
    g.roundRect(-size / 2, -size / 2, size, size, radius);
    g.fill();
  } else {
    g.fillColor = col(PALETTE.shadow, 26);
    g.roundRect(-size / 2, -size / 2 - 5, size, size, radius);
    g.fill();
    g.fillColor = col(PALETTE.panel);
    g.roundRect(-size / 2, -size / 2, size, size, radius);
    g.fill();
    g.strokeColor = col(PALETTE.line);
    g.lineWidth = 2;
    g.roundRect(-size / 2, -size / 2, size, size, radius);
    g.stroke();
  }

  text(node, String(opt.index), {
    size: opt.locked ? 34 : 40,
    bold: true,
    color: opt.locked ? '#B9B2A0' : PALETTE.brown,
    y: opt.locked ? 6 : 14,
  });

  if (!opt.locked) {
    starRow(node, opt.stars, 3, 0, -size * 0.28, size * 0.16, size * 0.14);
    onTap(node, opt.onTap);
  } else if (TEST_MODE) {
    // 测试快捷入口：锁定关卡连续点击 3 下（1 秒内）直接进入，上线后置 TEST_MODE=false 即消失
    let taps = 0;
    let last = 0;
    node.on(Node.EventType.TOUCH_END, () => {
      const now = Date.now();
      taps = now - last < 1000 ? taps + 1 : 1;
      last = now;
      if (taps >= 3) {
        taps = 0;
        opt.onTap();
      }
    });
  }

  return node;
}

/** 说明性小字 */
export function hint(parent: Node, textStr: string, y: number): void {
  text(parent, textStr, { size: 22, color: PALETTE.brownLight, y });
}

export function statLine(parent: Node, label: string, value: string, y: number, width: number): void {
  text(parent, label, { size: 28, color: PALETTE.brown, align: 'left', x: -width / 2 + 40, y });
  text(parent, value, { size: 30, color: PALETTE.green, bold: true, align: 'right', x: width / 2 - 40, y });
}

export function starIcon(parent: Node, count: number, x: number, y: number): void {
  const node = uiNode('star-badge', parent, 24, 24);
  node.setPosition(x, y, 0);
  const g = node.addComponent(Graphics);
  g.fillColor = col(PALETTE.gold);
  drawStar(g, 11);
  g.fill();
  if (count > 0) {
    text(node, String(count), { size: 22, color: PALETTE.brownSoft, align: 'left', x: 18, y: 0 });
  }
}

export interface HornWalletHandle {
  node: Node;
  refresh(): void;
}

/** 羊角货币条：羊角图标 + 数量 + 加号（点击看视频 +1） */
export function hornWallet(ctx: AppContext, parent: Node, x: number, y: number): HornWalletHandle {
  const root = uiNode('horn-wallet', parent, 150, 56);
  root.setPosition(x, y, 0);
  image(root, ctx.hub.frame('icon_horn_active'), 40, 40, -54, 0);
  const count = text(root, String(ctx.progress.hornCount), {
    size: 28, bold: true, color: PALETTE.brown, align: 'left', x: -22,
  });
  const plus = image(root, ctx.hub.frame('icon_horn_add'), 30, 30, 34, 0);
  onTap(plus, () => {
    ctx.audio.click();
    ctx.router.toast('正在播放激励视频…');
    ctx.ad.show().then((res) => {
      if (res.status === 'success' || res.status === 'mock') {
        ctx.progress.addHorn(1);
        ctx.audio.play('sfx_video_reward', 0.8);
        count.string = String(ctx.progress.hornCount);
        ctx.router.toast('获得 1 个羊角');
      } else {
        ctx.router.toast('未完整观看，无法获得羊角');
      }
    });
  });
  return {
    node: root,
    refresh() {
      count.string = String(ctx.progress.hornCount);
    },
  };
}

export { roundRect, paintRound, text, image, onTap, uiNode, button } from './UIKit';
