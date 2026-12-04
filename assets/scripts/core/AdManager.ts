declare const wx: any;

export type RewardStatus = 'success' | 'cancel' | 'error' | 'mock';

export interface RewardResult {
  status: RewardStatus;
}

/**
 * 激励视频广告管理器。
 * 优先使用微信 `wx.createRewardedVideoAd` 的完整时序：
 *   创建 → 加载(load) → 展示(show) → onClose(res.isEnded) 判定是否发奖励。
 * 未配置广告位 ID（`unitId` 为空）或运行在非微信环境时，回退为 mock 流程
 * （模拟加载+展示，1.2 秒后按“看完”发奖励），保证失败复活流程可跑通。
 */
export class AdManager {
  private unitId: string;
  private rewarded: any = null;
  private loading = false;
  private mockResolve: ((r: RewardResult) => void) | null = null;

  constructor(unitId: string) {
    this.unitId = unitId;
    if (this.canUseWx()) this.create();
  }

  private canUseWx(): boolean {
    return typeof wx !== 'undefined' && !!wx.createRewardedVideoAd;
  }

  private create(): void {
    if (!this.unitId) return;
    try {
      this.rewarded = wx.createRewardedVideoAd({ adUnitId: this.unitId });
      this.rewarded.onError(() => {
        /* 加载/展示失败时，后续 show 会走 mock 兜底 */
      });
    } catch {
      this.rewarded = null;
    }
  }

  /** 是否可用（已配置真实广告位） */
  available(): boolean {
    return !!this.rewarded && !!this.unitId;
  }

  /** 展示激励视频；返回是否“看完应发奖励” */
  show(): Promise<RewardResult> {
    if (this.available()) {
      return this.showReal();
    }
    return this.showMock();
  }

  private showReal(): Promise<RewardResult> {
    return new Promise((resolve) => {
      const ad = this.rewarded;
      ad.onClose((res: any) => {
        resolve({ status: res && res.isEnded ? 'success' : 'cancel' });
      });
      // 先 load 再 show，确保能展示
      this.loading = true;
      ad.load()
        .then(() => ad.show())
        .catch(() => {
          // 加载失败，走 mock 兜底，避免卡死复活流程
          this.loading = false;
          this.showMock().then(resolve);
        });
      ad.onError(() => {
        if (this.loading) {
          this.loading = false;
          this.showMock().then(resolve);
        }
      });
    });
  }

  private showMock(): Promise<RewardResult> {
    return new Promise((resolve) => {
      this.mockResolve = resolve;
      // 模拟广告时长
      setTimeout(() => {
        if (this.mockResolve) {
          this.mockResolve({ status: 'mock' });
          this.mockResolve = null;
        }
      }, 1200);
    });
  }
}
