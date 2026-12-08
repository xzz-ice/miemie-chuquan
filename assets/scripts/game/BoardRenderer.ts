import { Graphics, Node, Sprite, SpriteFrame, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { Board, SheepState } from './Board';
import { DIR_ANGLE, DIR_VEC } from './LevelData';
import { col, PALETTE } from '../ui/Theme';
import { uiNode } from '../ui/UIKit';

/** 小羊直径比格子小的固定像素数（不超过格子） */
const SHEEP_CELL_GAP = 4;

/**
 * 棋盘渲染器：把 Board 逻辑状态映射为可见节点。
 * 棋盘以 (0,0) 为原点，单元格边长为 cell，向右向下为正；
 * 调用方负责把 root 放到屏幕合适位置（通常居中，并让 y 向上）。
 */
export class BoardRenderer {
  readonly root: Node;
  private cell: number;
  private sheepNodes = new Map<string, Node>();
  private board: Board;
  private sheepFrame: SpriteFrame | null;
  private pusherFrame: SpriteFrame | null;
  private formationFrame: SpriteFrame | null;
  private breedFrames: Partial<Record<'stopper' | 'reverser' | 'jumper' | 'cleaner' | 'armor' | 'echo' | 'sleeper' | 'straw' | 'timid', SpriteFrame>>;
  private obstacleFrame: SpriteFrame | null;
  private crateFrame: SpriteFrame | null;
  private crateBreakFrame: SpriteFrame | null;
  private turnFrame: SpriteFrame | null;
  private gateFrame: SpriteFrame | null;
  private gridLayer: Node;
  private sheepLayer: Node;
  private onSheepTap: (id: string) => void;

  constructor(
    board: Board,
    cell: number,
    frames: {
      sheep: SpriteFrame | null;
      pusher: SpriteFrame | null;
      formation: SpriteFrame | null;
      stopper: SpriteFrame | null;
      reverser: SpriteFrame | null;
      jumper: SpriteFrame | null;
      cleaner: SpriteFrame | null;
      armor: SpriteFrame | null;
      echo: SpriteFrame | null;
      sleeper: SpriteFrame | null;
      straw: SpriteFrame | null;
      timid: SpriteFrame | null;
      stone: SpriteFrame | null;
      crate: SpriteFrame | null;
      crateBreak: SpriteFrame | null;
      turn: SpriteFrame | null;
      gate: SpriteFrame | null;
    },
    onSheepTap: (id: string) => void,
  ) {
    this.board = board;
    this.cell = cell;
    this.sheepFrame = frames.sheep;
    this.pusherFrame = frames.pusher;
    this.formationFrame = frames.formation;
    this.breedFrames = {
      stopper: frames.stopper ?? undefined,
      reverser: frames.reverser ?? undefined,
      jumper: frames.jumper ?? undefined,
      cleaner: frames.cleaner ?? undefined,
      armor: frames.armor ?? undefined,
      echo: frames.echo ?? undefined,
      sleeper: frames.sleeper ?? undefined,
      straw: frames.straw ?? undefined,
      timid: frames.timid ?? undefined,
    };
    this.obstacleFrame = frames.stone;
    this.crateFrame = frames.crate;
    this.crateBreakFrame = frames.crateBreak;
    this.turnFrame = frames.turn;
    this.gateFrame = frames.gate;
    this.onSheepTap = onSheepTap;

    this.root = uiNode('board', null!, board.width * cell, board.height * cell);
    this.gridLayer = uiNode('grid', this.root, board.width * cell, board.height * cell);
    this.sheepLayer = uiNode('sheep', this.root, board.width * cell, board.height * cell);
    // 羊层必须始终在网格层之上，避免不透明草地遮住小羊
    this.sheepLayer.setSiblingIndex(this.root.children.length - 1);
  }

  /** 把棋盘原点放到父坐标 (ox, oy)（棋盘节点锚点为中心，oy 为中心 y） */
  place(ox: number, oy: number): void {
    this.root.setPosition(ox, oy, 0);
  }

  /** 绘制草地格子 + 障碍 + 转向标识。内容以棋盘中心为原点（锚点 0.5,0.5）。 */
  draw(): void {
    this.gridLayer.removeAllChildren();
    const g = this.gridLayer.getComponent(Graphics) ?? this.gridLayer.addComponent(Graphics);
    g.clear();
    const bw = this.board.width;
    const bh = this.board.height;
    const c = this.cell;
    const ox = -(bw * c) / 2;
    const oy = -(bh * c) / 2;

    // 背景
    g.fillColor = col('#EAF0DC');
    g.rect(ox, oy, bw * c, bh * c);
    g.fill();

    // 棋盘格：逻辑 y=0 在顶部
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const even = (x + y) % 2 === 0;
        g.fillColor = col(even ? '#E3EAD1' : '#DDE7C9');
        g.rect(ox + x * c + 1, -oy - y * c - c + 1, c - 2, c - 2);
        g.fill();
      }
    }

    // 转向格标识：暖黄圆底 + 深棕箭头
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const turn = this.board.turnAt(x, y);
        if (!turn) continue;
        if (this.turnFrame) {
          this.placeFrame(this.gridLayer, this.turnFrame, x, y, c * 0.7);
        } else {
          const cx = ox + x * c + c / 2;
          const cy = -oy - y * c - c / 2;
          g.fillColor = col('#F0DFB6');
          g.circle(cx, cy, c * 0.34);
          g.fill();
          this.drawTurnArrow(g, cx, cy, c * 0.22, turn);
        }
      }
    }

    // 障碍：石头 / 木箱
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const crate = this.board.crateAt(x, y);
        if (!crate && !this.board.obstacleAt(x, y)) continue;
        const frame = crate ? this.crateFrame : this.obstacleFrame;
        if (frame) {
          this.placeFrame(this.gridLayer, frame, x, y, c * 0.82);
        } else {
          g.fillColor = col(crate ? '#C9A66B' : '#A9A294');
          g.circle(ox + x * c + c / 2, -oy - y * c - c / 2, c * 0.36);
          g.fill();
        }
      }
    }
  }

  /** 用几何线条画转向箭头，保持与现有扁平风格一致 */
  private drawTurnArrow(g: Graphics, cx: number, cy: number, r: number, turn: 'left' | 'right' | 'back'): void {
    g.strokeColor = col('#7A5B32');
    g.lineWidth = Math.max(2, r * 0.22);
    g.moveTo(cx, cy - r);
    g.lineTo(cx, cy + r * 0.2);
    if (turn === 'back') {
      g.lineTo(cx + r * 0.65, cy + r * 0.65);
      g.moveTo(cx, cy + r * 0.2);
      g.lineTo(cx - r * 0.65, cy + r * 0.65);
    } else {
      const sx = turn === 'right' ? r * 0.7 : -r * 0.7;
      g.lineTo(cx + sx, cy + r * 0.2);
      g.moveTo(cx, cy + r * 0.2);
      g.lineTo(cx - sx, cy + r * 0.2);
    }
    g.stroke();
  }

  private placeFrame(parent: Node, frame: SpriteFrame, gx: number, gy: number, size: number): void {
    const c = this.cell;
    const ox = -(this.board.width * c) / 2;
    const oy = (this.board.height * c) / 2;
    const n = uiNode('cell', parent, size, size);
    n.setPosition(ox + gx * c + c / 2, oy - gy * c - c / 2, 0);
    const sp = n.addComponent(Sprite);
    // 必须先设为 CUSTOM 再赋 spriteFrame，否则 Cocos 会按原图尺寸重置节点大小
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = frame;
    n.getComponent(UITransform)!.setContentSize(size, size);
  }

  /** 建立/刷新所有羊节点；返回每只羊的节点 */
  buildSheep(): void {
    this.sheepLayer.removeAllChildren();
    this.sheepNodes.clear();
    for (const s of this.board.allSheep()) {
      // makeSheepNode 内已通过 uiNode 挂到 sheepLayer，不要重复 addChild
      const n = this.makeSheepNode(s);
      this.sheepNodes.set(s.id, n);
    }
    this.sheepLayer.setSiblingIndex(this.root.children.length - 1);
  }

  private frameFor(s: SheepState): SpriteFrame | null {
    if (s.breed === 'formation' && this.formationFrame) return this.formationFrame;
    if (s.breed === 'pusher' && this.pusherFrame) return this.pusherFrame;
    // 冬眠羊唤醒后按普通羊显示
    if (s.breed === 'sleeper' && !s.asleep) return this.sheepFrame;
    const special = this.breedFrames[s.breed as keyof typeof this.breedFrames];
    if (special) return special;
    return this.sheepFrame;
  }

  /** 倒退羊 dir 存实际方向，视觉上朝反方向显示（旋转 +180） */
  private angleFor(s: SheepState): number {
    return DIR_ANGLE[s.dir] + (s.breed === 'reverser' ? 180 : 0);
  }

  private makeSheepNode(s: SheepState): Node {
    const c = this.cell;
    const box = Math.max(8, c - SHEEP_CELL_GAP);
    // 按精灵实际裁剪区域保持宽高比，长边贴合格子，短边自然留白
    const frame = this.frameFor(s);
    const ratio = frame && frame.rect.height > 0
      ? frame.rect.width / frame.rect.height
      : s.span > 1 ? 2 : 121 / 161;
    let h = box;
    let w = Math.max(8, Math.round(box * ratio));
    if (s.span > 1) {
      // 编队羊整体占 2 格：横向并排两格，旋转后自动变成纵向两格
      const spanW = Math.max(8, c * 2 - SHEEP_CELL_GAP);
      w = Math.max(8, Math.round(Math.min(spanW, h * ratio)));
      h = Math.max(8, Math.round(w / ratio));
    }
    const n = uiNode(`sheep-${s.id}`, this.sheepLayer, w, h);

    // 保底可见层：贴图加载/渲染失败时仍能看到羊形，不至于完全消失
    const baseSize = Math.min(w, h);
    const base = uiNode('sheep-fallback', n, baseSize, baseSize);
    const g = base.addComponent(Graphics);
    const radius = (baseSize - 2) / 2;
    g.fillColor = col('#FFF6E0');
    g.circle(0, 0, radius);
    g.fill();
    g.strokeColor = col('#B08A50');
    g.lineWidth = 2;
    g.circle(0, 0, radius);
    g.stroke();

    if (frame) {
      const img = uiNode('sheep-sprite', n, w, h);
      const sp = img.addComponent(Sprite);
      // 必须先设 CUSTOM，再赋 spriteFrame，并显式写回节点尺寸
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.type = Sprite.Type.SIMPLE;
      sp.spriteFrame = frame;
      img.getComponent(UITransform)!.setContentSize(w, h);
    }

    n.setRotationFromEuler(0, 0, this.angleFor(s));
    n.setPosition(this.centerX(s), this.centerY(s), 0);

    n.on(Node.EventType.TOUCH_START, () => n.setScale(0.92, 0.92, 1));
    n.on(Node.EventType.TOUCH_CANCEL, () => n.setScale(1, 1, 1));
    n.on(Node.EventType.TOUCH_END, () => {
      n.setScale(1, 1, 1);
      this.onSheepTap(s.id);
    });
    return n;
  }

  cellX(s: SheepState): number {
    return -(this.board.width * this.cell) / 2 + s.x * this.cell + this.cell / 2;
  }

  cellY(s: SheepState): number {
    // 逻辑 y 向下递增；Cocos 屏幕 y 向上递增
    return (this.board.height * this.cell) / 2 - s.y * this.cell - this.cell / 2;
  }

  /** 羊节点的视觉中心：编队羊占 2 格，中心落在两格之间 */
  centerX(s: SheepState): number {
    return this.cellX(s) + (s.span > 1 && (s.dir === 'up' || s.dir === 'down') ? this.cell / 2 : 0);
  }

  centerY(s: SheepState): number {
    return this.cellY(s) - (s.span > 1 && (s.dir === 'left' || s.dir === 'right') ? this.cell / 2 : 0);
  }

  /** 移动动画：把羊从旧位置平滑移动到新位置（出栏则飞离并淡出） */
  animateSheep(id: string, collided: boolean, exited: boolean, crashX?: number, crashY?: number): Promise<void> {
    const n = this.sheepNodes.get(id);
    const s = this.board.sheep(id);
    if (!n || !s) return Promise.resolve();

    const tx = this.centerX(s);
    const ty = this.centerY(s);

    if (exited) {
      // 先冲到最后格，再飞出屏幕并销毁，绝不停在可见区域
      return new Promise((resolve) => {
        tween(n)
          .to(0.22, { position: new Vec3(tx, ty, 0) })
          .call(() => {
            const offX = this.sheepExitOffset(s) * 2.2;
            const offY = this.sheepExitOffset(s, true) * 2.2;
            const op = n.getComponent(UIOpacity) ?? n.addComponent(UIOpacity);
            tween(n)
              .to(0.16, { position: new Vec3(tx + offX, ty + offY, 0) })
              .start();
            tween(op)
              .to(0.16, { opacity: 0 })
              .call(() => {
                this.sheepNodes.delete(id);
                if (n.isValid) n.destroy();
                resolve();
              })
              .start();
          })
          .start();
      });
    }

    // 碰撞：先冲到障碍物前一格，再后撤、前撞、回到原格（保持逻辑位置不变）
    if (collided) {
      const base = new Vec3(tx, ty, 0);
      const cx = crashX ?? s.x;
      const cy = crashY ?? s.y;
      const crash = new Vec3(
        -(this.board.width * this.cell) / 2 + cx * this.cell + this.cell / 2,
        (this.board.height * this.cell) / 2 - cy * this.cell - this.cell / 2,
        0,
      );
      const dir = this.reboundDir(s);
      return new Promise((resolve) => {
        tween(n)
          .to(0.18, { position: crash }, { easing: 'quadOut' })
          .call(() => {
            // dir 为回弹方向（与前进相反）：先沿 dir 后退，再逆 dir 前撞
            const back = new Vec3(crash.x + dir.x * 10, crash.y + dir.y * 10, 0);
            const fwd = new Vec3(crash.x - dir.x * 4, crash.y - dir.y * 4, 0);
            tween(n)
              .to(0.09, { position: back })
              .to(0.07, { position: fwd })
              .to(0.12, { position: base }, { easing: 'quadOut' })
              .call(() => resolve())
              .start();
          })
          .start();
      });
    }

    // 正常移动
    return new Promise((resolve) => {
      tween(n)
        .to(0.26, { position: new Vec3(tx, ty, 0) }, { easing: 'quadOut' })
        .call(() => resolve())
        .start();
    });
  }

  private sheepExitOffset(s: SheepState, isY = false): number {
    const c = this.cell;
    if (!isY) {
      if (s.dir === 'right') return c * 1.2;
      if (s.dir === 'left') return -c * 1.2;
      return 0;
    }
    if (s.dir === 'down') return -c * 1.2; // 屏幕向下为负（root 坐标系 y 向上为正，但这里直接用节点局部）
    if (s.dir === 'up') return c * 1.2;
    return 0;
  }

  private reboundDir(s: SheepState): { x: number; y: number } {
    // 回弹方向与前进方向相反
    switch (s.dir) {
      case 'up': return { x: 0, y: -1 };
      case 'down': return { x: 0, y: 1 };
      case 'left': return { x: 1, y: 0 };
      case 'right': return { x: -1, y: 0 };
    }
  }

  /** 撤销 / 重排后整体刷新朝向与位置；已销毁的出栏羊节点按需重建 */
  refresh(): void {
    for (const s of this.board.allSheep()) {
      if (s.exited) continue;
      let n = this.sheepNodes.get(s.id);
      if (!n || !n.isValid) {
        n = this.makeSheepNode(s);
        this.sheepNodes.set(s.id, n);
      }
      n.setRotationFromEuler(0, 0, this.angleFor(s));
      n.setPosition(this.centerX(s), this.centerY(s), 0);
      this.restyleSheep(s.id);
    }
  }

  /** 黄帽羊撞碎木箱后变普通羊：保持节点位置/旋转，只换贴图 */
  restyleSheep(id: string): void {
    const n = this.sheepNodes.get(id);
    const s = this.board.sheep(id);
    if (!n || !n.isValid || !s) return;
    const spriteNode = n.getChildByName('sheep-sprite');
    const sp = spriteNode?.getComponent(Sprite);
    if (spriteNode && sp) sp.spriteFrame = this.frameFor(s);
  }

  /** 木箱被撞碎：在羊前方一格显示碎裂图，短暂后消失 */
  showCrateBreak(id: string): void {
    const s = this.board.sheep(id);
    if (!s || !this.crateBreakFrame) return;
    const v = DIR_VEC[s.dir];
    const bx = s.x + v.dx;
    const by = s.y + v.dy;
    const fx = -(this.board.width * this.cell) / 2 + bx * this.cell + this.cell / 2;
    const fy = (this.board.height * this.cell) / 2 - by * this.cell - this.cell / 2;
    const n = uiNode('crate-break', this.sheepLayer, this.cell, this.cell);
    n.setPosition(fx, fy, 0);
    const sp = n.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = this.crateBreakFrame;
    n.getComponent(UITransform)!.setContentSize(this.cell, this.cell);
    const op = n.addComponent(UIOpacity);
    tween(op).to(0.34, { opacity: 0 }).call(() => { if (n.isValid) n.destroy(); }).start();
  }

}
