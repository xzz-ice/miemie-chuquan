// 逆序构造主线关卡生成器（2026-12-08 被动三件套版，110 关）
// 铁律：
// - 石头已删除，只有木箱；1-4 关无黄帽羊、无木箱、无编队羊。
// - 5 关起：黄帽羊，木箱在其前进方向路径 2-4 格，破箱后变普通羊，每只最多 1 箱。
// - 30/40/45/50/55/60/70 关起：编队 / 急停 / 倒退 / 弹跳 / 清扫 / 铁甲 / 回声。
// - 80/90/100 关起：冬眠羊 / 稻草羊 / 胆小羊（被动三件套）。
// - 朝向均匀（差 <= 2）；每关必须可解；转向预留 100 关后（本生成器不放转向格）。
// 精确校验器与运行时 Board.ts 规则一致：含唤醒 / 推稻草羊 / 胆小羊闪避。
import fs from 'node:fs';
import path from 'node:path';

const DIR_VEC = {
  up: { dx: 0, dy: -1 }, right: { dx: 1, dy: 0 }, down: { dx: 0, dy: 1 }, left: { dx: -1, dy: 0 },
};
const DIRS = ['up', 'right', 'down', 'left'];
const KEY = (x, y) => `${x},${y}`;
const inB = (x, y, w, h) => x >= 0 && y >= 0 && x < w && y < h;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cellsOf(s) {
  if ((s.span || 1) <= 1) return [{ x: s.x, y: s.y }];
  if (s.dir === 'up' || s.dir === 'down') return [{ x: s.x, y: s.y }, { x: s.x + 1, y: s.y }];
  return [{ x: s.x, y: s.y }, { x: s.x, y: s.y + 1 }];
}

function pathCells(width, height, x, y, dir, blocked) {
  const { dx, dy } = DIR_VEC[dir];
  const cells = [];
  let cx = x + dx, cy = y + dy;
  while (inB(cx, cy, width, height)) {
    if (blocked.has(KEY(cx, cy))) return null;
    cells.push({ x: cx, y: cy });
    cx += dx; cy += dy;
  }
  return cells;
}

function sheepAt(state, x, y, ignore) {
  for (const s of state.sheep.values()) {
    if (s.exited || (ignore && ignore.has(s.id))) continue;
    if (cellsOf(s).some((c) => c.x === x && c.y === y)) return s;
  }
  return undefined;
}

// 与 Board.trace 一致的移动模拟：返回路径、碰撞、推动稻草羊信息；会修改 crates / sheep.breed / broken
function trace(state, t, ignore) {
  const v0 = DIR_VEC[t.dir];
  const start = { x: t.x, y: t.y, dir: t.dir };
  const path = [{ x: t.x, y: t.y }];

  if ((t.breed === 'sleeper' && t.asleep) || t.breed === 'straw') {
    return { refused: true, path };
  }

  if ((t.span || 1) > 1) {
    const cells = cellsOf(t);
    let steps = 0;
    for (;;) {
      const fronts = cells.map((c) => ({ x: c.x + v0.dx * (steps + 1), y: c.y + v0.dy * (steps + 1) }));
      if (fronts.every((f) => !inB(f.x, f.y, state.W, state.H))) break;
      if (fronts.some((f) => !inB(f.x, f.y, state.W, state.H))) return { collided: true, path };
      let stop = false;
      for (const f of fronts) {
        if (state.crates.has(KEY(f.x, f.y))) { stop = true; break; }
        if (sheepAt(state, f.x, f.y, ignore)) { stop = true; break; }
      }
      if (stop) return { collided: true, path };
      steps++;
      path.push({ x: start.x + v0.dx * steps, y: start.y + v0.dy * steps });
    }
    return { x: start.x + v0.dx * steps, y: start.y + v0.dy * steps, exited: true, steps, path };
  }

  let cx = t.x, cy = t.y, steps = 0, exited = false, jumped = false;
  let pushStraw;
  const maxSteps = t.breed === 'stopper' ? 2 : Infinity;
  for (;;) {
    if (steps >= maxSteps) break;
    const v = DIR_VEC[t.dir];
    const nx = cx + v.dx, ny = cy + v.dy;
    if (!inB(nx, ny, state.W, state.H)) { exited = true; break; }
    const k = KEY(nx, ny);
    if (state.crates.has(k)) {
      const canBreak = (t.breed === 'pusher' || t.breed === 'cleaner') && (t.broken || 0) < 1;
      if (!canBreak) return { collided: true, path };
      state.crates.delete(k);
      t.broken = (t.broken || 0) + 1;
      const keepGoing = t.breed === 'cleaner';
      t.breed = 'normal';
      if (keepGoing) { cx = nx; cy = ny; steps++; path.push({ x: cx, y: cy }); continue; }
      break;
    }
    const blocker = sheepAt(state, nx, ny, ignore);
    if (blocker) {
      if (blocker.breed === 'straw') {
        const tx = blocker.x + v.dx, ty = blocker.y + v.dy;
        if (!inB(tx, ty, state.W, state.H)) {
          pushStraw = { id: blocker.id, toX: tx, toY: ty, exited: true };
          break;
        }
        const pushBlocked = state.crates.has(KEY(tx, ty))
          || !!sheepAt(state, tx, ty, new Set([blocker.id, ...(ignore || [])]));
        if (!pushBlocked) {
          pushStraw = { id: blocker.id, toX: tx, toY: ty };
          break;
        }
        return { collided: true, path };
      }
      if (t.breed === 'jumper' && !jumped) {
        const bx = nx + v.dx, by = ny + v.dy;
        if (inB(bx, by, state.W, state.H) && !state.crates.has(KEY(bx, by)) && !sheepAt(state, bx, by, ignore)) {
          jumped = true; cx = bx; cy = by; steps += 2; path.push({ x: cx, y: cy }); continue;
        }
      }
      return { collided: true, path };
    }
    cx = nx; cy = ny; steps++;
    path.push({ x: cx, y: cy });
  }
  return { x: cx, y: cy, exited, steps, path, pushStraw };
}

// 与 Board.applyPassives 一致：路径经过四邻 -> 唤醒冬眠羊 / 胆小羊闪避（不连锁）
function applyPassives(state, moverId, path) {
  if (!path.length) return;
  for (const other of state.sheep.values()) {
    if (other.exited || other.id === moverId) continue;
    const near = path.find((p) => Math.abs(p.x - other.x) + Math.abs(p.y - other.y) <= 1);
    if (!near) continue;
    if (other.breed === 'sleeper' && other.asleep) {
      other.asleep = false;
    } else if (other.breed === 'timid') {
      let dx = other.x - near.x, dy = other.y - near.y;
      if (dx === 0 && dy === 0) continue;
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
      const tx = other.x + dx, ty = other.y + dy;
      const blocked = !inB(tx, ty, state.W, state.H)
        || state.crates.has(KEY(tx, ty))
        || !!sheepAt(state, tx, ty, new Set([other.id]));
      if (!blocked) { other.x = tx; other.y = ty; }
    }
  }
}

function simulateClick(state, id) {
  const t = state.sheep.get(id);
  if (!t || t.exited) return;
  const ignore = new Set([id]);
  const r = trace(state, t, ignore);
  if (r.refused) return; // 冬眠沉睡 / 稻草羊：点击无效
  if (r.pushStraw) {
    const straw = state.sheep.get(r.pushStraw.id);
    if (straw) {
      if (r.pushStraw.exited) straw.exited = true;
      else { straw.x = r.pushStraw.toX; straw.y = r.pushStraw.toY; }
    }
    applyPassives(state, id, r.path || []);
    return;
  }
  if (r.collided) return; // 碰撞：逻辑上不动
  // 与运行时 Board 一致：破箱/普通移动后朝向保持 start.dir，trace 不改朝向
  t.x = r.x; t.y = r.y;
  if (r.exited) t.exited = true;
  applyPassives(state, id, r.path || []);
}

function validateSolution(sheepDefs, crateDefs, width, height, solution) {
  const state = {
    W: width, H: height,
    sheep: new Map(sheepDefs.map((d) => [d.id, {
      ...d, span: d.span ?? (d.breed === 'formation' ? 2 : 1),
      exited: false, broken: 0, asleep: d.breed === 'sleeper',
    }])),
    crates: new Set(crateDefs.map((c) => KEY(c.x, c.y))),
  };
  for (const id of solution) simulateClick(state, id);
  const allOut = Array.from(state.sheep.values()).every((s) => s.exited);
  return allOut && state.crates.size === 0;
}

// 近距(曼哈顿<=2)羊对中同向比例；越低表示"挨得近的羊方向越分散"，越不容易太简单
function nearSameDirRatio(sheepArr) {
  let total = 0, same = 0;
  for (let i = 0; i < sheepArr.length; i++) {
    const a = sheepArr[i], ac = cellsOf(a);
    for (let j = i + 1; j < sheepArr.length; j++) {
      const b = sheepArr[j], bc = cellsOf(b);
      let md = Infinity;
      for (const ca of ac) for (const cb of bc) md = Math.min(md, Math.abs(ca.x - cb.x) + Math.abs(ca.y - cb.y));
      if (md <= 2) { total++; if (a.dir === b.dir) same++; }
    }
  }
  return total ? same / total : 0;
}

// 初始即可直达边界出栏的羊比例（不撞箱、不撞羊）——过高说明太简单
function freeMoveRatio(sheepArr, crateDefs, width, height) {
  const blocked = new Set(crateDefs.map((c) => KEY(c.x, c.y)));
  sheepArr.forEach((s) => cellsOf(s).forEach((c) => blocked.add(KEY(c.x, c.y))));
  let free = 0;
  for (const s of sheepArr) {
    const own = cellsOf(s);
    const ownKeys = new Set(own.map((c) => KEY(c.x, c.y)));
    const v = DIR_VEC[s.dir];
    let ok = true;
    for (const c of own) {
      let cx = c.x + v.dx, cy = c.y + v.dy;
      while (inB(cx, cy, width, height)) {
        if (blocked.has(KEY(cx, cy)) && !ownKeys.has(KEY(cx, cy))) { ok = false; break; }
        cx += v.dx; cy += v.dy;
      }
      if (!ok) break;
    }
    if (ok) free++;
  }
  return sheepArr.length ? free / sheepArr.length : 0;
}

// 品种分配：普通羊占比递减；已解锁品种逐关增加，不必每关含全部品种
function breedPlan(n, count, rand) {
  const plan = [];
  const must = [];
  if (n >= 5) must.push('pusher');
  if (n >= 30) must.push('formation');
  const pool = [];
  if (n >= 40) pool.push('stopper');
  if (n >= 45) pool.push('reverser');
  if (n >= 50) pool.push('jumper');
  if (n >= 55) pool.push('cleaner');
  if (n >= 60) pool.push('armor');
  if (n >= 70) pool.push('echo');
  // 注意：sleeper/straw/timid 不进 pool——它们由 generateLevel 的专用构造独立投放，
  // 每关最多各 1 只，保证解序可控（随机投放会导致无法唤醒/无推羊而不可解）。
  // 普通羊占比递减
  const normalRatio = Math.max(0.22, 0.9 - (n - 1) * 0.0064);
  const normalTarget = Math.min(Math.round(count * normalRatio), count - must.length);
  for (let i = 0; i < normalTarget; i++) plan.push('normal');
  plan.push(...must);
  let idx = 0;
  while (plan.length < count) {
    plan.push(pool.length ? pool[idx % pool.length] : 'normal');
    idx++;
  }
  for (let i = plan.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [plan[i], plan[j]] = [plan[j], plan[i]];
  }
  return plan;
}

export function generateLevel(seed, cfg) {
  const { width, height, sheepCount, difficulty = 30, levelNo = 1 } = cfg;
  const rand = rng(seed);
  // 被动三件套：按解锁关卡独立决定是否投放（每关最多各 1 只，受控构造保证可解）
  // 解锁关及之后每隔若干关强制投放，保证一定有新羊出现；其余关卡按概率投放
  const wantStraw = levelNo >= 90 && ((levelNo - 90) % 3 === 0 || rand() < 0.35);
  const wantSleeper = levelNo >= 80 && ((levelNo - 80) % 3 === 0 || rand() < 0.35);
  const wantTimid = levelNo >= 100 && ((levelNo - 100) % 2 === 0 || rand() < 0.35);
  const passiveCount = (wantStraw ? 2 : 0) + (wantSleeper ? 2 : 0) + (wantTimid ? 1 : 0);
  const plan = breedPlan(levelNo, sheepCount - passiveCount, rand);
  const sheep = [], crates = [], occupied = new Set();

  // 1) 黄帽羊 + 木箱（木箱在其前进方向路径上，距离 2-4 格）
  let pusher = null, crateDist = 0;
  if (plan.includes('pusher')) {
    for (let attempt = 0; attempt < 600 && !pusher; attempt++) {
      const dir = DIRS[Math.floor(rand() * 4)];
      const { dx, dy } = DIR_VEC[dir];
      const x = 1 + Math.floor(rand() * (width - 2));
      const y = 1 + Math.floor(rand() * (height - 2));
      let space = 0, cx = x + dx, cy = y + dy;
      while (inB(cx, cy, width, height)) { space++; cx += dx; cy += dy; }
      if (space < 4) continue;
      const maxDist = Math.min(4, space - 1);
      const d = 2 + Math.floor(rand() * (maxDist - 1));
      pusher = { x, y, dir, d };
    }
    if (!pusher) return null;
    sheep.push({ id: 'd0', x: pusher.x, y: pusher.y, dir: pusher.dir, breed: 'pusher' });
    occupied.add(KEY(pusher.x, pusher.y));
    const { dx: px, dy: py } = DIR_VEC[pusher.dir];
    const bx = pusher.x + px * pusher.d, by = pusher.y + py * pusher.d;
    if (!inB(bx, by, width, height)) return null;
    crates.push({ x: bx, y: by, type: 'crate' });
    occupied.add(KEY(bx, by));
    crateDist = pusher.d;
  }

  // 2) 编队羊：占 2 格整体，优先路径长的位置
  if (plan.includes('formation')) {
    const candidates = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        for (const dir of DIRS) {
          const cells = cellsOf({ x, y, dir, span: 2 });
          if (cells.some((c) => !inB(c.x, c.y, width, height))) continue;
          if (cells.some((c) => occupied.has(KEY(c.x, c.y)))) continue;
          if (!pathCells(width, height, x, y, dir, occupied)) continue;
          if (!pathCells(width, height, cells[1].x, cells[1].y, dir, occupied)) continue;
          candidates.push({ x, y, dir });
        }
      }
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => (
      pathCells(width, height, b.x, b.y, b.dir, occupied).length
      - pathCells(width, height, a.x, a.y, a.dir, occupied).length
    ));
    const pick = candidates[Math.floor(rand() * Math.min(8, candidates.length))];
    sheep.push({ id: 'f0', x: pick.x, y: pick.y, dir: pick.dir, breed: 'formation', span: 2 });
    cellsOf({ x: pick.x, y: pick.y, dir: pick.dir, span: 2 }).forEach((c) => occupied.add(KEY(c.x, c.y)));
  }

  // 3) 被动三件套：受控构造，保证可解
  // 关键：这些羊与其辅助羊的必经路径必须保持畅通，禁止其它羊占用(criticalPaths)
  const criticalPaths = new Set();
  const addPath = (x, y, dir) => {
    const p = pathCells(width, height, x, y, dir, new Set());
    if (p) p.forEach((c) => criticalPaths.add(KEY(c.x, c.y)));
  };

  // 稻草羊：推羊在稻草羊正后方，稻草羊前方一路到边界畅通(推羊撞它->一路推出界)
  if (wantStraw) {
    let built = false;
    for (let attempt = 0; attempt < 500 && !built; attempt++) {
      const dir = DIRS[Math.floor(rand() * 4)];
      const { dx, dy } = DIR_VEC[dir];
      for (let y = 1; y < height - 1 && !built; y++) {
        for (let x = 1; x < width - 1 && !built; x++) {
          const sx = x, sy = y;
          const px = sx - dx, py = sy - dy; // 推羊位置
          if (!inB(px, py, width, height)) continue;
          if (occupied.has(KEY(sx, sy)) || occupied.has(KEY(px, py))) continue;
          // 稻草羊前进方向到边界全空(无箱无羊)
          const scPath = pathCells(width, height, sx, sy, dir, occupied);
          if (!scPath) continue;
          sheep.push({ id: 'w0', x: sx, y: sy, dir, breed: 'straw' });
          sheep.push({ id: 'p1', x: px, y: py, dir, breed: 'normal' });
          occupied.add(KEY(sx, sy)); occupied.add(KEY(px, py));
          // 稻草羊推进路径 + 推羊起点到稻草羊:全部保留
          addPath(sx, sy, dir);
          criticalPaths.add(KEY(px, py));
          built = true;
        }
      }
    }
    if (!built) return null;
  }

  // 冬眠羊：放一只唤醒羊在其紧邻格，唤醒羊先点(起点即与冬眠羊相邻->立刻唤醒)；冬眠羊出栏路径保留
  if (wantSleeper) {
    let built = false;
    for (let attempt = 0; attempt < 500 && !built; attempt++) {
      const dir = DIRS[Math.floor(rand() * 4)];
      const x = 1 + Math.floor(rand() * (width - 2));
      const y = 1 + Math.floor(rand() * (height - 2));
      if (occupied.has(KEY(x, y))) continue;
      if (!pathCells(width, height, x, y, dir, occupied)) continue;
      // 找一个相邻格作为唤醒羊起点(该格与冬眠羊四邻相邻)
      const perp = DIRS[(DIRS.indexOf(dir) + 1) % 4];
      const { dx: pdx, dy: pdy } = DIR_VEC[perp];
      const wx = x + pdx, wy = y + pdy;
      if (!inB(wx, wy, width, height) || occupied.has(KEY(wx, wy))) continue;
      if (!pathCells(width, height, wx, wy, perp, occupied)) continue;
      sheep.push({ id: 'h0', x, y, dir, breed: 'sleeper' });
      occupied.add(KEY(x, y));
      sheep.push({ id: 'k0', x: wx, y: wy, dir: perp, breed: 'normal' });
      occupied.add(KEY(wx, wy));
      addPath(x, y, dir);   // 冬眠羊唤醒后的出栏路径
      addPath(wx, wy, perp); // 唤醒羊冲出路径
      built = true;
    }
    if (!built) return null;
  }

  // 胆小羊：最先点击(无人移动,不闪避),路径保留
  if (wantTimid) {
    let built = false;
    for (let attempt = 0; attempt < 500 && !built; attempt++) {
      const dir = DIRS[Math.floor(rand() * 4)];
      const x = 1 + Math.floor(rand() * (width - 2));
      const y = 1 + Math.floor(rand() * (height - 2));
      if (occupied.has(KEY(x, y))) continue;
      if (!pathCells(width, height, x, y, dir, occupied)) continue;
      sheep.push({ id: 't0', x, y, dir, breed: 'timid' });
      occupied.add(KEY(x, y));
      addPath(x, y, dir);
      built = true;
    }
    if (!built) return null;
  }

  // 4) 其余羊按方向均匀逆序放置
  const rest = plan.filter(() => true);
  // 去掉已由特殊构造消耗的品种名额:pusher/formation/straw/sleeper 已放;对应 plan 项移除一个
  for (const b of ['straw', 'sleeper']) {
    const i = rest.indexOf(b);
    if (i >= 0) rest.splice(i, 1);
  }
  const dirPlan = [];
  for (let i = 0; i < rest.length; i++) dirPlan.push(DIRS[i % 4]);
  for (let i = dirPlan.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [dirPlan[i], dirPlan[j]] = [dirPlan[j], dirPlan[i]];
  }
  const blockedBase = new Set(occupied);
  // 被动羊的关键路径保持畅通：其余羊不得落在这些格子上
  criticalPaths.forEach((k) => blockedBase.add(k));
  let placed = 0;
  for (let i = 0; i < dirPlan.length; i++) {
    const wantDir = dirPlan[i];
    let best = null, bestScore = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (blockedBase.has(KEY(x, y))) continue; // 含被动羊关键路径，避免挡住它们
        const p = pathCells(width, height, x, y, wantDir, blockedBase);
        if (!p) continue;
        let blocks = 0;
        for (const s of sheep) {
          const sp = pathCells(width, height, s.x, s.y, s.dir, blockedBase);
          if (sp && sp.some((c) => c.x === x && c.y === y)) blocks++;
        }
        // 近距同向惩罚：候选点周围(曼哈顿<=2)同方向的已放羊越多，越不优先，
        // 让挨得近的小羊尽量朝向不同（但仍满足全局朝向均匀）。
        let sameDirNear = 0;
        for (const s of sheep) {
          if (s.dir !== wantDir) continue;
          const sc = cellsOf(s);
          for (const c of sc) {
            if (Math.abs(c.x - x) + Math.abs(c.y - y) <= 2) sameDirNear++;
          }
        }
        const score = blocks * 100 + p.length - sameDirNear * 60 + rand() * 8;
        if (score > bestScore) { bestScore = score; best = { x, y }; }
      }
    }
    if (!best) continue;
    sheep.push({ id: `d${placed + 1}`, x: best.x, y: best.y, dir: wantDir, breed: rest[i] });
    occupied.add(KEY(best.x, best.y));
    blockedBase.add(KEY(best.x, best.y));
    placed++;
  }
  if (sheep.length < sheepCount * 0.85) return null;

  // 朝向均匀（差 <= 2）
  const dirCount = { up: 0, right: 0, down: 0, left: 0 };
  sheep.forEach((s) => { dirCount[s.dir]++; });
  if (Math.max(...Object.values(dirCount)) - Math.min(...Object.values(dirCount)) > 2) return null;

  // 5) 解序构造：
  //    a) 胆小羊最先点击(此时无人动,不闪避)
  //    b) 唤醒羊先出(唤醒冬眠羊)
  //    c) 推羊出(把稻草羊推出界)
  //    d) 黄帽羊破箱
  //    e) 其他羊逆序出栏(冬眠羊已醒,稻草羊已出)
  //    f) 黄帽羊最后出栏
  const byId = new Map(sheep.map((s) => [s.id, s]));
  const order = [];
  const timidIds = sheep.filter((s) => s.breed === 'timid').map((s) => s.id);
  timidIds.forEach((id) => order.push(id)); // 胆小羊最先点
  if (byId.has('k0')) order.push('k0'); // 唤醒羊（经过冬眠羊使其醒来）
  if (byId.has('p1')) order.push('p1'); // 推羊（把稻草羊推出界）
  if (pusher) order.push('d0'); // 黄帽羊破箱
  for (let i = sheep.length - 1; i >= 0; i--) {
    const s = sheep[i];
    // 跳过单独处理的羊：黄帽羊(最后出)、冬眠羊(靠唤醒后点)、稻草羊(靠推)、唤醒羊、推羊、胆小羊(已最先)
    if (s.id === 'd0' || s.id === 'h0' || s.id === 'w0' || s.id === 'k0' || s.id === 'p1') continue;
    if (s.breed === 'timid') continue;
    order.push(s.id);
  }
  // 冬眠羊唤醒后出栏
  if (byId.has('h0')) order.push('h0');
  if (pusher) order.push('d0'); // 黄帽羊最后出栏

  const solution = [];
  // 推羊 p1：需要把稻草羊 w0 推到边界(d 次)再自己出栏(1 次)，共 d+1 次点击
  let p1Reps = 1;
  if (byId.has('p1') && byId.has('w0')) {
    const w = byId.get('w0');
    const v = DIR_VEC[w.dir];
    let d = 0, cx = w.x + v.dx, cy = w.y + v.dy;
    while (inB(cx, cy, width, height)) { d++; cx += v.dx; cy += v.dy; }
    p1Reps = d + 2; // 留余量(闪避等被动可能多占),校验器会跳过已出栏的点击
  }
  for (const id of order) {
    const s = byId.get(id);
    let reps = s && s.breed === 'stopper' ? 14 : 1;
    if (id === 'p1') reps = p1Reps;
    for (let r = 0; r < reps; r++) solution.push(id);
  }

  if (!validateSolution(sheep, crates, width, height, solution)) {
    if (globalThis.__DBG) console.log('VALIDATE_FAIL levelNo=', levelNo, 'sheep=', sheep.map((s) => `${s.id}:${s.breed}:${s.dir}`).join(','), 'sol=', solution.join(','));
    return null;
  }

  // 质量闸门（第一原则可解已过；这里卡"不能太简单"与"近距不同向"）
  const nearRatio = nearSameDirRatio(sheep);
  const freeRatio = freeMoveRatio(sheep, crates, width, height);
  // 近距同向比例上限随关卡递减：前期 <=0.34，后期 <=0.28（越后越要求方向分散）
  const nearLimit = 0.36 - Math.min(0.08, (levelNo - 1) * 0.0008);
  // 初始畅通比例上限：前期可宽松(0.42)，后期收紧(0.26)，避免后期一上来就能随手出栏
  const freeLimit = 0.44 - Math.min(0.18, (levelNo - 1) * 0.0016);
  if (nearRatio > nearLimit || freeRatio > freeLimit) {
    if (globalThis.__DBG) console.log('QUALITY_FAIL levelNo=', levelNo, 'near=', nearRatio.toFixed(3), '/', nearLimit.toFixed(3), 'free=', freeRatio.toFixed(3), '/', freeLimit.toFixed(3));
    return null;
  }

  const metrics = {
    sheepCount: sheep.length, obstacleCount: crates.length,
    initialMoves: 0, blockedAtStart: sheep.length, dirCount,
    formationCount: sheep.filter((s) => s.breed === 'formation').length,
    crateDistance: crateDist,
    specialCount: sheep.filter((s) => s.breed !== 'normal' && s.breed !== 'pusher').length,
    nearSameDirRatio: Number(nearRatio.toFixed(4)),
    freeMoveRatio: Number(freeRatio.toFixed(4)),
  };
  return { width, height, difficulty, seed, obstacles: crates, sheep, solution, metrics };
}

export function levelConfig(n) {
  // 羊数随关卡持续递增（每档 +4~6），棋盘同步放大以容纳；设计分辨率 750x1334，16x22 时 cell≈42px
  if (n <= 7) return { width: 8, height: 12, sheepCount: 18 };
  if (n <= 14) return { width: 10, height: 14, sheepCount: 26 };
  if (n <= 22) return { width: 12, height: 16, sheepCount: 34 };
  if (n <= 30) return { width: 12, height: 16, sheepCount: 38 };
  if (n <= 38) return { width: 12, height: 18, sheepCount: 42 };
  if (n <= 46) return { width: 13, height: 18, sheepCount: 46 };
  if (n <= 55) return { width: 14, height: 19, sheepCount: 50 };
  if (n <= 65) return { width: 14, height: 20, sheepCount: 54 };
  if (n <= 75) return { width: 15, height: 20, sheepCount: 58 };
  if (n <= 85) return { width: 15, height: 21, sheepCount: 62 };
  if (n <= 95) return { width: 16, height: 21, sheepCount: 66 };
  return { width: 16, height: 22, sheepCount: 70 };
}

export function dateToSeed(dateStr) {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) { h ^= dateStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ============ 主流程：生成 110 关主线 ============
const CHAPTERS = [
  '初入羊村', '羊肠小道', '石路初探', '障碍进阶', '三羊同行',
  '编队解套', '转向迷宫', '弯道进阶', '大力出栏', '推箱大师', '沉睡觉醒',
];
const NAMES_PER_CHAPTER = [
  '初出茅庐', '小试身手', '循序渐进', '渐入佳境', '得心应手',
  '巧夺天工', '游刃有余', '炉火纯青', '融会贯通', '登峰造极',
];

const INTERNAL = []; // 内部保留 solution 用于备份
function buildLevels() {
  const levels = [];
  for (let n = 1; n <= 110; n++) {
    const cfg = levelConfig(n);
    const baseSeed = 20261208 + n * 1009;
    let built = null;
    for (let attempt = 0; attempt < 4000; attempt++) {
      const lv = generateLevel(baseSeed + attempt * 7919, { ...cfg, levelNo: n, difficulty: n });
      if (lv) { built = lv; break; }
    }
    if (!built) throw new Error(`level ${n} generation failed`);
    const chapterIdx = Math.floor((n - 1) / 10);
    const nameIdx = (n - 1) % 10;
    INTERNAL[n - 1] = { seed: built.seed, solution: built.solution };
    levels.push({
      id: `L${n}`,
      name: `${CHAPTERS[chapterIdx]}·${NAMES_PER_CHAPTER[nameIdx]}`,
      chapter: CHAPTERS[chapterIdx],
      width: built.width, height: built.height, difficulty: n,
      seed: built.seed, obstacles: built.obstacles, sheep: built.sheep,
      turns: [], metrics: built.metrics,
    });
    console.log(`L${n}`, `${built.width}x${built.height}`, `羊${built.metrics.sheepCount}`, `箱${built.metrics.obstacleCount}`, `解${built.solution.length}`);
  }
  return levels;
}

const RULES = {
  board: 'grid',
  directions: ['up', 'right', 'down', 'left'],
  exit: 'path-to-any-boundary-must-be-clear',
  solver: 'reverse-generation-with-exact-runtime-validator',
  pusherUnlockLevel: 5, cratePerPusher: 1, crateMinDistance: 2,
  cratePlacement: 'along-pusher-forward-path', pusherBecomesNormalAfterBreak: true,
  formationUnlockLevel: 30, formationSpan: 2,
  stopperUnlockLevel: 40, stopperStepLimit: 2,
  reverserUnlockLevel: 45, jumperUnlockLevel: 50, jumperMaxJumps: 1,
  cleanerUnlockLevel: 55, armorUnlockLevel: 60, echoUnlockLevel: 70,
  sleeperUnlockLevel: 80, strawUnlockLevel: 90, timidUnlockLevel: 100,
  normalRatioDecreasing: true, turnUnlockLevel: 100, totalLevels: 110,
};

const levels = buildLevels();
const out = { schemaVersion: 1, generatedAt: new Date().toISOString(), rules: RULES, levels };
const dest = path.join(process.cwd(), 'assets/resources/config/levels.json');
fs.writeFileSync(dest, JSON.stringify(out));
console.log('written', dest, 'levels', levels.length);

// 解序备份(不含运行时 JSON)
const solDir = path.join(process.cwd(), 'tools/level-solutions');
fs.mkdirSync(solDir, { recursive: true });
const solutionMap = {};
for (let n = 1; n <= 110; n++) {
  solutionMap[`L${n}`] = INTERNAL[n - 1];
}
fs.writeFileSync(path.join(solDir, 'levels.json'), JSON.stringify(solutionMap, null, 2));
console.log('solutions backed up');
