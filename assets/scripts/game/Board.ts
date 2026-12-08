import { applyTurn, Breed, Direction, DIR_VEC, LevelDef, TurnType } from './LevelData';

export interface SheepState {
  id: string;
  x: number;
  y: number;
  dir: Direction;
  exited: boolean;
  breed: Breed;
  /** 编队羊占 2 格，其余占 1 格 */
  span: number;
  group?: string;
  /** 该黄帽羊已撞碎的木箱数；撞碎后品种变 normal */
  brokenCrates: number;
  /** 冬眠羊是否仍在沉睡；唤醒后变普通羊并置 false */
  asleep: boolean;
}

/** 被动效果：某只羊移动后，其它羊被唤醒 / 推动 / 闪避 */
export interface PassiveEffect {
  kind: 'wake' | 'push' | 'dodge';
  id: string;
  x: number;
  y: number;
  /** 冬眠羊唤醒后、稻草羊被推后、胆小羊闪避后变成的品种 */
  breed?: Breed;
  asleep?: boolean;
}

export type CellKind = 'empty' | 'stone' | 'crate';

export interface MoveResult {
  x: number;
  y: number;
  /** trace 内部返回的新朝向；move 对外返回时不含 */
  dir?: Direction;
  collided: boolean;
  exited: boolean;
  steps: number;
  crateMoved?: boolean;
  crateBroken?: boolean;
  /** 冬眠羊沉睡 / 稻草羊不会自己走：点击不产生移动 */
  refused?: boolean;
  /** 本次移动触发的被动效果（唤醒 / 推稻草羊 / 胆小羊闪避） */
  effects?: PassiveEffect[];
}

const KEY = (x: number, y: number): string => `${x},${y}`;

/**
 * 棋盘模型：纯逻辑层。
 * 坐标 x 向右、y 向下，原点左上。支持障碍、木箱、转向格、编队同步移动。
 */
export class Board {
  readonly width: number;
  readonly height: number;
  private grid: CellKind[][];
  private turns = new Map<string, TurnType>();
  private sheepMap = new Map<string, SheepState>();

  constructor(def: LevelDef) {
    this.width = def.width;
    this.height = def.height;
    this.grid = Array.from({ length: this.height }, () => Array<CellKind>(this.width).fill('empty'));
    for (const o of def.obstacles) {
      if (this.inBounds(o.x, o.y)) {
        this.grid[o.y][o.x] = o.type === 'crate' ? 'crate' : 'stone';
      }
    }
    for (const t of def.turns ?? []) {
      if (this.inBounds(t.x, t.y)) this.turns.set(KEY(t.x, t.y), t.turn);
    }
    for (const s of def.sheep) {
      this.sheepMap.set(s.id, {
        id: s.id, x: s.x, y: s.y, dir: s.dir, exited: false,
        breed: s.breed ?? 'normal', span: s.span ?? (s.breed === 'formation' ? 2 : 1),
        group: s.group, brokenCrates: 0,
        asleep: s.breed === 'sleeper',
      });
    }
  }

  private inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  sheep(id: string): SheepState | undefined {
    return this.sheepMap.get(id);
  }

  allSheep(): SheepState[] {
    // 不用展开语法：微信小游戏构建会把它编译成 [].concat(iterator)
    return Array.from(this.sheepMap.values());
  }

  aliveSheep(): SheepState[] {
    return Array.from(this.sheepMap.values()).filter((s) => !s.exited);
  }

  exitedCount(): number {
    let n = 0;
    this.sheepMap.forEach((s) => { if (s.exited) n++; });
    return n;
  }

  isCleared(): boolean {
    return this.exitedCount() === this.sheepMap.size;
  }

  obstacleAt(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const c = this.grid[y][x];
    return c === 'stone' || c === 'crate';
  }

  crateAt(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.grid[y][x] === 'crate';
  }

  turnAt(x: number, y: number): TurnType | undefined {
    return this.turns.get(KEY(x, y));
  }

  /** 羊占用的所有格子：编队羊占 2 格，横向朝上/下时并排两列，朝左/右时并排两行 */
  occupiedCells(s: SheepState): Array<{ x: number; y: number }> {
    if (s.span <= 1) return [{ x: s.x, y: s.y }];
    if (s.dir === 'up' || s.dir === 'down') return [{ x: s.x, y: s.y }, { x: s.x + 1, y: s.y }];
    return [{ x: s.x, y: s.y }, { x: s.x, y: s.y + 1 }];
  }

  sheepAt(x: number, y: number): SheepState | undefined {
    if (!this.inBounds(x, y)) return undefined;
    for (const s of this.sheepMap.values()) {
      if (s.exited) continue;
      if (this.occupiedCells(s).some((c) => c.x === x && c.y === y)) return s;
    }
    return undefined;
  }

  private groupOf(s: SheepState): SheepState[] {
    if (!s.group) return [s];
    return this.aliveSheep().filter((t) => t.group === s.group);
  }

  /** 单只羊的模拟移动，不修改棋盘；返回路径结果与木箱新位置 */
  private trace(s: SheepState, ignoreIds: Set<string>): MoveResult & {
    crateTo?: { from: string; toX: number; toY: number };
    path?: Array<{ x: number; y: number }>;
    pushStraw?: { id: string; toX: number; toY: number; exited?: boolean };
  } {
    const start = { x: s.x, y: s.y, dir: s.dir };
    const path: Array<{ x: number; y: number }> = [{ x: s.x, y: s.y }];
    let cx = s.x;
    let cy = s.y;
    let dir = s.dir;
    let steps = 0;
    let collided = false;
    let exited = false;
    let crateTo: { from: string; toX: number; toY: number } | undefined;
    let pushStraw: { id: string; toX: number; toY: number; exited?: boolean } | undefined;
    const v0 = DIR_VEC[s.dir];

    // 冬眠羊沉睡时、稻草羊永远：点击不会产生移动
    if ((s.breed === 'sleeper' && s.asleep) || s.breed === 'straw') {
      return { x: s.x, y: s.y, dir, collided: false, exited: false, steps: 0, refused: true, path };
    }

    // 编队羊占 2 格整体同步移动：前方两格都畅通才前进，任一被挡即整体停下
    if (s.span > 1) {
      const cells = this.occupiedCells(s);
      let steps = 0;
      let collided = false;
      for (;;) {
        const fronts = cells.map((c) => ({ x: c.x + v0.dx * (steps + 1), y: c.y + v0.dy * (steps + 1) }));
        if (fronts.every((f) => !this.inBounds(f.x, f.y))) break;
        if (fronts.some((f) => !this.inBounds(f.x, f.y))) { collided = true; break; }
        let stop = false;
        for (const f of fronts) {
          const cell = this.grid[f.y][f.x];
          if (cell === 'stone' || cell === 'crate') { stop = true; break; }
          if (this.aliveSheep().some((t) => !ignoreIds.has(t.id)
            && this.occupiedCells(t).some((c) => c.x === f.x && c.y === f.y))) { stop = true; break; }
        }
        if (stop) { collided = true; break; }
        steps++;
      }
      s.x = start.x;
      s.y = start.y;
      s.dir = start.dir;
      return {
        x: start.x + v0.dx * steps, y: start.y + v0.dy * steps, dir,
        collided, exited: !collided, steps, path,
      };
    }

    const visited = new Set<string>();
    // 急停羊每次点击最多前进 2 格后停下；其余羊一路冲到边界
    const maxSteps = s.breed === 'stopper' ? 2 : Infinity;
    let jumped = false; // 弹跳羊每次点击最多越过 1 只挡路羊

    for (;;) {
      if (steps >= maxSteps) break; // 急停羊：走满 2 格停下（未出栏）
      const sig = `${cx},${cy},${dir}`;
      if (visited.has(sig)) { collided = true; break; }
      visited.add(sig);
      const v = DIR_VEC[dir];
      const nx = cx + v.dx;
      const ny = cy + v.dy;
      if (!this.inBounds(nx, ny)) { exited = true; break; }
      const cell = this.grid[ny][nx];
      if (cell === 'stone') { collided = true; break; }
      if (cell === 'crate') {
        // 黄帽羊撞碎后停下；清扫羊撞碎后继续冲；每只最多破 1 箱，破箱后变普通羊
        const canBreak = (s.breed === 'pusher' || s.breed === 'cleaner') && s.brokenCrates < 1;
        if (!canBreak) { collided = true; break; }
        crateTo = { from: KEY(nx, ny), toX: nx, toY: ny };
        if (s.breed === 'cleaner') { cx = nx; cy = ny; steps++; path.push({ x: cx, y: cy }); continue; }
        break; // 黄帽羊停在撞击点
      }
      const blocker = this.aliveSheep().find((t) => !ignoreIds.has(t.id)
        && this.occupiedCells(t).some((c) => c.x === nx && c.y === ny));
      if (blocker) {
        // 稻草羊不会自己走，只能被别的羊撞着推：推动它 1 格（落点须畅通），撞击视为有效动作不扣角
        if (blocker.breed === 'straw' && blocker.span === 1) {
          const tx = blocker.x + v.dx;
          const ty = blocker.y + v.dy;
          // 推出边界：稻草羊出栏
          if (!this.inBounds(tx, ty)) {
            pushStraw = { id: blocker.id, toX: tx, toY: ty, exited: true };
            break;
          }
          const pushBlocked = this.grid[ty][tx] === 'stone' || this.grid[ty][tx] === 'crate'
            || this.aliveSheep().some((t) => t.id !== blocker.id && !ignoreIds.has(t.id)
              && this.occupiedCells(t).some((c) => c.x === tx && c.y === ty));
          if (!pushBlocked) {
            pushStraw = { id: blocker.id, toX: tx, toY: ty };
            break; // 推动者停在稻草羊原格前一格
          }
          collided = true; break; // 稻草羊前方堵死，推不动
        }
        // 弹跳羊：越过前方第 1 只挡路羊（落点须畅通），限 1 次
        if (s.breed === 'jumper' && !jumped) {
          const bx = nx + v.dx;
          const by = ny + v.dy;
          const blockedThere = this.grid[by]?.[bx] === 'stone' || this.grid[by]?.[bx] === 'crate'
            || this.aliveSheep().some((t) => !ignoreIds.has(t.id)
              && this.occupiedCells(t).some((c) => c.x === bx && c.y === by));
          if (this.inBounds(bx, by) && !blockedThere) {
            jumped = true;
            cx = bx; cy = by; steps += 2;
            path.push({ x: cx, y: cy });
            const jumpTurn = this.turns.get(KEY(cx, cy));
            if (jumpTurn) dir = applyTurn(dir, jumpTurn);
            continue;
          }
        }
        collided = true; break;
      }
      cx = nx;
      cy = ny;
      steps++;
      path.push({ x: cx, y: cy });
      const turn = this.turns.get(KEY(cx, cy));
      if (turn) dir = applyTurn(dir, turn);
    }

    s.x = start.x;
    s.y = start.y;
    s.dir = start.dir;
    return { x: cx, y: cy, dir, collided, exited, steps, crateMoved: !!crateTo, crateTo, path, pushStraw };
  }

  /** 让指定羊（或整支编队）移动 */
  move(id: string): MoveResult {
    const s = this.sheepMap.get(id);
    if (!s || s.exited) return { x: s?.x ?? -1, y: s?.y ?? -1, collided: false, exited: false, steps: 0 };
    const members = this.groupOf(s);
    const ignore = new Set(members.map((m) => m.id));
    const traces = members.map((m) => ({ sheep: m, result: this.trace(m, ignore) }));

    // 冬眠羊沉睡 / 稻草羊：拒绝移动，不消耗任何东西
    if (traces.some((t) => t.result.refused)) {
      const own = traces.find((t) => t.sheep.id === id)!.result;
      return { x: own.x, y: own.y, collided: false, exited: false, steps: 0, refused: true };
    }

    // 稻草羊被推：先执行推动，撞击者停在原地（不扣角）
    const push = traces.map((t) => t.result.pushStraw).find(Boolean);
    if (push) {
      const straw = this.sheepMap.get(push.id);
      if (straw) {
        if (push.exited) straw.exited = true;
        else { straw.x = push.toX; straw.y = push.toY; }
      }
      const pusherTrace = traces.find((t) => t.result.pushStraw)!.result;
      const effects: PassiveEffect[] = [{ kind: 'push', id: push.id, x: push.toX, y: push.toY }];
      // 推动后同样触发被动（唤醒 / 闪避），路径为推动者走过的格子
      this.applyPassives(id, pusherTrace.path ?? [], effects);
      return {
        x: s.x, y: s.y, collided: false, exited: false, steps: 0, effects,
      };
    }

    if (traces.some((t) => t.result.collided)) {
      // 返回碰撞点（障碍物前最后一格），让动画能冲到障碍前再回弹；
      // 逻辑上羊不移动，仍停在原格。
      const crash = traces.find((t) => t.result.collided)!.result;
      return { x: crash.x, y: crash.y, collided: true, exited: false, steps: 0 };
    }

    let crateMoved = false;
    let crateBroken = false;
    for (const t of traces) {
      const r = t.result;
      if (r.crateTo) {
        const [fx, fy] = r.crateTo.from.split(',').map(Number);
        this.grid[fy][fx] = 'empty';
        if (r.crateTo.toX === fx && r.crateTo.toY === fy) {
          crateBroken = true; // 撞碎：木箱消失，羊不前进
          t.sheep.brokenCrates++;
          // 黄帽羊撞碎木箱后变为普通小羊，之后遇到木箱一律被挡
          t.sheep.breed = 'normal';
        } else {
          this.grid[r.crateTo.toY][r.crateTo.toX] = 'crate';
          crateMoved = true;
        }
      }
      t.sheep.x = r.x;
      t.sheep.y = r.y;
      t.sheep.dir = r.dir;
      if (r.exited) t.sheep.exited = true;
    }
    const own = traces.find((t) => t.sheep.id === id)!.result;

    // 移动成功后触发被动：唤醒冬眠羊、胆小羊闪避
    const effects: PassiveEffect[] = [];
    const moverPath = own.path ?? traces.flatMap((t) => t.result.path ?? []);
    this.applyPassives(id, moverPath, effects);

    return {
      x: own.x, y: own.y, collided: false, exited: own.exited,
      steps: own.steps, crateMoved, crateBroken, effects,
    };
  }

  /**
   * 被动效果：某只羊走过的格子影响其它羊。
   * - 冬眠羊：路径经过其四邻格（含自身格）即唤醒，之后按普通羊行动。
   * - 胆小羊：路径经过其四邻格时，朝远离该格的方向躲 1 格，无路可躲不动。
   * 被唤醒 / 闪避的羊不再连锁触发下一次被动，避免死循环。
   */
  private applyPassives(moverId: string, path: Array<{ x: number; y: number }>, effects: PassiveEffect[]): void {
    if (!path.length) return;
    for (const other of this.aliveSheep()) {
      if (other.id === moverId) continue;
      // 判定：路径中是否有一格与它四邻相邻（或就是它所在格）
      const near = path.find((p) => Math.abs(p.x - other.x) + Math.abs(p.y - other.y) <= 1);
      if (!near) continue;
      if (other.breed === 'sleeper' && other.asleep) {
        other.asleep = false; // 保持 breed=sleeper，只是唤醒；trace 中按 asleep=false 当普通羊处理
        effects.push({ kind: 'wake', id: other.id, x: other.x, y: other.y, asleep: false });
      } else if (other.breed === 'timid') {
        let dx = other.x - near.x;
        let dy = other.y - near.y;
        if (dx === 0 && dy === 0) continue;
        // 只沿一个轴躲（取距离更大的轴，平局取 x）
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
        const tx = other.x + dx;
        const ty = other.y + dy;
        const blocked = !this.inBounds(tx, ty)
          || this.grid[ty]?.[tx] === 'stone' || this.grid[ty]?.[tx] === 'crate'
          || this.aliveSheep().some((t) => t.id !== other.id
            && this.occupiedCells(t).some((c) => c.x === tx && c.y === ty));
        if (!blocked) {
          other.x = tx;
          other.y = ty;
          effects.push({ kind: 'dodge', id: other.id, x: tx, y: ty });
        }
      }
    }
  }

  /** 快照：羊状态 + 木箱位置 */
  snapshot(): string {
    const sheep = this.allSheep()
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((s) => `${s.id}:${s.x},${s.y},${s.dir},${s.exited ? 1 : 0},${s.breed},${s.span},${s.group ?? ''},${s.brokenCrates},${s.asleep ? 1 : 0}`)
      .join('|');
    const crates: string[] = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.grid[y][x] === 'crate') crates.push(`${x},${y}`);
      }
    }
    return `${sheep}#${crates.join(';')}`;
  }

  restore(snap: string): void {
    const [sheepPart, cratePart = ''] = snap.split('#');
    const crates = new Set(cratePart ? cratePart.split(';') : []);
    this.sheepMap.clear();
    for (const p of sheepPart.split('|')) {
      if (!p) continue;
      const [id, pos, dir, ex, breed, span, group, broken, asleep] = p.split(':');
      const [x, y] = pos.split(',').map(Number);
      this.sheepMap.set(id, {
        id, x, y, dir: dir as Direction, exited: ex === '1',
        breed: (breed as Breed) || 'normal',
        span: Number(span || 1) || 1, group: group || undefined,
        brokenCrates: Number(broken || 0) || 0,
        asleep: asleep === '1',
      });
    }
    this.grid = Array.from({ length: this.height }, () => Array<CellKind>(this.width).fill('empty'));
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (crates.has(KEY(x, y))) this.grid[y][x] = 'crate';
      }
    }
  }

  /** 单只羊沿方向到边界的整条路径是否畅通（考虑石头/木箱/其他羊） */
  canExit(s: SheepState): boolean {
    // 稻草羊不会自己走、沉睡冬眠羊未醒：自身无法出栏，交给其它羊驱动，不算死锁源
    if (s.breed === 'straw' || (s.breed === 'sleeper' && s.asleep)) return false;
    // 路径含转向格时方向会变化，精确判定较复杂；保守返回 true，不误判死锁
    if (this.turns.size > 0) return true;
    const v = DIR_VEC[s.dir];
    const alive = this.aliveSheep();

    // 编队羊：两格并排同步前进，任一格路径被挡即不可出栏
    if (s.span > 1) {
      const cells = this.occupiedCells(s);
      let step = 1;
      for (;;) {
        const fronts = cells.map((c) => ({ x: c.x + v.dx * step, y: c.y + v.dy * step }));
        if (fronts.every((f) => !this.inBounds(f.x, f.y))) return true;
        if (fronts.some((f) => !this.inBounds(f.x, f.y))) return false;
        for (const f of fronts) {
          const cell = this.grid[f.y][f.x];
          if (cell === 'stone' || cell === 'crate') return false;
          if (alive.some((t) => t.id !== s.id
            && this.occupiedCells(t).some((c) => c.x === f.x && c.y === f.y))) return false;
        }
        step++;
      }
    }

    let cx = s.x + v.dx;
    let cy = s.y + v.dy;
    let jumped = false;
    let broke = s.brokenCrates;
    for (;;) {
      if (!this.inBounds(cx, cy)) return true;
      const cell = this.grid[cy][cx];
      if (cell === 'stone') return false;
      if (cell === 'crate') {
        // 黄帽羊/清扫羊最多破 1 箱；清扫羊破箱后继续，黄帽羊破箱即停
        if ((s.breed === 'pusher' || s.breed === 'cleaner') && broke < 1) {
          if (s.breed === 'pusher') return true; // 破箱后停下，但要能走到箱中
          broke++;
          cx += v.dx; cy += v.dy;
          continue;
        }
        return false;
      }
      const blocked = alive.some((t) => t.id !== s.id
        && this.occupiedCells(t).some((c) => c.x === cx && c.y === cy));
      if (blocked) {
        // 弹跳羊可越过 1 只挡路羊（落点畅通）
        if (s.breed === 'jumper' && !jumped) {
          const bx = cx + v.dx, by = cy + v.dy;
          const landBlocked = !this.inBounds(bx, by)
            || this.grid[by][bx] !== 'empty'
            || alive.some((t) => t.id !== s.id
              && this.occupiedCells(t).some((c) => c.x === bx && c.y === by));
          if (!landBlocked) { jumped = true; cx = bx; cy = by; continue; }
        }
        return false;
      }
      cx += v.dx;
      cy += v.dy;
    }
  }

  /** 死锁：所有在场羊的完整出栏路径都被挡住（不再只看紧邻一格） */
  isDeadlocked(): boolean {
    const alive = this.aliveSheep();
    if (alive.length === 0) return false;
    return alive.every((s) => !this.canExit(s));
  }

  /** 当前是否存在至少一只可出栏的羊 */
  hasMovableSheep(): boolean {
    return this.aliveSheep().some((s) => this.canExit(s));
  }

  reorient(dirMap: Map<string, Direction>): void {
    this.sheepMap.forEach((s) => {
      const d = dirMap.get(s.id);
      if (d) s.dir = d;
    });
  }
}
