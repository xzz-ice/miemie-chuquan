import { Graphics, Node, UITransform } from 'cc';
import { col, PALETTE } from './Theme';
import { uiNode } from './UIKit';

/** 全屏静态背景：奶油底 + 两层草坡 + 云 + 零星草叶 */
export function buildBackdrop(host: Node, width: number, height: number, variant = 0): Node {
  const root = uiNode('backdrop', host, width, height);
  const g = root.addComponent(Graphics);
  const halfW = width / 2;
  const halfH = height / 2;

  g.fillColor = col(PALETTE.cream);
  g.rect(-halfW, -halfH, width, height);
  g.fill();

  // 顶部一层更亮的奶油，制造轻微渐变感
  g.fillColor = col(PALETTE.creamTop, 150);
  g.rect(-halfW, 0, width, halfH);
  g.fill();

  const hillBase = -halfH;
  // 后排草坡
  g.fillColor = col(PALETTE.hillBack);
  g.ellipse(0, hillBase + 30, halfW * 1.06, 190 + variant * 6);
  g.fill();
  // 前排草坡
  g.fillColor = col(PALETTE.hillFront);
  g.ellipse(-halfW * 0.22, hillBase + 10, halfW * 0.92, 140);
  g.fill();
  g.ellipse(halfW * 0.75, hillBase + 4, halfW * 0.72, 120);
  g.fill();

  // 云
  cloud(g, -halfW * 0.62, halfH - 86, 1);
  cloud(g, halfW * 0.58, halfH - 140, 0.82);
  cloud(g, halfW * 0.18, halfH - 46, 0.62, 120);

  // 草坡上的草叶点缀
  const tufts = [-0.36, -0.14, 0.08, 0.3, 0.5, 0.72, 0.9];
  tufts.forEach((t, i) => {
    sprig(g, halfW * t, hillBase + (i % 2 === 0 ? 96 : 74), i % 3 === 0 ? 1 : 0.8);
  });

  // 零散小圆点，避免大面积空白
  g.fillColor = col(PALETTE.white, 110);
  for (let i = 0; i < 8; i++) {
    const px = -halfW + 60 + ((i * 137) % (width - 120));
    const py = halfH - 200 - ((i * 211) % Math.max(120, height - 560));
    g.circle(px, py, i % 3 === 0 ? 4 : 2.5);
    g.fill();
  }

  return root;
}

function cloud(g: Graphics, x: number, y: number, scale: number, alpha = 190): void {
  g.fillColor = col(PALETTE.white, alpha);
  g.ellipse(x, y, 46 * scale, 20 * scale);
  g.fill();
  g.ellipse(x - 30 * scale, y + 4 * scale, 26 * scale, 16 * scale);
  g.fill();
  g.ellipse(x + 28 * scale, y + 6 * scale, 22 * scale, 14 * scale);
  g.fill();
}

function sprig(g: Graphics, x: number, y: number, scale: number): void {
  g.strokeColor = col(PALETTE.greenLight, 170);
  g.lineWidth = 3 * scale;
  g.moveTo(x, y);
  g.lineTo(x, y + 26 * scale);
  g.stroke();
  g.fillColor = col(PALETTE.greenLight, 170);
  g.ellipse(x - 7 * scale, y + 24 * scale, 7 * scale, 4 * scale);
  g.fill();
  g.ellipse(x + 7 * scale, y + 30 * scale, 7 * scale, 4 * scale);
  g.fill();
}

export function resizeBackdrop(node: Node, width: number, height: number): void {
  node.getComponent(UITransform)?.setContentSize(width, height);
}
