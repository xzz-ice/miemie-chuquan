import { Direction, DIR_VEC, LevelDef } from './LevelData';

/** 每日关卡配置 */
export interface DailyConfig {
  width: number;
  height: number;
  sheepCount: number;
  crateCount: number;
  difficulty: number;
}

const DIRS: Direction[] = ['up', 'right', 'down', 'left'];
const KEY = (x: number, y: number): string => `${x},${y}`;
const inB = (x: number, y: number, w: number, h: number): boolean => x >= 0 && y >= 0 && x < w && y < h;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dateToSeed(dateStr: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) { h ^= dateStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function todayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function pathCells(width: number, height: number, x: number, y: number, dir: Direction, blocked: Set<string>): boolean {
  const { dx, dy } = DIR_VEC[dir];
  let cx = x + dx, cy = y + dy;
  while (inB(cx, cy, width, height)) {
    if (blocked.has(KEY(cx, cy))) return false;
    cx += dx; cy += dy;
  }
  return true;
}

interface SimSheep { id: string; x: number; y: number; dir: Direction; breed: 'normal' | 'pusher'; broken: number }

/** 与运行时 Board 一致的规则验证每日解序 */
function validateSolution(sheep: SimSheep[], crates: Array<{ x: number; y: number }>, width: number, height: number, solution: string[]): boolean {
  const alive = new Map(sheep.map((s) => [s.id, { ...s }]));
  const crateSet = new Set(crates.map((c) => KEY(c.x, c.y)));
  for (const id of solution) {
    const s = alive.get(id);
    if (!s) return false;
    const v = DIR_VEC[s.dir];
    let cx = s.x + v.dx, cy = s.y + v.dy;
    let broke = false;
    let exited = false;
    while (inB(cx, cy, width, height)) {
      const k = KEY(cx, cy);
      if (crateSet.has(k)) {
        if (s.breed !== 'pusher' || s.broken >= 1) return false;
        crateSet.delete(k); s.broken++; s.breed = 'normal'; broke = true; break;
      }
      for (const t of alive.values()) {
        if (t.id !== s.id && t.x === cx && t.y === cy) return false;
      }
      cx += v.dx; cy += v.dy;
    }
    if (!inB(cx, cy, width, height) && !broke) exited = true;
    if (broke) { s.x = cx; s.y = cy; }
    if (exited) alive.delete(s.id);
  }
  return alive.size === 0 && crateSet.size === 0;
}

/**
 * 逆序构造每日关卡：黄帽羊破箱后变普通羊；木箱放在其前进方向路径上，
 * 距离 2 格起，不固定在正前方 1 格；朝向均匀，解序保证可解。
 */
export function generateLevel(seed: number, cfg: DailyConfig): LevelDef | null {
  const { width, height, sheepCount, difficulty } = cfg;
  const crateCount = Math.max(0, Math.min(cfg.crateCount, 1));
  const rand = rng(seed);
  const sheep: SimSheep[] = [];
  const crates: Array<{ x: number; y: number; type: 'crate' }> = [];
  const occupied = new Set<string>();

  let pusher: { x: number; y: number; dir: Direction } | null = null;
  let crateDist = 0;
  if (crateCount > 0) {
    for (let attempt = 0; attempt < 600 && !pusher; attempt++) {
      const dir = DIRS[Math.floor(rand() * 4)];
      const { dx, dy } = DIR_VEC[dir];
      const x = 1 + Math.floor(rand() * (width - 2));
      const y = 1 + Math.floor(rand() * (height - 2));
      let space = 0;
      let cx = x + dx, cy = y + dy;
      while (inB(cx, cy, width, height)) { space++; cx += dx; cy += dy; }
      if (space < 3) continue;
      const maxDist = Math.min(4, space - 1);
      crateDist = 2 + Math.floor(rand() * (maxDist - 1));
      pusher = { x, y, dir };
    }
    if (!pusher) return null;
    sheep.push({ id: 'd0', ...pusher, breed: 'pusher', broken: 0 });
    occupied.add(KEY(pusher.x, pusher.y));
    const bx = pusher.x + DIR_VEC[pusher.dir].dx * crateDist;
    const by = pusher.y + DIR_VEC[pusher.dir].dy * crateDist;
    if (!inB(bx, by, width, height)) return null;
    crates.push({ x: bx, y: by, type: 'crate' });
    occupied.add(KEY(bx, by));
  }

  const plan: Direction[] = [];
  for (let i = 0; i < sheepCount - sheep.length; i++) plan.push(DIRS[i % 4]);
  for (let i = plan.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = plan[i]; plan[i] = plan[j]; plan[j] = tmp;
  }
  const blocked = new Set(occupied);
  let placed = 0;
  for (const wantDir of plan) {
    let best: { x: number; y: number; dir: Direction } | null = null;
    let bestScore = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (occupied.has(KEY(x, y))) continue;
        if (!pathCells(width, height, x, y, wantDir, blocked)) continue;
        let blocks = 0;
        for (const s of sheep) {
          const v = DIR_VEC[s.dir];
          let cx = s.x + v.dx, cy = s.y + v.dy;
          while (inB(cx, cy, width, height)) {
            if (cx === x && cy === y) { blocks++; break; }
            cx += v.dx; cy += v.dy;
          }
        }
        const score = blocks * 100 + rand() * 8;
        if (score > bestScore) { bestScore = score; best = { x, y, dir: wantDir }; }
      }
    }
    if (!best) continue;
    sheep.push({ id: `d${placed + 1}`, ...best, breed: 'normal', broken: 0 });
    occupied.add(KEY(best.x, best.y));
    blocked.add(KEY(best.x, best.y));
    placed++;
  }
  if (sheep.length < sheepCount * 0.9) return null;

  const solution: string[] = [];
  if (pusher) solution.push('d0');
  for (let i = sheep.length - 1; i >= (pusher ? 1 : 0); i--) solution.push(sheep[i].id);
  if (pusher) solution.push('d0');
  if (!validateSolution(sheep, crates, width, height, solution)) return null;

  const dirCount = { up: 0, right: 0, down: 0, left: 0 };
  sheep.forEach((s) => { dirCount[s.dir]++; });
  return {
    id: 'DAILY', name: '每日挑战', chapter: '每日',
    width, height, difficulty, seed,
    obstacles: crates, sheep, solution,
    metrics: {
      sheepCount: sheep.length, obstacleCount: crates.length,
      initialMoves: 0, blockedAtStart: sheep.length,
      parallelWaves: 0, dirCount, formationCount: 0, crateDistance: crateDist,
    },
  };
}

/** 三档每日难度 */
export function dailyConfig(dateStr: string): DailyConfig {
  const seed = dateToSeed(dateStr);
  const rand = rng(seed);
  const tier = Math.floor(rand() * 3);
  const configs: DailyConfig[] = [
    { width: 12, height: 16, sheepCount: 32, crateCount: 1, difficulty: 28 },
    { width: 12, height: 18, sheepCount: 40, crateCount: 1, difficulty: 32 },
    { width: 14, height: 18, sheepCount: 48, crateCount: 1, difficulty: 36 },
  ];
  return configs[tier];
}

export function generateDaily(dateStr: string): LevelDef {
  const cfg = dailyConfig(dateStr);
  let seed = dateToSeed(dateStr);
  for (let attempt = 0; attempt < 300; attempt++) {
    const lv = generateLevel(seed, cfg);
    if (lv) return lv;
    seed = (seed + 7919) >>> 0;
  }
  const fallback = generateLevel(dateToSeed(dateStr), cfg);
  if (fallback) return fallback;
  throw new Error('每日关卡生成失败');
}
