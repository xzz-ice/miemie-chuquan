import { sys } from 'cc';
import { profileService } from '../core/ProfileService';
import type { ProgressData } from '../core/Progress';

// 微信云开发环境（CloudBase）
const ENV_ID = 'cloud1-d5gcdrkb2ada4a208';
const wxsys = (globalThis as any).wx;

let db: any = null;
let ready = false;
let initPromise: Promise<boolean> | null = null;

/** 初始化 wx.cloud；小游戏运行时全局注入 wx.cloud，无需 npm 依赖 */
export async function ensureSignedIn(): Promise<boolean> {
  if (ready && db) return true;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      if (!wxsys || !wxsys.cloud) return false;
      wxsys.cloud.init({ env: ENV_ID, traceUser: true });
      db = wxsys.cloud.database();
      ready = true;
      return true;
    } catch {
      return false;
    } finally {
      initPromise = null;
    }
  })();
  return initPromise;
}

export const cloud = wxsys?.cloud ?? null;

const KEY_PENDING_REPORTS = 'mmcq_pending_reports_v1';

export interface LevelReport {
  levelId: string;
  mode: 'main' | 'daily' | 'expert';
  result: 'won' | 'failed';
  stars: number;
  collisions: number;
  hornsLeft: number;
  undosUsed: number;
  videosUsed: number;
  reshufflesUsed: number;
  durationMs: number;
}

export interface DailyReport {
  challengeDate: string;
  seed: number;
  width: number;
  height: number;
  sheepCount: number;
  obstacleCount: number;
  difficulty: number;
  initialMoves: number;
  result: 'won' | 'failed';
  stars: number;
  collisions: number;
  hornsLeft: number;
  undosUsed: number;
  videosUsed: number;
  durationMs: number;
}

type PendingReport =
  | { kind: 'level'; payload: LevelReport }
  | { kind: 'daily'; payload: DailyReport };

function readPending(): PendingReport[] {
  try {
    const raw = sys.localStorage.getItem(KEY_PENDING_REPORTS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

function writePending(list: PendingReport[]): void {
  try { sys.localStorage.setItem(KEY_PENDING_REPORTS, JSON.stringify(list.slice(-100))); } catch { /* ignore */ }
}

function nick(): string {
  return profileService.nickName || '微信用户';
}

async function insertLevel(row: LevelReport): Promise<void> {
  if (!await ensureSignedIn()) throw new Error('cloud unavailable');
  await db.collection('player_level_events').add({
    data: {
      levelId: row.levelId, mode: row.mode, result: row.result,
      stars: row.stars, collisions: row.collisions, hornsLeft: row.hornsLeft,
      undosUsed: row.undosUsed, videosUsed: row.videosUsed, reshufflesUsed: row.reshufflesUsed,
      durationMs: row.durationMs, ownerName: nick(), avatarUrl: profileService.avatarUrl || '', gender: profileService.gender,
      createdAt: db.serverDate(),
    },
  });
}

async function insertDaily(row: DailyReport): Promise<void> {
  if (!await ensureSignedIn()) throw new Error('cloud unavailable');
  await db.collection('player_daily_events').add({
    data: {
      challengeDate: row.challengeDate, seed: row.seed,
      width: row.width, height: row.height,
      sheepCount: row.sheepCount, obstacleCount: row.obstacleCount, difficulty: row.difficulty,
      initialMoves: row.initialMoves, result: row.result, stars: row.stars,
      collisions: row.collisions, hornsLeft: row.hornsLeft,
      undosUsed: row.undosUsed, videosUsed: row.videosUsed,
      durationMs: row.durationMs, ownerName: nick(), avatarUrl: profileService.avatarUrl || '', gender: profileService.gender,
      createdAt: db.serverDate(),
    },
  });
}

export async function reportLevelResult(row: LevelReport): Promise<void> {
  try { await insertLevel(row); }
  catch { writePending([...readPending(), { kind: 'level', payload: row }]); }
}

export async function reportDailyResult(row: DailyReport): Promise<void> {
  try { await insertDaily(row); }
  catch { writePending([...readPending(), { kind: 'daily', payload: row }]); }
}

let flushing = false;
export async function flushPendingReports(): Promise<void> {
  if (flushing || !await ensureSignedIn()) return;
  flushing = true;
  try {
    const pending = readPending();
    if (!pending.length) return;
    const failed: PendingReport[] = [];
    for (const item of pending) {
      try {
        if (item.kind === 'level') await insertLevel(item.payload);
        else await insertDaily(item.payload);
      } catch { failed.push(item); }
    }
    writePending(failed);
  } finally { flushing = false; }
}

/** 读取云端进度（_openid 由端 SDK 自动注入隔离） */
export async function loadRemoteProgress(): Promise<Partial<ProgressData> | null> {
  if (!await ensureSignedIn()) return null;
  try {
    const res = await db.collection('player_progress').limit(1).get();
    const doc = res?.data?.[0];
    if (!doc) return null;
    return {
      levels: doc.levels ?? {},
      dailyDate: doc.daily?.date ?? '',
      dailyCleared: !!doc.daily?.cleared,
      dailyStreak: doc.daily?.streak || 0,
      horns: typeof doc.horns === 'number' ? doc.horns : undefined,
    };
  } catch { return null; }
}

/** 保存进度；_openid 由云开发端 SDK 自动注入，不手工传 */
export async function saveRemoteProgress(data: ProgressData): Promise<void> {
  if (!await ensureSignedIn()) return;
  const payload = {
    levels: data.levels ?? {},
    daily: { date: data.dailyDate, cleared: data.dailyCleared, streak: data.dailyStreak },
    horns: data.horns,
    totalStars: data.levels
      ? Object.values(data.levels).reduce((sum, item) => sum + (item?.stars || 0), 0)
      : 0,
    ownerName: nick(), avatarUrl: profileService.avatarUrl || '', gender: profileService.gender,
    updatedAt: db.serverDate(),
  };
  try {
    const res = await db.collection('player_progress').limit(1).get();
    if (res?.data?.length) await db.collection('player_progress').doc(res.data[0]._id).update({ data: payload });
    else await db.collection('player_progress').add({ data: payload });
  } catch { /* 断网时保留本地 */ }
}

/**
 * 取当前用户 openid：player_progress 集合权限是「仅创建者可读写」，
 * 端 SDK 的 get() 只返回本人文档，其 _openid 就是本人标识。
 */
const KEY_OPENID = 'mmcq_openid_v1';
async function myOpenid(): Promise<string | null> {
  try {
    const cached = sys.localStorage.getItem(KEY_OPENID);
    if (cached) return cached;
    const res = await db.collection('player_progress').limit(1).get();
    const oid = res?.data?.[0]?._openid ?? null;
    if (oid) { try { sys.localStorage.setItem(KEY_OPENID, oid); } catch { /* ignore */ } }
    return oid;
  } catch { return null; }
}

/** 保存总榜分数：按 openid 唯一 upsert；授权后更新同条记录的昵称头像，不新建 */
let scoreSaving: Promise<void> | null = null;
export async function saveRemoteScore(score: number, stars: number, cleared: number): Promise<void> {
  if (scoreSaving) return scoreSaving;
  scoreSaving = (async () => {
    if (!await ensureSignedIn()) return;
    const payload = {
      score, stars, cleared,
      ownerName: nick(), avatarUrl: profileService.avatarUrl || '', gender: profileService.gender,
      updatedAt: db.serverDate(),
    };
    try {
      const openid = await myOpenid();
      let existing: any[] = [];
      if (openid) {
        const res = await db.collection('player_scores').where({ _openid: openid }).limit(1).get();
        existing = res?.data ?? [];
      }
      if (existing.length) {
        // 同一 openid：更新已有记录的昵称/头像/性别和分数，不新建
        await db.collection('player_scores').doc(existing[0]._id).update({ data: payload });
      } else {
        await db.collection('player_scores').add({ data: payload }); // _openid 由端 SDK 自动注入
      }
    } catch { /* ignore */ }
  })();
  try { await scoreSaving; } finally { scoreSaving = null; }
}

/** 保存当日挑战成绩（每人每天一条，取最高分） */
export async function saveDailyScore(date: string, score: number, stars: number, collisions: number, durationMs: number): Promise<void> {
  if (!await ensureSignedIn()) return;
  try {
    const res = await db.collection('player_daily_scores')
      .where({ challengeDate: date }).limit(1).get();
    const payload = {
      challengeDate: date, score, stars, collisions, durationMs,
      ownerName: nick(), avatarUrl: profileService.avatarUrl || '', gender: profileService.gender,
      updatedAt: db.serverDate(),
    };
    if (res?.data?.length) {
      if (res.data[0].score >= score) return;
      await db.collection('player_daily_scores').doc(res.data[0]._id).update({ data: payload });
    } else {
      await db.collection('player_daily_scores').add({ data: payload });
    }
  } catch { /* ignore */ }
}

export interface RemoteRankRow {
  openid?: string;
  owner_name: string | null;
  avatar_url?: string | null;
  gender?: number;
  score: number;
  stars: number;
  cleared: number;
}

/** 全服总榜：公开读 */
export async function loadRemoteLeaderboard(): Promise<RemoteRankRow[]> {
  if (!await ensureSignedIn()) return [];
  try {
    const res = await db.collection('player_scores').orderBy('score', 'desc').limit(50).get();
    // 去重：同一昵称只保留最高分那条，避免多次上报造成的重复显示
    const best = new Map<string, RemoteRankRow>();
    for (const d of (res?.data ?? []) as any[]) {
      const key = d._openid || d.ownerName || '微信用户';
      const row: RemoteRankRow = {
        openid: d._openid ?? undefined,
        owner_name: d.ownerName || '微信用户', avatar_url: d.avatarUrl ?? null, gender: d.gender ?? 0,
        score: d.score ?? 0, stars: d.stars ?? 0, cleared: d.cleared ?? 0,
      };
      const prev = best.get(key);
      if (!prev || row.score > prev.score) best.set(key, row);
    }
    return Array.from(best.values()).sort((a, b) => b.score - a.score).slice(0, 20);
  } catch { return []; }
}

/** 当日榜：公开读 */
export async function loadDailyLeaderboard(date: string): Promise<RemoteRankRow[]> {
  if (!await ensureSignedIn()) return [];
  try {
    const res = await db.collection('player_daily_scores')
      .where({ challengeDate: date }).orderBy('score', 'desc').limit(50).get();
    const best = new Map<string, RemoteRankRow>();
    for (const d of (res?.data ?? []) as any[]) {
      const key = d._openid || d.ownerName || '微信用户';
      const row: RemoteRankRow = {
        openid: d._openid ?? undefined,
        owner_name: d.ownerName || '微信用户', avatar_url: d.avatarUrl ?? null, gender: d.gender ?? 0,
        score: d.score ?? 0, stars: d.stars ?? 0, cleared: 0,
      };
      const prev = best.get(key);
      if (!prev || row.score > prev.score) best.set(key, row);
    }
    return Array.from(best.values()).sort((a, b) => b.score - a.score).slice(0, 20);
  } catch { return []; }
}
