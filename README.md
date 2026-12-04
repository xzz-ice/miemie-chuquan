# 咩咩出圈

微信小游戏《咩咩出圈》（Cocos Creator 3.x）。

## 目录
- `assets/scripts/` — TypeScript 源码（game 逻辑、UI、core、cloud）
- `assets/resources/` — 游戏资源（音频、配置、图片）
- `tools/` — 关卡生成脚本
- `build-wx.sh` — 微信小游戏构建打包脚本
- `docs-需求存档-V1.2.md` — 最新需求存档（2026-12-04）

## 关键规则
- 障碍只用木箱，无石头；木箱全在黄帽羊（pusher）正前方，黄帽羊撞碎木箱
- 小羊朝向上下左右均匀分布；每关可解
- 云后端：微信云开发 CloudBase `cloud1-d5gcdrkb2ada4a208`
- 包体 < 4MB

## 构建
```bash
bash build-wx.sh
```
产物：`build/wechatgame_dist.zip`

## 在线文档
需求存档 V1.2（腾讯文档，可协同编辑）：https://docs.qq.com/aio/DWWdqVVhZeWtDcnpP
