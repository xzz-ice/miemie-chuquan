import { Color, Graphics, Node, Sprite, UITransform } from 'cc';
import { AppContext } from '../../app/AppContext';
import { Page } from '../Page';
import { col, PALETTE } from '../Theme';
import { backButton, button, text, uiNode } from '../UIKit';
import { card, hornWallet } from '../Widgets';
import { LevelData, LevelDef } from '../../game/LevelData';
import { GameSession } from '../../game/GameSession';
import { BoardRenderer } from '../../game/BoardRenderer';
import { generateDaily, todayStr } from '../../game/DailyGenerator';
import { reportDailyResult, reportLevelResult, flushPendingReports, saveDailyScore } from '../../cloud/CloudSync';

export type GameMode = 'main' | 'daily' | 'expert';

/** 游戏关卡页：进入后加载关卡数据，渲染棋盘，处理点击/碰撞/过关/失败 */
export class GamePage extends Page {
  private mode: GameMode;
  private levelIndex: number;
  private levelDef: LevelDef | null = null;
  private session: GameSession | null = null;
  private renderer: BoardRenderer | null = null;
  private hornLayer: Node | null = null;
  private popup: Node | null = null;
  private busy = false;
  private levelStartAt = 0;
  private reported = false;

  constructor(ctx: AppContext, mode: GameMode = 'main', levelIndex = 1) {
    super(ctx);
    this.mode = mode;
    this.levelIndex = levelIndex;
  }

  protected async build(): Promise<void> {
    const { ctx } = this;
    const top = ctx.topY - ctx.topSafeArea;

    // 顶部栏：返回 + 关卡名 + 撤销/重排
    const topBar = uiNode('topBar', this.node, ctx.width, 120);
    topBar.setPosition(0, top - 60, 0);

    backButton(topBar, -ctx.width / 2 + 92, 8, 32, () => {
      ctx.audio.click();
      ctx.router.back();
    });

    // 加载关卡数据
    const def = await this.loadLevel();
    this.levelDef = def;

    text(topBar, def.name, { size: 38, bold: true, color: PALETTE.brown, y: 4 });

    // 撤销 / 重排按钮
    const undoBtn = button(topBar, {
      w: 104, h: 52, x: ctx.width / 2 - 78, y: 8, label: '撤销', size: 22, primary: false,
      onTap: () => this.onUndo(),
    });
    const reshuffleBtn = button(topBar, {
      w: 104, h: 52, x: ctx.width / 2 - 190, y: 8, label: '重排', size: 22, primary: false,
      onTap: () => this.onReshuffle(),
    });

    // 羊角计数（顶部下发，居中）
    this.hornLayer = uiNode('horns', this.node, ctx.width, 60);
    this.hornLayer.setPosition(0, top - 150, 0);
    this.renderHorns(3);

    // 羊角货币（看视频 +1）
    hornWallet(ctx, this.node, ctx.width / 2 - 110, top - 150);

    // 棋盘
    const level = def;
    const session = new GameSession(level, {
      onSheepMoved: (id, collided, exited, crashX, crashY, crateBroken, effects) => this.onSheepMoved(id, collided, exited, crashX, crashY, crateBroken, effects),
      onCollision: () => this.onCollision(),
      onWin: () => this.onWin(),
      onFail: () => this.onFail(),
      onDeadlock: () => this.onDeadlock(),
      onHornChanged: (h) => this.renderHorns(h),
    });
    this.session = session;
    this.levelStartAt = Date.now();
    this.reported = false;
    // 补发上次断网遗留的上报
    flushPendingReports().catch(() => { /* 断网时保留队列 */ });

    const board = session.board;
    const boardW = board.width;
    const boardH = board.height;
    const cell = Math.min(
      Math.floor((ctx.width - 64) / boardW),
      Math.floor((ctx.height - 360) / boardH),
    );
    const renderer = new BoardRenderer(
      board,
      cell,
      {
        sheep: ctx.hub.frame('sheep_base'),
        pusher: ctx.hub.frame('sheep_pusher'),
        formation: ctx.hub.frame('sheep_formation'),
        stopper: ctx.hub.frame('sheep_stopper'),
        reverser: ctx.hub.frame('sheep_reverser'),
        jumper: ctx.hub.frame('sheep_jumper'),
        cleaner: ctx.hub.frame('sheep_cleaner'),
        armor: ctx.hub.frame('sheep_armor'),
        echo: ctx.hub.frame('sheep_echo'),
        sleeper: ctx.hub.frame('sheep_sleeper'),
        straw: ctx.hub.frame('sheep_straw'),
        timid: ctx.hub.frame('sheep_timid'),
        stone: ctx.hub.frame('obstacle_stone'),
        crate: ctx.hub.frame('obstacle_crate'),
        crateBreak: ctx.hub.frame('obstacle_crate_break'),
        turn: ctx.hub.frame('tile_turn'),
        gate: ctx.hub.frame('ui_pasture_gate'),
      },
      (id) => this.onTap(id),
    );
    this.renderer = renderer;

    // 挂到 host：棋盘节点锚点在中心，直接按居中放置
    this.node.addChild(renderer.root);
    renderer.root.setPosition(0, top - 210 - (boardH * cell) / 2, 0);
    renderer.draw();
    renderer.buildSheep();

    // 底部提示
    text(this.node, '点击小羊，让它跑出羊圈', { size: 24, color: PALETTE.brownSoft, y: ctx.bottomY + 96 });
  }

  private async loadLevel(): Promise<LevelDef> {
    if (this.mode === 'daily') {
      return generateDaily(todayStr());
    }
    if (this.mode === 'expert') {
      await LevelData.loadExpert();
      return LevelData.expertLevel(this.levelIndex);
    }
    await LevelData.load();
    return LevelData.level(this.levelIndex);
  }

  private renderHorns(horns: number): void {
    if (!this.hornLayer) return;
    this.hornLayer.removeAllChildren();
    const frame = this.ctx.hub.frame('icon_horn_active');
    for (let i = 0; i < 3; i++) {
      const active = i < horns;
      const n = uiNode('horn', this.hornLayer, 44, 44);
      n.setPosition((i - 1) * 60, 0, 0);
      if (frame) {
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = frame;
        // 未获得的羊角用颜色置灰，不再切换图片
        sp.color = active ? new Color(255, 255, 255, 255) : new Color(150, 150, 150, 200);
        n.getComponent(UITransform)!.setContentSize(44, 30); // 按羊角图 102×69 宽高比，避免拉伸
      } else {
        const g = n.addComponent(Graphics);
        g.fillColor = col(active ? PALETTE.gold : '#D8D4C6');
        g.circle(0, 0, 20);
        g.fill();
      }
    }
  }

  private onTap(id: string): void {
    if (!this.session || this.busy) return;
    if (this.session.phase !== 'playing') return;
    this.ctx.audio.play('sfx_sheep_start', 0.7);
    this.session.tap(id);
  }

  private onSheepMoved(id: string, collided: boolean, exited: boolean, crashX?: number, crashY?: number, crateBroken?: boolean, effects?: import('../game/Board').PassiveEffect[]): void {
    if (!this.renderer || !id) return;
    this.busy = true;
    const hasPassive = !!effects && effects.length > 0;
    if (crateBroken) {
      this.ctx.audio.play('sfx_crate_break', 0.9);
      this.renderer.showCrateBreak(id);
    }
    else if (exited) this.ctx.audio.play('sfx_exit', 0.8);
    else if (collided) this.ctx.audio.play('sfx_collision_bump', 0.9);
    else this.ctx.audio.play('sfx_adjacent_bump', 0.6);

    this.renderer.animateSheep(id, collided, exited, crashX, crashY).then(() => {
      // 黄帽羊撞碎木箱后变为普通羊，换回普通贴图
      if (crateBroken) this.renderer?.restyleSheep(id);
      // 木箱可能被推动，重绘网格层
      this.renderer?.draw();
      // 被动效果（冬眠羊唤醒 / 稻草羊被推 / 胆小羊闪避）后整体刷新羊的位置与贴图
      if (hasPassive) this.renderer?.refresh();
      this.busy = false;
    });
  }

  private onCollision(): void {
    if (!this.session) return;
    this.renderHorns(this.session.hornCount);
    this.ctx.audio.vibrate();
  }

  private onWin(): void {
    this.ctx.audio.play('sfx_level_complete', 0.9);
    this.reportResult('won');
    this.showResult(true);
  }

  private onFail(): void {
    this.ctx.audio.play('sfx_fail', 0.8);
    this.reportResult('failed');
    this.showResult(false);
  }

  /** 上报本局结果到云端；断网由 SDK 入队补发，不阻断结算 */
  private reportResult(result: 'won' | 'failed'): void {
    if (this.reported || !this.session || !this.levelDef) return;
    this.reported = true;
    const s = this.session;
    const def = this.levelDef;
    const stars = result === 'won' ? Math.min(3, Math.max(1, s.hornCount)) : 0;
    const durationMs = Math.max(0, Date.now() - this.levelStartAt);
    const hornCount = s.hornCount;
    const collisionCount = s.collisionCount;
    const undosUsed = 1 - s.undosLeft;
    const videosUsed = 3 - s.videosLeft;
    const reshufflesUsed = 1 - s.reshufflesLeft;

    reportLevelResult({
      levelId: def.id,
      mode: this.mode,
      result,
      stars,
      collisions: collisionCount,
      hornsLeft: hornCount,
      undosUsed,
      videosUsed,
      reshufflesUsed,
      durationMs,
    }).catch(() => { /* 断网时队列兜底 */ });

    if (this.mode === 'daily' && result === 'won') {
      // 当日榜积分与总榜同口径：星级×10 + 剩余羊角，另减碰撞惩罚
      const dailyScore = Math.max(0, stars * 10 + hornCount * 2 - collisionCount);
      saveDailyScore(todayStr(), dailyScore, stars, collisionCount, durationMs)
        .catch(() => { /* 断网时保留本地进度，联网后不补当日榜 */ });
      reportDailyResult({
        challengeDate: todayStr(),
        seed: def.seed,
        width: def.width,
        height: def.height,
        sheepCount: def.sheep.length,
        obstacleCount: def.obstacles.length,
        difficulty: def.difficulty,
        initialMoves: def.metrics?.initialMoves ?? 0,
        result,
        stars,
        collisions: collisionCount,
        hornsLeft: hornCount,
        undosUsed,
        videosUsed,
        durationMs,
      }).catch(() => { /* 同上 */ });
    }
  }

  private onDeadlock(): void {
    this.ctx.audio.play('sfx_deadlock', 0.8);
    this.showDeadlockPopup();
  }

  private onUndo(): void {
    if (!this.session) return;
    if (!this.session.undo()) {
      this.ctx.router.toast('本关撤销次数已用完');
      return;
    }
    this.ctx.audio.play('sfx_undo', 0.7);
    this.renderer?.refresh();
    this.closePopup();
  }

  private onReshuffle(): void {
    if (!this.session) return;
    if (!this.session.reshuffle()) {
      this.ctx.router.toast('仅死锁时可重排');
      return;
    }
    this.ctx.audio.play('sfx_undo', 0.7);
    this.renderer?.refresh();
    this.closePopup();
  }

  private showResult(won: boolean): void {
    this.closePopup();
    const { ctx } = this;
    const overlay = uiNode('dim', this.node, ctx.width, ctx.height);
    overlay.setPosition(0, 0, 0);
    const g = overlay.addComponent(Graphics);
    g.fillColor = col('#1F1A12', 120);
    g.rect(-ctx.width / 2, -ctx.height / 2, ctx.width, ctx.height);
    g.fill();

    const panel = card(overlay, { w: 600, h: won ? 720 : 680, fill: PALETTE.panel });
    this.popup = overlay;

    text(panel, won ? '全部出栏！' : '羊角用完了', {
      size: 52, bold: true, color: won ? PALETTE.green : PALETTE.danger, y: won ? 250 : 270,
    });

    if (won) {
      const stars = this.session?.hornCount ?? 0;
      // 按剩余羊角给 1–3 星
      const starCount = Math.min(3, Math.max(1, stars));
      for (let i = 0; i < 3; i++) {
        const sn = uiNode('star', panel, 64, 64);
        sn.setPosition((i - 1) * 90, 140, 0);
        const sg = sn.addComponent(Graphics);
        sg.fillColor = col(i < starCount ? PALETTE.gold : '#E0DCCE');
        drawStarG(sg, 30);
        sg.fill();
      }
      // 记录进度
      if (this.mode === 'main') {
        ctx.progress.record(this.levelDef!.id, starCount);
      } else if (this.mode === 'daily') {
        this.markDailyCleared();
      } else if (this.mode === 'expert') {
        ctx.progress.record(this.levelDef!.id, starCount);
      }
    }

    if (won) {
      button(panel, {
        w: 420, h: 96, y: 60, label: '分享给群聊', size: 32,
        onTap: () => {
          ctx.audio.click();
          this.shareResult();
        },
      });
      if (this.mode === 'main' || this.mode === 'expert') {
        const nextLabel = this.mode === 'main' ? '下一关' : '返回高手';
        const total = this.mode === 'main' ? LevelData.count() : LevelData.expertCount();
        button(panel, {
          w: 420, h: 96, y: -60, label: nextLabel, size: 32,
          onTap: () => {
            ctx.audio.click();
            const next = this.levelIndex + 1;
            if (this.mode === 'main' && next <= LevelData.count()) {
              this.enterLevel(next);
            } else if (this.mode === 'expert' && next <= LevelData.expertCount()) {
              this.enterLevel(next);
            } else {
              ctx.router.toast('已全部通关');
              ctx.router.back();
            }
          },
        });
      }
      button(panel, {
        w: 420, h: 96, y: this.mode === 'daily' ? -60 : -190, label: '返回', size: 32, primary: false,
        onTap: () => {
          ctx.audio.click();
          ctx.router.back();
        },
      });
    } else {
      const hasHorn = ctx.progress.hornCount > 0;
      if (hasHorn) {
        button(panel, {
          w: 420, h: 96, y: 160, label: '使用羊角恢复', size: 30,
          onTap: () => { ctx.audio.click(); this.onUseHorn(); },
        });
      }
      button(panel, {
        w: 420, h: 96, y: 20, label: '重新开始', size: 30, primary: false,
        onTap: () => {
          ctx.audio.click();
          this.enterLevel(this.levelIndex);
        },
      });
      button(panel, {
        w: 420, h: 96, y: -110, label: '返回关卡', size: 30, primary: false,
        onTap: () => {
          ctx.audio.click();
          ctx.router.back();
        },
      });
    }
  }

  /** 通关后分享到群聊：纯分享，不绑定任何奖励 */
  private shareResult(): void {
    const wxsys = (globalThis as any).wx;
    if (!wxsys || typeof wxsys.shareAppMessage !== 'function') {
      this.ctx.router.toast('当前环境不支持分享');
      return;
    }
    // 小游戏需在用户点击手势中主动拉起转发；showShareMenu 用于打开右上角分享能力
    try {
      if (typeof wxsys.showShareMenu === 'function') {
        wxsys.showShareMenu({ withShareTicket: true });
      }
    } catch {
      /* 开发者工具可能不支持，忽略 */
    }
    wxsys.shareAppMessage({
      title: `我在《咩咩出圈》通过了第 ${this.levelIndex} 关，来试试？`,
      query: `from=share&mode=${this.mode}&level=${this.levelIndex}`,
      toCurrentGroup: true,
      success: () => this.ctx.router.toast('已拉起分享，请选择群聊'),
      fail: () => this.ctx.router.toast('分享未拉起，请在真机点击分享'),
    });
  }

  private onUseHorn(): void {
    if (!this.session || this.ctx.progress.hornCount <= 0) return;
    if (!this.session.useHorn()) return;
    this.ctx.progress.addHorn(-1);
    this.ctx.audio.play('sfx_video_reward', 0.8);
    this.renderHorns(this.session.hornCount);
    this.ctx.router.toast('消耗 1 个羊角，恢复成功');
    // 恢复后本局继续，允许再次上报最终结果
    this.reported = false;
    this.closePopup();
  }

  private onWatchVideo(): void {
    if (!this.session) return;
    // 先展示激励视频（真实广告或 mock），看完才恢复羊角
    this.ctx.router.toast('正在播放激励视频…');
    this.ctx.ad.show().then((res) => {
      if (res.status === 'success' || res.status === 'mock') {
        if (!this.session) return;
        if (!this.session.watchVideo()) {
          this.ctx.router.toast('今日激励视频次数已用完');
          return;
        }
        this.ctx.audio.play('sfx_video_reward', 0.8);
        this.ctx.progress.addHorn(1);
        this.renderHorns(this.session.hornCount);
        this.reported = false;
        this.closePopup();
      } else {
        this.ctx.router.toast('未完整观看，无法恢复羊角');
      }
    });
  }

  private showDeadlockPopup(): void {
    this.closePopup();
    const { ctx } = this;
    const overlay = uiNode('dim', this.node, ctx.width, ctx.height);
    const g = overlay.addComponent(Graphics);
    g.fillColor = col('#1F1A12', 120);
    g.rect(-ctx.width / 2, -ctx.height / 2, ctx.width, ctx.height);
    g.fill();
    const panel = card(overlay, { w: 600, h: 520 });
    this.popup = overlay;
    text(panel, '陷入僵局', { size: 48, bold: true, color: PALETTE.brown, y: 180 });
    text(panel, '没有小羊能移动了', { size: 26, color: PALETTE.brownSoft, y: 120 });
    button(panel, {
      w: 420, h: 96, y: -20, label: '免费重排一次', size: 30,
      onTap: () => {
        ctx.audio.click();
        this.onReshuffle();
      },
    });
    button(panel, {
      w: 420, h: 96, y: -150, label: '重新开始', size: 30, primary: false,
      onTap: () => {
        ctx.audio.click();
        this.enterLevel(this.levelIndex);
      },
    });
  }

  private closePopup(): void {
    if (this.popup && this.popup.isValid) {
      this.popup.destroy();
    }
    this.popup = null;
  }

  private markDailyCleared(): void {
    const p = this.ctx.progress;
    const today = todayStr();
    const prevDate = p.data.dailyDate;
    if (prevDate !== today) {
      // 若上次是昨天，连续天数 +1；否则重置为 1
      const yesterday = this.yesterdayStr();
      p.data.dailyStreak = prevDate === yesterday ? p.data.dailyStreak + 1 : 1;
    }
    p.data.dailyDate = today;
    p.data.dailyCleared = true;
    p.save();
  }

  private yesterdayStr(): string {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private enterLevel(index: number): void {
    // 简单起见：销毁当前页重挂（复用路由）
    this.node.removeAllChildren();
    this.session = null;
    this.renderer = null;
    this.levelIndex = index;
    this.build();
  }

  onShow(): void {
    this.ctx.audio.playBgm('bgm_game');
  }
}

function drawStarG(g: Graphics, r: number): void {
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.close();
}
