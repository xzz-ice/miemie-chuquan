import { sys } from 'cc';
import { saveRemoteProgress, saveRemoteScore } from '../cloud/CloudSync';

let cloudTimer: number | null = null;

const KEY_PROGRESS = 'mmcq_progress_v1';
const KEY_SETTINGS = 'mmcq_settings_v1';

export interface LevelRecord {
  stars: number;
  cleared: boolean;
  attempts: number;
}

export interface ProgressData {
  levels: Record<string, LevelRecord>;
  /** 已解锁的品种小羊数量（图鉴） */
  breeds: number;
  /** 上次进入的关卡序号，用于「继续」 */
  lastLevel: number;
  dailyDate: string;
  dailyCleared: boolean;
  dailyStreak: number;
  collected: number;
  /** 羊角货币余额 */
  horns: number;
  /** 每日分享弹窗上次展示日期（YYYY-MM-DD），避免每天重复弹 */
  sharePopupDate: string;
}

export interface SettingsData {
  bgm: boolean;
  sfx: boolean;
  vibration: boolean;
}

const DEFAULT_PROGRESS: ProgressData = {
  levels: {},
  breeds: 3,
  lastLevel: 1,
  dailyDate: '',
  dailyCleared: false,
  dailyStreak: 0,
  collected: 3,
  horns: 1,
  sharePopupDate: '',
};

export const TOTAL_LEVELS = 100;

/** 测试期开关：锁定关卡连点 3 下可直接进入；正式上线请改为 false */
export const TEST_MODE = true;
export const TOTAL_BREEDS = 12;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = sys.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed } as T;
  } catch {
    return fallback;
  }
}

export class Progress {
  data: ProgressData;
  settings: SettingsData;

  constructor() {
    this.data = readJson<ProgressData>(KEY_PROGRESS, DEFAULT_PROGRESS);
    this.settings = readJson<SettingsData>(KEY_SETTINGS, { bgm: true, sfx: true, vibration: true });
  }

  save(): void {
    try {
      sys.localStorage.setItem(KEY_PROGRESS, JSON.stringify(this.data));
      sys.localStorage.setItem(KEY_SETTINGS, JSON.stringify(this.settings));
    } catch {
      /* 存储失败不阻断游戏 */
    }
    // 云端保存：节流，避免连续点击时频繁请求
    if (typeof setTimeout === 'function') {
      if (cloudTimer !== null) clearTimeout(cloudTimer);
      cloudTimer = setTimeout(() => {
        cloudTimer = null;
        const stars = this.totalStars();
        const cleared = this.clearedCount();
        saveRemoteProgress(this.data).catch(() => { /* 断网时保留本地数据 */ });
        saveRemoteScore(stars * 10 + cleared * 3, stars, cleared).catch(() => { /* 同上 */ });
      }, 800) as unknown as number;
    }
  }

  /** 用云端进度覆盖本地数据（仅覆盖有值的字段） */
  applyRemote(remote: Partial<ProgressData>): void {
    if (remote.levels) this.data.levels = remote.levels;
    if (remote.dailyDate) this.data.dailyDate = remote.dailyDate;
    if (typeof remote.dailyCleared === 'boolean') this.data.dailyCleared = remote.dailyCleared;
    if (typeof remote.dailyStreak === 'number') this.data.dailyStreak = remote.dailyStreak;
    if (typeof remote.horns === 'number') this.data.horns = remote.horns;
  }

  record(levelId: string, stars: number): void {
    const prev = this.data.levels[levelId] ?? { stars: 0, cleared: false, attempts: 0 };
    this.data.levels[levelId] = {
      stars: Math.max(prev.stars, stars),
      cleared: true,
      attempts: prev.attempts + 1,
    };
    // 只有主线关卡（1-100）才推进"继续游戏"的 lastLevel；高手关卡（31+）不影响主线进度
    const index = Number(levelId.replace(/\D/g, '')) || 1;
    if (index <= TOTAL_LEVELS) {
      this.data.lastLevel = Math.min(index + 1, TOTAL_LEVELS);
    }
    this.save();
  }

  /** 主线关卡是否属于（id 1-100） */
  private isMainLevel(levelId: string): boolean {
    const index = Number(levelId.replace(/\D/g, '')) || 0;
    return index >= 1 && index <= TOTAL_LEVELS;
  }

  starsOf(levelId: string): number {
    return this.data.levels[levelId]?.stars ?? 0;
  }

  totalStars(): number {
    return Object.entries(this.data.levels)
      .filter(([id]) => this.isMainLevel(id))
      .reduce((sum, [, item]) => sum + item.stars, 0);
  }

  clearedCount(): number {
    return Object.entries(this.data.levels)
      .filter(([id]) => this.isMainLevel(id))
      .filter(([, item]) => item.cleared).length;
  }

  isCleared(levelId: string): boolean {
    return !!this.data.levels[levelId]?.cleared;
  }

  get hornCount(): number {
    return this.data.horns ?? 0;
  }

  addHorn(n = 1): void {
    this.data.horns = Math.max(0, this.hornCount + n);
    this.save();
  }
}
