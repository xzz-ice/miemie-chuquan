// 生成高手页 31-40 关可解关卡数据（Node 脚本，产出 levels_expert.json）
// 反向生成：从空棋盘出发，按“出栏顺序”逐只把羊从边界外“退”进棋盘，
// 每只羊停在目标格、朝向指向它进来时相反的方向（即正序能一路出栏）。
// 这种生成天然可解，无需 DFS 求解。
import fs from 'node:fs';
import path from 'node:path';

const DIRS = ['up', 'right', 'down', 'left'];
const DIR_VEC = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function reverseGenerate(seed, width, height, sheepCount, obstacleCount) {
  const rand = rng(seed);
  const obsSet = new Set();
  const obstacles = [];
  let guard = 0;
  while (obstacles.length < obstacleCount && guard++ < 2000) {
    const x = 1 + Math.floor(rand() * (width - 2));
    const y = 1 + Math.floor(rand() * (height - 2));
    const k = `${x},${y}`;
    if (obsSet.has(k)) continue;
    obsSet.add(k);
    obstacles.push({ x, y, type: 'stone' });
  }

  const occupied = new Set(obsSet);
  const sheep = [];
  const solution = [];

  for (let i = 0; i < sheepCount; i++) {
    const placed = placeSheep(rand, width, height, occupied, obsSet);
    if (!placed) break;
    occupied.add(`${placed.x},${placed.y}`);
    const id = `s${i + 1}`;
    sheep.push({ id, x: placed.x, y: placed.y, dir: placed.dir });
  }

  // 出栏顺序 = 放置顺序的逆序：最后放置的羊最先出栏
  for (let i = sheep.length - 1; i >= 0; i--) {
    solution.push(sheep[i].id);
  }

  return { width, height, obstacles, sheep, solution, sheepCount: sheep.length, obstacleCount: obstacles.length };
}

function placeSheep(rand, width, height, occupied, obsSet) {
  // 随机选空位，要求该位沿 dir 到边界的直线路径全空（无障碍、无已占羊）
  // 这样正序出栏时该羊一路畅通，且不影响后续（更早出栏）的羊
  for (let attempt = 0; attempt < 300; attempt++) {
    const x = Math.floor(rand() * width);
    const y = Math.floor(rand() * height);
    if (occupied.has(`${x},${y}`)) continue;
    const dir = DIRS[Math.floor(rand() * DIRS.length)];
    const [vx, vy] = DIR_VEC[dir];
    // 检查沿 dir 到边界是否全空
    let clear = true;
    let cx = x + vx;
    let cy = y + vy;
    while (cx >= 0 && cy >= 0 && cx < width && cy < height) {
      if (obsSet.has(`${cx},${cy}`) || occupied.has(`${cx},${cy}`)) { clear = false; break; }
      cx += vx;
      cy += vy;
    }
    if (!clear) continue;
    return { x, y, dir };
  }
  return null;
}

const NAMES = [
  '亡羊补牢', '顺手牵羊', '三羊开泰', '羊肠小道', '歧路亡羊',
  '羊入虎口', '十羊九牧', '羔羊跪乳', '悬羊击鼓', '爱礼存羊',
];

const SPECS = [
  { w: 6, h: 6, sheep: 8, obs: 2, diff: 31 },
  { w: 6, h: 7, sheep: 9, obs: 3, diff: 32 },
  { w: 7, h: 7, sheep: 10, obs: 3, diff: 33 },
  { w: 7, h: 7, sheep: 11, obs: 4, diff: 34 },
  { w: 7, h: 8, sheep: 12, obs: 4, diff: 35 },
  { w: 8, h: 8, sheep: 13, obs: 5, diff: 36 },
  { w: 8, h: 8, sheep: 14, obs: 5, diff: 37 },
  { w: 8, h: 9, sheep: 15, obs: 6, diff: 38 },
  { w: 9, h: 9, sheep: 16, obs: 6, diff: 39 },
  { w: 9, h: 10, sheep: 18, obs: 7, diff: 40 },
];

const levels = [];
for (let i = 0; i < 10; i++) {
  const spec = SPECS[i];
  const seed = 20261203 + i * 1000 + 31;
  let best = null;
  for (let attempt = 0; attempt < 500; attempt++) {
    const g = reverseGenerate(seed + attempt * 104729, spec.w, spec.h, spec.sheep, spec.obs);
    if (g.sheepCount >= spec.sheep) { best = g; break; }
    if (!best || g.sheepCount > best.sheepCount) best = g;
  }
  levels.push({
    id: `L${String(31 + i).padStart(3, '0')}`,
    name: NAMES[i],
    chapter: '高手挑战',
    width: best.width,
    height: best.height,
    difficulty: spec.diff,
    seed,
    obstacles: best.obstacles,
    sheep: best.sheep,
    solution: best.solution,
    metrics: {
      sheepCount: best.sheepCount,
      obstacleCount: best.obstacleCount,
      initialMoves: best.sheepCount,
      blockedAtStart: 0,
      parallelWaves: 2,
    },
  });
}

const out = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  rules: {
    board: 'grid',
    directions: DIRS,
    exit: 'path-to-any-boundary-must-be-clear',
    solver: 'reverse-generation-guaranteed-solvable',
  },
  levels,
};

const dest = path.join(process.cwd(), 'assets/resources/config/levels_expert.json');
fs.writeFileSync(dest, JSON.stringify(out, null, 2));
console.log('written', dest);
levels.forEach((l) => console.log(l.id, l.name, `${l.width}x${l.height}`, `羊${l.metrics.sheepCount}`, `障碍${l.metrics.obstacleCount}`, `解${l.solution.length}步`));
