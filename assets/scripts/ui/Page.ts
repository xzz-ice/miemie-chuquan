import { Node } from 'cc';
import { AppContext } from '../app/AppContext';
import { uiNode } from '../ui/UIKit';

/** 页面基类：每个页面一个全屏节点，构建时使用 ctx 的画布尺寸 */
export abstract class Page {
  node!: Node;
  protected ctx: AppContext;

  constructor(ctx: AppContext) {
    this.ctx = ctx;
  }

  mount(host: Node): Node {
    this.node = uiNode(this.constructor.name, host, this.ctx.width, this.ctx.height);
    this.build();
    this.onShow();
    return this.node;
  }

  protected abstract build(): void;

  onShow(): void {
    /* 子类按需覆写 */
  }

  onHide(): void {
    /* 子类按需覆写 */
  }
}
