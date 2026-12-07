import { Graphics, Node, Sprite, UITransform, SpriteFrame, ImageAsset } from 'cc';
import { col, PALETTE } from './Theme';
import { image, uiNode } from './UIKit';
import { AppContext } from '../app/AppContext';

const cache = new Map<string, SpriteFrame | null>();
const loggedUrls = new Set<string>();

function normalizeUrl(url: string): string {
  const s = (url || '').trim();
  // 授权回调偶尔返回 http 头像；微信真机强制 https，直接转协议可救回一部分
  if (s.indexOf('http://') === 0 && s.indexOf('http://tmp/') !== 0) {
    return 'https://' + s.slice(7);
  }
  return s;
}

function toSpriteFrame(img: any, src: string): SpriteFrame | null {
  try {
    // Cocos 3.x 的 Texture2D.image 需要 ImageAsset，不能直接用 wx.createImage() 的原生图片对象。
    // 之前正是这一步静默失败：图片已下载成功，但纹理没有真正生成，于是继续显示默认头像。
    const imageAsset = new ImageAsset();
    imageAsset.reset(img);
    const sf = SpriteFrame.createWithImage(imageAsset);
    console.log(
      '[头像调试] 图片转纹理成功 src=', src,
      'size=', img?.width || '?', 'x', img?.height || '?',
      'texture=', sf?.texture?.width || '?', 'x', sf?.texture?.height || '?',
    );
    return sf;
  } catch (err) {
    console.warn('[头像调试] 生成纹理失败 src=', src, err);
    return null;
  }
}

function paintPic(root: Node, sf: SpriteFrame, size: number): void {
  const old = root.getChildByName('avatar-pic');
  if (old && old.isValid) old.destroy();
  const pic = uiNode('avatar-pic', root, size, size);
  const sp = pic.addComponent(Sprite);
  sp.sizeMode = Sprite.SizeMode.CUSTOM;
  sp.spriteFrame = sf;
  pic.getComponent(UITransform)!.setContentSize(size, size);
}

/** 圆形头像：优先微信头像 URL，失败或缺省时用内置默认头像 */
export function avatar(ctx: AppContext, parent: Node, url: string | null | undefined, size: number, x: number, y: number): Node {
  const root = uiNode('avatar', parent, size, size);
  root.setPosition(x, y, 0);

  const g = root.addComponent(Graphics);
  g.fillColor = col(PALETTE.greenSoft);
  g.circle(0, 0, size / 2);
  g.fill();
  g.strokeColor = col(PALETTE.lineSoft);
  g.lineWidth = 2;
  g.circle(0, 0, size / 2);
  g.stroke();

  const fallback = ctx.hub.frame('default_avatar');
  if (fallback) image(root, fallback, size - 4, size - 4, 0, 0);

  const finalUrl = normalizeUrl(url || '');
  if (!loggedUrls.has(finalUrl)) {
    loggedUrls.add(finalUrl);
    console.log('[头像调试] 渲染头像 URL=', finalUrl || '(空)');
  }
  if (!finalUrl) return root;

  if (cache.has(finalUrl)) {
    const cached = cache.get(finalUrl);
    if (cached) paintPic(root, cached, size - 4);
    return root;
  }

  const apply = (sf: SpriteFrame | null) => {
    // 失败不缓存，下次进榜可以再试；只在真正生成纹理后缓存。
    if (sf) {
      cache.set(finalUrl, sf);
      if (root.isValid) paintPic(root, sf, size - 4);
    }
  };

  const loadByImage = (src: string, onFail: (err: any) => void) => {
    const wxsys = (globalThis as any).wx;
    if (!wxsys || typeof wxsys.createImage !== 'function') { onFail('wx.createImage 不可用'); return; }
    const img = wxsys.createImage();
    img.onload = () => {
      console.log('[头像调试] onload src=', src, 'size=', img?.width || '?', 'x', img?.height || '?');
      apply(toSpriteFrame(img, src));
    };
    img.onerror = (err: any) => onFail(err?.errMsg || err || 'image onerror');
    img.src = src;
  };

  const wxsys = (globalThis as any).wx;
  const canDownload = finalUrl.indexOf('http') === 0 && finalUrl.indexOf('http://tmp/') !== 0
    && !!wxsys && typeof wxsys.downloadFile === 'function';
  if (canDownload) {
    // 微信真机：头像 CDN 常不在 image 直连白名单，downloadFile 走文件下载更稳
    wxsys.downloadFile({
      url: finalUrl,
      success: (res: any) => {
        if (res?.statusCode === 200 && res?.tempFilePath) {
          console.log('[头像调试] downloadFile 成功 tempFilePath=', res.tempFilePath);
          loadByImage(res.tempFilePath, (err) => {
            console.warn('[头像调试] 本地临时图渲染失败，回退直连', finalUrl, err);
            loadByImage(finalUrl, (e2) => {
              console.warn('[头像调试] 头像直连也失败', finalUrl, e2);
              apply(null);
            });
          });
        } else {
          loadByImage(finalUrl, (err) => {
            console.warn('[头像调试] downloadFile 状态异常且直连失败', finalUrl, res?.statusCode, err);
            apply(null);
          });
        }
      },
      fail: (err: any) => {
        console.warn('[头像调试] downloadFile 失败，回退直连', finalUrl, err?.errMsg || err);
        loadByImage(finalUrl, (e2) => {
          console.warn('[头像调试] 头像直连也失败', finalUrl, e2);
          apply(null);
        });
      },
    });
    return root;
  }

  loadByImage(finalUrl, (err) => {
    console.warn('[头像调试] 头像加载失败', finalUrl, err);
    apply(null);
  });
  return root;
}
