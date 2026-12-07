import {
  Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, UIOpacity, UITransform, Vec3, tween,
} from 'cc';
import { col, FONT_FAMILY, PALETTE } from './Theme';

export interface RectStyle {
  w: number;
  h: number;
  r?: number;
  fill?: string;
  fillAlpha?: number;
  stroke?: string;
  strokeWidth?: number;
  shadow?: boolean;
}

export function uiNode(name: string, parent: Node | null, w = 0, h = 0): Node {
  const n = new Node(name);
  n.layer = Layers.Enum.UI_2D;
  const ut = n.addComponent(UITransform);
  ut.setContentSize(w, h);
  if (parent) parent.addChild(n);
  return n;
}

export function at(n: Node, x: number, y: number): Node {
  n.setPosition(x, y, 0);
  return n;
}

export function sizeOf(n: Node): { width: number; height: number } {
  const ut = n.getComponent(UITransform);
  return { width: ut ? ut.width : 0, height: ut ? ut.height : 0 };
}

/** 圆角矩形（底板 / 卡片 / 按钮）。返回 Graphics 以便后续重绘。 */
export function roundRect(parent: Node, st: RectStyle, x = 0, y = 0, name = 'rect'): Node {
  const node = uiNode(name, parent, st.w, st.h);
  node.setPosition(x, y, 0);
  const g = node.addComponent(Graphics);
  paintRound(g, st);
  return node;
}

export function paintRound(g: Graphics, st: RectStyle): void {
  const r = Math.min(st.r ?? 0, st.w / 2, st.h / 2);
  g.clear();
  if (st.shadow) {
    g.fillColor = col(PALETTE.shadow, 46);
    g.roundRect(-st.w / 2, -st.h / 2 - 9, st.w, st.h, r);
    g.fill();
  }
  if (st.fill) {
    g.fillColor = col(st.fill, st.fillAlpha ?? 255);
    g.roundRect(-st.w / 2, -st.h / 2, st.w, st.h, r);
    g.fill();
  }
  if (st.stroke) {
    g.strokeColor = col(st.stroke);
    g.lineWidth = st.strokeWidth ?? 2;
    g.roundRect(-st.w / 2, -st.h / 2, st.w, st.h, r);
    g.stroke();
  }
}

export interface TextOptions {
  x?: number;
  y?: number;
  size?: number;
  color?: string;
  alpha?: number;
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: number;
  lineHeight?: number;
}

export function text(parent: Node, content: string, opt: TextOptions = {}): Label {
  const node = uiNode('text', parent);
  const lb = node.addComponent(Label);
  lb.string = content;
  lb.useSystemFont = true;
  lb.fontFamily = FONT_FAMILY;
  lb.fontSize = opt.size ?? 28;
  lb.lineHeight = opt.lineHeight ?? Math.round((opt.size ?? 28) * 1.25);
  lb.color = col(opt.color ?? PALETTE.brown, opt.alpha ?? 255);
  (lb as unknown as { isBold: boolean }).isBold = !!opt.bold;
  const align = opt.align ?? 'center';
  lb.horizontalAlign =
    align === 'left' ? Label.HorizontalAlign.LEFT
      : align === 'right' ? Label.HorizontalAlign.RIGHT
        : Label.HorizontalAlign.CENTER;
  lb.verticalAlign = Label.VerticalAlign.CENTER;

  if (opt.width) {
    const ut = node.getComponent(UITransform)!;
    ut.setContentSize(opt.width, lb.lineHeight);
    lb.overflow = Label.Overflow.RESIZE_HEIGHT;
    lb.enableWrapText = true;
  } else {
    lb.overflow = Label.Overflow.NONE;
  }

  if (align === 'left') {
    node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
  } else if (align === 'right') {
    node.getComponent(UITransform)!.setAnchorPoint(1, 0.5);
  }
  node.setPosition(opt.x ?? 0, opt.y ?? 0, 0);
  return lb;
}

export function image(parent: Node, sf: SpriteFrame | null, w: number, h: number, x = 0, y = 0): Node {
  const node = uiNode('image', parent, w, h);
  const sp = node.addComponent(Sprite);
  sp.sizeMode = Sprite.SizeMode.CUSTOM;
  sp.type = Sprite.Type.SIMPLE;
  sp.spriteFrame = sf;
  // 始终按精灵裁剪区域保持宽高比，在 w×h 框内居中 contain
  let drawW = w;
  let drawH = h;
  if (sf && sf.rect.width > 0 && sf.rect.height > 0) {
    const ratio = sf.rect.width / sf.rect.height;
    if (ratio >= w / h) {
      drawW = w;
      drawH = w / ratio;
    } else {
      drawH = h;
      drawW = h * ratio;
    }
  }
  node.getComponent(UITransform)!.setContentSize(drawW, drawH);
  node.setPosition(x, y, 0);
  return node;
}

/** 按下回弹 + 点击回调；命中区域由节点 UITransform 决定 */
export function onTap(node: Node, cb: () => void, scale = 0.955): void {
  const base = node.scale.clone();
  node.on(Node.EventType.TOUCH_START, () => {
    tween(node).to(0.07, { scale: new Vec3(base.x * scale, base.y * scale, 1) }).start();
  });
  const restore = () => {
    tween(node).to(0.1, { scale: base }).start();
  };
  node.on(Node.EventType.TOUCH_CANCEL, restore);
  node.on(Node.EventType.TOUCH_END, () => {
    restore();
    cb();
  });
}

export interface ButtonOptions {
  w: number;
  h: number;
  x?: number;
  y?: number;
  label: string;
  size?: number;
  primary?: boolean;
  disabled?: boolean;
  onTap?: () => void;
}

export function button(parent: Node, opt: ButtonOptions): Node {
  const primary = opt.primary ?? true;
  const disabled = opt.disabled ?? false;
  const node = uiNode('button', parent, opt.w, opt.h);
  node.setPosition(opt.x ?? 0, opt.y ?? 0, 0);
  const g = node.addComponent(Graphics);
  paintRound(g, {
    w: opt.w,
    h: opt.h,
    r: opt.h / 2,
    fill: disabled ? PALETTE.panelMuted : primary ? PALETTE.green : PALETTE.panel,
    stroke: disabled ? PALETTE.lineSoft : primary ? undefined : PALETTE.line,
    strokeWidth: 2,
    shadow: primary && !disabled,
  });
  text(node, opt.label, {
    size: opt.size ?? 32,
    bold: true,
    color: disabled ? PALETTE.brownLight : primary ? PALETTE.white : PALETTE.brown,
  });
  if (!disabled) {
    onTap(node, () => opt.onTap && opt.onTap());
  }
  return node;
}

export interface ToggleOptions {
  w?: number;
  h?: number;
  x?: number;
  y?: number;
  value: boolean;
  onChange: (v: boolean) => void;
}

export interface ToggleHandle {
  node: Node;
  set(v: boolean): void;
}

/** 圆角胶囊开关，滑块带缓动 */
export function toggle(parent: Node, opt: ToggleOptions): ToggleHandle {
  const w = opt.w ?? 104;
  const h = opt.h ?? 58;
  const node = uiNode('toggle', parent, w, h);
  node.setPosition(opt.x ?? 0, opt.y ?? 0, 0);

  const trackNode = uiNode('track', node, w, h);
  const tg = trackNode.addComponent(Graphics);
  const knobNode = uiNode('knob', node, h - 12, h - 12);
  const kg = knobNode.addComponent(Graphics);

  let value = opt.value;
  const knobX = () => (value ? (w - h) / 2 : -(w - h) / 2);

  const paint = () => {
    tg.clear();
    tg.fillColor = col(value ? PALETTE.green : '#DCD8C8');
    tg.roundRect(-w / 2, -h / 2, w, h, h / 2);
    tg.fill();
    kg.clear();
    kg.fillColor = col(PALETTE.white);
    kg.circle(0, 0, (h - 14) / 2);
    kg.fill();
  };
  paint();
  knobNode.setPosition(knobX(), 0, 0);

  onTap(node, () => {
    value = !value;
    paint();
    tween(knobNode).to(0.12, { position: new Vec3(knobX(), 0, 0) }, { easing: 'quadOut' }).start();
    opt.onChange(value);
  }, 0.97);

  return {
    node,
    set(v: boolean) {
      if (v === value) return;
      value = v;
      paint();
      knobNode.setPosition(knobX(), 0, 0);
    },
  };
}

/**
 * 通用返回按钮：左侧箭头 icon（30×30）+ 返回文字。
 * 箭头尺寸统一，比「返回」文字（size 32）高度小 2px。
 */
export function backButton(
  parent: Node,
  x: number,
  y: number,
  fontSize: number,
  onTapBack: () => void,
  name = 'back',
): Node {
  const iconSize = 30;
  const w = 120 + fontSize * 2;
  const h = fontSize + 44;
  const back = uiNode(name, parent, w, h);
  back.setPosition(x, y, 0);

  const arrow = uiNode('back-arrow', back, iconSize, iconSize);
  arrow.setPosition(-w / 2 + iconSize / 2 + 14, 0, 0);
  const g = arrow.addComponent(Graphics);
  g.strokeColor = col(PALETTE.brownSoft);
  g.lineWidth = 6;
  const a = iconSize / 2 - 6;
  g.moveTo(4, a);
  g.lineTo(-4, 0);
  g.lineTo(4, -a);
  g.stroke();

  // 箭头绘制尖端在节点中心 +4px；节点中心 = -w/2 + iconSize/2 + 14
  // 尖端绝对位置 = -w/2 + iconSize/2 + 18；文字左边缘留 5px
  text(back, '返回', { size: fontSize, color: PALETTE.brownSoft, align: 'left', x: -w / 2 + iconSize / 2 + 23 });
  onTap(back, onTapBack);
  return back;
}

export function hairline(parent: Node, y: number, width: number, x = 0, color = PALETTE.line): void {
  const n = uiNode('hairline', parent, width, 2);
  n.setPosition(x, y, 0);
  const g = n.addComponent(Graphics);
  g.fillColor = col(color);
  g.rect(-width / 2, -1, width, 2);
  g.fill();
}

export function fadeIn(node: Node, duration = 0.18): void {
  const op = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
  op.opacity = 0;
  tween(op).to(duration, { opacity: 255 }).start();
}

export function fadeOut(node: Node, duration = 0.14): Promise<void> {
  const op = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
  return new Promise((resolve) => {
    tween(op)
      .to(duration, { opacity: 0 })
      .call(() => resolve())
      .start();
  });
}

export function starRow(parent: Node, count: number, total: number, x: number, y: number, gap = 20, size = 20): void {
  const startX = x - ((total - 1) * gap) / 2;
  for (let i = 0; i < total; i++) {
    const n = uiNode('star', parent, size, size);
    n.setPosition(startX + i * gap, y, 0);
    const g = n.addComponent(Graphics);
    g.fillColor = col(i < count ? PALETTE.gold : '#DCD8C8');
    drawStar(g, size / 2);
    g.fill();
  }
}

export function drawStar(g: Graphics, radius: number): void {
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.close();
}

export function clearChildren(node: Node): void {
  node.removeAllChildren();
}

export function tint(node: Node, alpha: number): Color {
  return new Color(255, 255, 255, alpha);
}
