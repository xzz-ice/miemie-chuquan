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

/**
 * 逆序构造：每只黄帽羊最多 1 个木箱，木箱放在黄帽羊正前方；
 * 羊朝向上下左右均匀；解序保证可解。
 * 黄帽羊先撞碎木箱，其余羊按放置逆序出栏，黄帽羊最后出栏。
 */
export function generateLevel(seed: number, cfg: DailyConfig): LevelDef | null {
  const { width, height, sheepCount, difficulty } = cfg;
  // 硬上限：每只黄帽羊最多撞 1 个箱子，箱子紧跟黄帽羊朝向。
  const crateCount = Math.max(0, Math.min(cfg.crateCount, 1));
  const rand = rng(seed);
  const sheep: Array<{ id: string; x: number; y: number; dir: Direction; breed?: 'normal' | 'pusher' }> = [];
  const crates: Array<{ x: number; y: number; type: 'crate' }> = [];
  const occupied = new Set<string>();

  let pusher: { x: number; y: number; dir: Direction } | null = null;
  for (let attempt = 0; attempt < 400 && !pusher; attempt++) {
    const dir = DIRS[Math.floor(rand() * 4)];
    const { dx, dy } = DIR_VEC[dir];
    const x = 1 + Math.floor(rand() * (width - 2));
    const y = 1 + Math.floor(rand() * (height - 2));
    let space = 0;
    let cx = x + dx, cy = y + dy;
    while (inB(cx, cy, width, height)) { space++; cx += dx; cy += dy; }
    if (space >= crateCount + 1) pusher = { x, y, dir };
  }
  if (!pusher) return null;
  sheep.push({ id: 'd0', ...pusher, breed: 'pusher' });
  occupied.add(KEY(pusher.x, pusher.y));

  const px = DIR_VEC[pusher.dir].dx;
  const py = DIR_VEC[pusher.dir].dy;
  for (let i = 1; i <= crateCount; i++) {
    const bx = pusher.x + px * i, by = pusher.y + py * i;
    if (!inB(bx, by, width, height)) break;
    crates.push({ x: bx, y: by, type: 'crate' });
    occupied.add(KEY(bx, by));
  }
  if (!crates.length) return null;

  const plan: Direction[] = [];
  for (let i = 0; i < sheepCount - 1; i++) plan.push(DIRS[i % 4]);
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
    sheep.push({ id: `d${placed + 1}`, ...best, breed: 'normal' });
    occupied.add(KEY(best.x, best.y));
    blocked.add(KEY(best.x, best.y));
    placed++;
  }
  if (sheep.length < sheepCount * 0.9) return null;

  const solution: string[] = [];
  for (let i = 0; i < crates.length; i++) solution.push('d0');
  for (let i = sheep.length - 1; i >= 1; i--) solution.push(sheep[i].id);
  solution.push('d0');

  const dirCount = { up: 0, right: 0, down: 0, left: 0 };
  sheep.forEach((s) => { dirCount[s.dir]++; });
  return {
    id: 'DAILY', name: '每日挑战', chapter: '每日',
    width, height, difficulty, seed,
    obstacles: crates, sheep, solution,
    metrics: {
      sheepCount: sheep.length, obstacleCount: crates.length,
      initialMoves: 0, blockedAtStart: sheep.length,
      parallelWaves: 0, dirCount,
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
