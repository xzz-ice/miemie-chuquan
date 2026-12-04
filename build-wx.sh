#!/bin/bash
# ============================================================
# 咩咩出圈 · 微信小游戏一键构建脚本
# 一条命令完成：构建 + 替换 logo + 修正配置 + 打包，无需手动调整
#
# 用法：bash build-wx.sh
# ============================================================
set -e

# ---- 项目配置 ----
PROJECT="/Users/xuzz/WorkBuddy/咩咩出圈/咩咩出圈_项目交付/miemiechuquan"
APPID="wx0a4b28abd5caf6b3"
PROJECT_NAME="咩咩出圈"
COCOS="/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/MacOS/CocosCreator"
LOGO_SOURCE="$PROJECT/build/logo_source/logo_clean.png"
SLOGAN_TRANSPARENT="$PROJECT/build/slogan_transparent.png"
PREVIEW_SHELL="$PROJECT/build/preview_shell"
AUDIO_SOURCE="$PROJECT/build/audio_source"
OUT="$PROJECT/build/wechatgame"
LOG="/tmp/mmcq-build.log"

echo "=========================================="
echo " 咩咩出圈 · 微信小游戏构建"
echo " AppID: $APPID"
echo "=========================================="

# 1. 清理旧进程，后台构建，轮询日志直到完成
pkill -f 'CocosCreator' 2>/dev/null || true
sleep 3
rm -f "$LOG"

echo "[1/5] 构建微信小游戏包（约 20-60 秒）..."
env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ELECTRON_DISABLE_SANDBOX=1 \
  "$COCOS" --no-sandbox \
  --project "$PROJECT" \
  --build "platform=wechatgame;debug=false;packages={\"wechatgame\":{\"appid\":\"$APPID\"}}" \
  > "$LOG" 2>&1 &

BUILD_PID=$!

# 轮询等待构建完成（最多 180 秒）
for i in $(seq 1 90); do
  if grep -q "Finished in" "$LOG" 2>/dev/null; then
    break
  fi
  if ! kill -0 $BUILD_PID 2>/dev/null; then
    # 进程已退出但没看到 Finished，检查是否失败
    if ! grep -q "Finished in" "$LOG"; then
      break
    fi
  fi
  sleep 2
done

if ! grep -q "Finished in" "$LOG"; then
  echo "[ERROR] 构建失败，日志见 $LOG"
  grep -viE "mach_o|crash_report|UniversalException|unexpected crash|GPU process|network_service|rendezvous|shared_memory" "$LOG" | tail -20
  exit 1
fi

# 等待构建进程真正结束，释放文件锁
wait $BUILD_PID 2>/dev/null || true
sleep 2
echo "   构建完成"

# 2. 替换 logo
echo "[2/5] 替换 logo..."
if [ -f "$LOGO_SOURCE" ]; then
  cp "$LOGO_SOURCE" "$OUT/logo.png"
  echo "   logo 已替换"
else
  echo "   [警告] 未找到 logo 源文件 $LOGO_SOURCE，跳过"
fi

# 2.5 去除 Cocos 启动画面 slogan（Created with Cocos）
echo "[2.5/5] 去除启动画面 slogan..."
if [ -f "$SLOGAN_TRANSPARENT" ]; then
  cp "$SLOGAN_TRANSPARENT" "$OUT/slogan.png"
  echo "   slogan 已置为透明"
else
  echo "   [警告] 未找到透明 slogan 素材，跳过"
fi

# 2.7 压缩 BGM（32s/98kbps 会超 4MB 主包限制，替换为 16s/64kbps）
echo "[2.7/5] 压缩 BGM..."
if [ -d "$AUDIO_SOURCE" ]; then
  cp "$AUDIO_SOURCE/bgm_home_16s.m4a" "$OUT/assets/resources/native/26/2669298f-fd0c-49f9-80ad-f161e9597b42.m4a" 2>/dev/null || true
  cp "$AUDIO_SOURCE/bgm_game_16s.m4a" "$OUT/assets/resources/native/ac/acb17ac7-3060-42c1-a21a-f5953c86bca7.m4a" 2>/dev/null || true
  echo "   BGM 已替换为轻量版"
else
  echo "   [警告] 未找到轻量 BGM 目录 $AUDIO_SOURCE，跳过"
fi

# 注意：预览壳（app.json/app.js/app.wxss/pages）不得复制进小游戏包，
# 否则微信开发者工具上传时报错 "source package include invalid file : /app.wxss"。
# 壳仅保留在 build/preview_shell/ 供需要时手动使用。

# 3. 修正 project.config.json
echo "[3/5] 修正 project.config.json..."
python3 - "$OUT/project.config.json" "$APPID" "$PROJECT_NAME" <<'PY'
import json, sys
path, appid, name = sys.argv[1], sys.argv[2], sys.argv[3]
d = json.load(open(path))
d['appid'] = appid
d['projectname'] = name
d['libVersion'] = 'widelyUsed'
d['cloud'] = True
d.setdefault('setting', {})['disableSWC'] = True
json.dump(d, open(path, 'w'), ensure_ascii=False, indent=2)
print("   appid:", d['appid'], "| name:", d['projectname'], "| libVersion:", d['libVersion'], "| cloud:", d['cloud'])
PY

# 4. 打包 zip
echo "[4/5] 打包 zip..."
cd "$PROJECT/build"
rm -f wechatgame_dist.zip
zip -r -q wechatgame_dist.zip wechatgame 发布说明.md
SIZE=$(du -sh wechatgame | awk '{print $1}')

echo ""
echo "=========================================="
echo " ✅ 构建完成"
echo " 产物目录：$OUT"
echo " 包体大小：$SIZE"
echo " AppID：$APPID"
echo " 压缩包：$PROJECT/build/wechatgame_dist.zip"
echo "=========================================="
