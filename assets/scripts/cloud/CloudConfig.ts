// 真机微信小游戏 JS 引擎可能缺少全局 URL；SDK 用 new URL() 校验 endpoint。
// 此模块被 CloudSync 依赖且最先执行，在此注入最小 polyfill。
(function ensureURL(): void {
  const g = globalThis as any;
  if (typeof g.URL === 'function') return;
  g.URL = class {
    protocol: string;
    host: string;
    pathname: string;
    href: string;
    constructor(url: string) {
      const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]*)([^?#]*)/.exec(String(url));
      if (!match) throw new Error('Invalid URL');
      this.protocol = match[1].toLowerCase() + ':';
      this.host = match[2];
      this.pathname = match[3] || '/';
      this.href = String(url);
    }
  };
})();

/** WorkBuddy 云服务公开配置（来自云服务开通结果，可随前端发布） */
export const publicConfig = {
  resourceId: 'wbcs_nDBzGuw0hdh7BtQESVvCRi',
  endpoint: 'https://mp-api.app.workbuddy.host',
  publishableKey: 'wbpk_M6JPPS1bd6OflBbQaYO3W3_O777dd2iadIU9XRdfQsid8ygHgXDh75a',
  workBuddyOAuthClientId: 'cb_jq6QyEPkOkJXPcpz0JxS_wbapp_M6JPPS1bd6OflBbQaYO3W3',
};
