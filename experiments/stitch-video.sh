#!/bin/bash
# stitch-video.sh — 将多个短片拼成一个长视频
# 用法：./stitch-video.sh 输出文件名.mp4 短片1.mp4 短片2.mp4 ...
# 示例：./stitch-video.sh final.mp4 shot1.mp4 shot2.mp4 shot3.mp4

set -euo pipefail

if [ $# -lt 2 ]; then
    echo "用法: $0 <输出文件.mp4> <输入文件1.mp4> [输入文件2.mp4 ...]"
    exit 1
fi

OUTPUT="$1"
shift

# 生成 FFmpeg concat 列表
LIST_FILE=$(mktemp /tmp/stitch-list-XXXXXX.txt)
trap "rm -f '$LIST_FILE'" EXIT

for f in "$@"; do
    if [ ! -f "$f" ]; then
        echo "错误: 文件不存在 — $f"
        exit 1
    fi
    echo "file '$(realpath "$f")'" >> "$LIST_FILE"
done

echo "=== 拼接以下文件 ==="
cat "$LIST_FILE"
echo ""

# 用 stream copy 拼接，不损失画质
ffmpeg -f concat -safe 0 -i "$LIST_FILE" -c copy -movflags +faststart "$OUTPUT"

echo ""
echo "✅ 完成！输出: $OUTPUT"
echo "   时长: $(ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$OUTPUT" 2>/dev/null || echo '未知') 秒"
