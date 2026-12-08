import { JsonAsset, resources } from 'cc';

export type Direction = 'up' | 'right' | 'down' | 'left';

/** 全部小羊品种 */
export type Breed = 'normal' | 'pusher' | 'formation' | 'stopper' | 'reverser' | 'jumper' | 'cleaner' | 'armor' | 'echo' | 'sleeper' | 'straw' | 'timid';

/** 品种解锁关卡：转向玩法预留到第 100 关及以后 */
export const PUSHER_UNLOCK_LEVEL = 5;
export const FORMATION_UNLOCK_LEVEL = 30;
export const STOPPER_UNLOCK_LEVEL = 40;
export const REVERSER_UNLOCK_LEVEL = 45;
export const JUMPER_UNLOCK_LEVEL = 50;
export const CLEANER_UNLOCK_LEVEL = 55;
export const ARMOR_UNLOCK_LEVEL = 60;
export const ECHO_UNLOCK_LEVEL = 70;
/** 冬眠羊 / 稻草羊 / 胆小羊：被动三件套，80 / 90 / 100 关解锁 */
export const SLEEPER_UNLOCK_LEVEL = 80;
export const STRAW_UNLOCK_LEVEL = 90;
export const TIMID_UNLOCK_LEVEL = 100;
export const TURN_UNLOCK_LEVEL = 100;

export interface SheepDef {
  id: string;
  x: number;
  y: number;
  dir: Direction;
  /** 品种：详见 LevelData 顶部解锁常量与图鉴说明 */
  breed?: Breed;
  /** 冬眠羊初始沉睡，需要邻羊经过唤醒；运行时由 Board 初始化，关卡 JSON 不写 */
  asleep?: boolean;
  /** 编队羊占 2 格整体；普通羊占 1 格 */
  span?: number;
  /** 编队 ID：同组羊必须同步移动 */
  group?: string;
}

export interface ObstacleDef {
  x: number;
  y: number;
  type: 'stone' | 'crate' | string;
}

export type TurnType = 'left' | 'right' | 'back';

export interface TurnTile {
  x: number;
  y: number;
  turn: TurnType;
}

export interface LevelDef {
  id: string;
  name: string;
  chapter: string;
  width: number;
  height: number;
  difficulty: number;
  tutorial?: string;
  seed: number;
  obstacles: ObstacleDef[];
  sheep: SheepDef[];
  /** 路径转向格：羊踏入后按标识改变朝向 */
  turns?: TurnTile[];
  /** 离线校验用的解序，运行时不读取，构建产物中已移除以压缩体积 */
  solution?: string[];
  metrics: Record<string, number>;
}

export interface LevelsFile {
  schemaVersion: number;
  generatedAt: string;
  rules: Record<string, unknown>;
  levels: LevelDef[];
}

export class LevelData {
  private static file: LevelsFile | null = null;
  private static expertFile: LevelsFile | null = null;

  static async load(): Promise<LevelsFile> {
    if (this.file) return this.file;
    const asset = await new Promise<JsonAsset>((resolve, reject) => {
      resources.load('config/levels', JsonAsset, (err, a) => {
        if (err || !a) reject(err ?? new Error('levels not found'));
        else resolve(a);
      });
    });
    this.file = asset.json as LevelsFile;
    return this.file;
  }

  /** 加载高手页关卡（31-40） */
  static async loadExpert(): Promise<LevelsFile> {
    if (this.expertFile) return this.expertFile;
    const asset = await new Promise<JsonAsset>((resolve, reject) => {
      resources.load('config/levels_expert', JsonAsset, (err, a) => {
        if (err || !a) reject(err ?? new Error('levels_expert not found'));
        else resolve(a);
      });
    });
    this.expertFile = asset.json as LevelsFile;
    return this.expertFile;
  }

  static level(index: number): LevelDef {
    if (!this.file) throw new Error('levels not loaded');
    const lv = this.file.levels[index - 1];
    if (!lv) throw new Error(`level ${index} out of range`);
    return lv;
  }

  static expertLevel(index: number): LevelDef {
    if (!this.expertFile) throw new Error('expert levels not loaded');
    const lv = this.expertFile.levels[index - 1];
    if (!lv) throw new Error(`expert level ${index} out of range`);
    return lv;
  }

  static count(): number {
    return this.file?.levels.length ?? 0;
  }

  static expertCount(): number {
    return this.expertFile?.levels.length ?? 0;
  }
}

export const DIR_VEC: Record<Direction, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  right: { dx: 1, dy: 0 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
};

/** 羊头朝向对应节点旋转角（deg）。sheep_base.png 原始羊头朝下。 */
export const DIR_ANGLE: Record<Direction, number> = {
  down: 0,
  right: 90,
  up: 180,
  left: -90,
};

const TURN_SEQ: Direction[] = ['up', 'right', 'down', 'left'];

/** 按转向标识计算新朝向：left 左转，right 右转，back 向后转 */
export function applyTurn(dir: Direction, turn: TurnType): Direction {
  if (turn === 'back') return TURN_SEQ[(TURN_SEQ.indexOf(dir) + 2) % 4];
  const delta = turn === 'right' ? 1 : -1;
  return TURN_SEQ[(TURN_SEQ.indexOf(dir) + delta + 4) % 4];
}
