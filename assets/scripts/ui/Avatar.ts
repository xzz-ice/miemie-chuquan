import { Graphics, Node, Sprite, UITransform, assetManager, ImageAsset, SpriteFrame, Texture2D } from 'cc';
import { col, PALETTE } from './Theme';
import { image, uiNode } from './UIKit';
import { AppContext } from '../app/AppContext';

const cache = new Map<string, SpriteFrame | null>();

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
  if (!url) return root;

  if (cache.has(url)) {
    const cached = cache.get(url);
    if (cached) paintPic(root, cached, size - 4);
    return root;
  }
  // 微信小游戏头像 URL 是 CGI 动态图，用 wx.createImage 加载最可靠（Cocos loadRemote 的 ext 会失败）
  const wxsys = (globalThis as any).wx;
  if (wxsys && typeof wxsys.createImage === 'function') {
    const img = wxsys.createImage();
    img.onload = () => {
      if (!root.isValid) return;
      const tex = new Texture2D();
      tex.image = img;
      const sf = new SpriteFrame();
      sf.texture = tex;
      cache.set(url, sf);
      paintPic(root, sf, size - 4);
    };
    img.onerror = () => { cache.set(url, null); };
    img.src = url;
    return root;
  }
  assetManager.loadRemote<ImageAsset>(url, { ext: '.png' }, (err, img) => {
    if (!root.isValid) return;
    if (err || !img) { cache.set(url, null); return; }
    const sf = new SpriteFrame();
    sf.texture = img.texture;
    cache.set(url, sf);
    paintPic(root, sf, size - 4);
  });
  return root;
}
