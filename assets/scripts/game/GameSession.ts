import { Board, PassiveEffect } from './Board';
import { LevelDef } from './LevelData';

export type GamePhase = 'playing' | 'won' | 'failed' | 'deadlocked';

export interface GameEvents {
  onSheepMoved(id: string, collided: boolean, exited: boolean, crashX?: number, crashY?: number, crateBroken?: boolean, effects?: PassiveEffect[]): void;
  onCollision(total: number): void;
  onWin(): void;
  onFail(): void;
  onDeadlock(): void;
  onHornChanged(horns: number): void;
}

/**
 * 单局状态机：碰撞计数、羊角（生命）、撤销、失败/胜利判定。
 * 规则（来自 PRD / game_config）：
 *  - 每关预算 3 次碰撞，碰撞后“羊角”减少；归零即失败。
 *  - 激励视频每次恢复 1 羊角，每关最多 3 次视频、累计最多 6 次碰撞。
 *  - 撤销每关 1 次，不恢复碰撞次数，不召回已出栏羊。
 *  - 死锁可免费重排一次或重开。
 */
export class GameSession {
  readonly board: Board;
  readonly level: LevelDef;

  private collisions = 0;
  private horns = 3;
  private undosUsed = 0;
  private reshufflesUsed = 0;
  private videosUsed = 0;
  private snapshots: string[] = [];
  phase: GamePhase = 'playing';
  private events: GameEvents;

  constructor(level: LevelDef, events: GameEvents) {
    this.level = level;
    this.board = new Board(level);
    this.events = events;
  }

  get collisionCount(): number {
    return this.collisions;
  }

  get hornCount(): number {
    return this.horns;
  }

  get undosLeft(): number {
    return 1 - this.undosUsed;
  }

  get reshufflesLeft(): number {
    return 1 - this.reshufflesUsed;
  }

  get videosLeft(): number {
    return 3 - this.videosUsed;
  }

  /** 点击一只羊：若可动则前进，触发碰撞/出栏，并做失败/胜利/死锁判定 */
  tap(id: string): void {
    if (this.phase !== 'playing') return;
    const s = this.board.sheep(id);
    if (!s || s.exited) return;

    this.snapshots.push(this.board.snapshot());
    if (this.snapshots.length > 32) this.snapshots.shift();

    const breed = s.breed;
    const result = this.board.move(id);

    // 冬眠羊沉睡 / 稻草羊拒绝移动：不扣角、不计碰撞，只做轻提示（仍是有效点击）
    if (result.refused) {
      this.events.onSheepMoved(id, false, false, undefined, undefined, false, []);
      return;
    }

    this.events.onSheepMoved(id, result.collided, result.exited,
      result.collided ? result.x : undefined,
      result.collided ? result.y : undefined,
      result.crateBroken, result.effects);

    if (result.collided) {
      this.collisions++;
      // 铁甲羊碰撞不消耗羊角（仍计入碰撞统计）
      if (breed !== 'armor') {
        this.horns = Math.max(0, this.horns - 1);
        this.events.onCollision(this.collisions);
        if (this.horns <= 0) {
          this.phase = 'failed';
          this.events.onFail();
          return;
        }
      }
    }

    // 回声羊出栏时回复 1 点羊角（上限 3），不占用视频次数
    if (result.exited && breed === 'echo' && this.horns < 3) {
      this.horns = Math.min(3, this.horns + 1);
      this.events.onHornChanged(this.horns);
    }

    if (this.board.isCleared()) {
      this.phase = 'won';
      this.events.onWin();
      return;
    }

    if (this.board.isDeadlocked()) {
      this.phase = 'deadlocked';
      this.events.onDeadlock();
    }
  }

  /** 撤销：恢复到上一次点击前，不恢复碰撞次数 */
  undo(): boolean {
    if (this.phase === 'won' || this.phase === 'failed') return false;
    if (this.undosUsed >= 1) return false;
    const snap = this.snapshots.pop();
    if (!snap) return false;
    this.undosUsed++;
    this.board.restore(snap);
    if (this.phase === 'deadlocked') this.phase = 'playing';
    return true;
  }

  /** 死锁重排：恢复关卡定义的原始朝向（关卡保证按此方向可解） */
  reshuffle(): boolean {
    if (this.phase !== 'deadlocked') return false;
    if (this.reshufflesUsed >= 1) return false;
    this.reshufflesUsed++;
    const map = new Map<string, import('./LevelData').Direction>();
    for (const def of this.level.sheep) {
      const alive = this.board.sheep(def.id);
      if (alive && !alive.exited) map.set(def.id, def.dir);
    }
    this.board.reorient(map);
    this.phase = 'playing';
    this.events.onSheepMoved('', false, false);
    return true;
  }

  /** 消耗背包里的 1 个羊角恢复本局羊角（不占用视频次数） */
  useHorn(): boolean {
    if (this.phase !== 'failed' || this.horns >= 3) return false;
    this.horns = Math.min(3, this.horns + 1);
    this.phase = 'playing';
    this.events.onHornChanged(this.horns);
    return true;
  }

  /** 观看激励视频：恢复 1 羊角。失败时调用后回到 playing */
  watchVideo(): boolean {
    if (this.videosUsed >= 3) return false;
    this.videosUsed++;
    this.horns = Math.min(3, this.horns + 1);
    if (this.phase === 'failed') this.phase = 'playing';
    this.events.onHornChanged(this.horns);
    return true;
  }
}
