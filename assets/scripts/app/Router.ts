import { tween, UIOpacity } from 'cc';
import { AppContext, PageName } from './AppContext';
import { Page } from '../ui/Page';
import { roundRect, text } from '../ui/UIKit';
import { PALETTE } from '../ui/Theme';
import { HomePage } from '../ui/pages/HomePage';
import { LevelSelectPage } from '../ui/pages/LevelSelectPage';
import { DailyPage } from '../ui/pages/DailyPage';
import { AlbumPage } from '../ui/pages/AlbumPage';
import { SettingsPage } from '../ui/pages/SettingsPage';
import { ExpertPage } from '../ui/pages/ExpertPage';
import { GamePage } from '../ui/pages/GamePage';
import { LeaderboardPage } from '../ui/pages/LeaderboardPage';
import { DailyLeaderboardPage } from '../ui/pages/DailyLeaderboardPage';
import { profileService } from '../core/ProfileService';

const HISTORY_LIMIT = 12;

/** 页面路由：栈式返回；切换即时生效，避免低帧率下残留上一页 */
export class Router {
  private ctx: AppContext;
  private current: Page | null = null;
  private currentName: PageName | null = null;
  private history: PageName[] = [];

  constructor(ctx: AppContext) {
    this.ctx = ctx;
  }

  go(name: PageName, params?: Record<string, unknown>): void {
    if (this.currentName === name) return;
    if (this.currentName) {
      this.history.push(this.currentName);
      if (this.history.length > HISTORY_LIMIT) this.history.shift();
    }
    this.swap(name, params);
  }

  back(): void {
    const prev = this.history.pop();
    this.swap(prev ?? 'home');
  }

  private swap(name: PageName, params?: Record<string, unknown>): void {
    const page = this.create(name, params);
    if (!page) return;

    // 原生授权按钮不属于 Cocos 节点树，切页时统一清理，避免残留遮挡
    profileService.destroyButton();
    page.mount(this.ctx.host);

    const old = this.current;
    if (old && old.node.isValid) {
      old.onHide();
      old.node.destroy();
    }

    this.current = page;
    this.currentName = name;
  }

  private create(name: PageName, params?: Record<string, unknown>): Page {
    switch (name) {
      case 'levels': return new LevelSelectPage(this.ctx, params);
      case 'daily': return new DailyPage(this.ctx);
      case 'album': return new AlbumPage(this.ctx);
      case 'settings': return new SettingsPage(this.ctx);
      case 'expert': return new ExpertPage(this.ctx);
      case 'leaderboard': return new LeaderboardPage(this.ctx);
      case 'dailyLeaderboard': return new DailyLeaderboardPage(this.ctx);
      case 'game': return new GamePage(this.ctx, (params?.mode as 'main' | 'daily' | 'expert') ?? 'main', Number(params?.level ?? 1));
      case 'home':
      default: return new HomePage(this.ctx);
    }
  }

  toast(message: string): void {
    const width = Math.min(560, Math.max(340, message.length * 27 + 80));
    const box = roundRect(this.ctx.overlay, {
      w: width, h: 84, r: 26, fill: PALETTE.brown, fillAlpha: 236, shadow: true,
    }, 0, -this.ctx.height * 0.16, 'toast');
    text(box, message, { size: 26, color: PALETTE.cream, width: width - 48, lineHeight: 34 });

    const op = box.addComponent(UIOpacity);
    op.opacity = 255;
    tween(op)
      .delay(1.6)
      .to(0.25, { opacity: 0 })
      .call(() => {
        if (box.isValid) box.destroy();
      })
      .start();
  }
}
