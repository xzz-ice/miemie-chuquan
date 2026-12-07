import { Node } from 'cc';
import { AssetHub } from '../core/AssetHub';
import { AudioBus } from '../core/AudioBus';
import { Progress } from '../core/Progress';
import { AdManager } from '../core/AdManager';

export type PageName = 'home' | 'levels' | 'daily' | 'album' | 'settings' | 'expert' | 'game' | 'leaderboard' | 'dailyLeaderboard';

export interface RouterLike {
  go(name: PageName, params?: Record<string, unknown>): void;
  back(): void;
  toast(message: string): void;
}

export interface AppContext {
  width: number;
  height: number;
  /** 画布顶边 y */
  topY: number;
  /** 画布底边 y */
  bottomY: number;
  /** 顶部安全区高度（状态栏 + 胶囊按钮），页面内容需从 topY - topSafeArea 开始布局 */
  topSafeArea: number;
  hub: AssetHub;
  audio: AudioBus;
  progress: Progress;
  ad: AdManager;
  router: RouterLike;
  /** 设置页手动打开隐私保护指引弹窗（不自动弹出） */
  openPrivacyAuthorization?: () => void;
  /** 页面容器 */
  host: Node;
  /** 弹层容器（toast / 确认框） */
  overlay: Node;
}
