#!/usr/bin/env python3
"""Create a local macOS TTS preview sample for voice approval."""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def run(command: list[str], *, capture: bool = False) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        command,
        check=True,
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="使用 macOS say 生成仅用于音色审批的本地 TTS WAV 样本。"
    )
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--text")
    source.add_argument("--text-file", type=Path)
    parser.add_argument("--voice", default="Tingting")
    parser.add_argument("--rate", type=int, default=175)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--list-voices", action="store_true")
    return parser.parse_args()


def list_voices() -> int:
    if shutil.which("say") is None:
        print("错误：当前系统没有 macOS say。", file=sys.stderr)
        return 2
    result = run(["say", "-v", "?"], capture=True)
    for line in result.stdout.splitlines():
        if "zh_CN" in line or "zh_TW" in line or "zh_HK" in line:
            print(line)
    return 0


def probe_duration(path: Path) -> float:
    result = run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(path),
        ],
        capture=True,
    )
    return float(json.loads(result.stdout)["format"]["duration"])


def main() -> int:
    args = parse_args()
    if args.list_voices:
        return list_voices()

    if args.output is None:
        print("错误：必须提供 --output。", file=sys.stderr)
        return 2
    if args.text is None and args.text_file is None:
        print("错误：必须提供 --text 或 --text-file。", file=sys.stderr)
        return 2
    if args.rate < 80 or args.rate > 500:
        print("错误：--rate 必须在 80–500 之间。", file=sys.stderr)
        return 2

    missing = [name for name in ("say", "ffmpeg", "ffprobe") if shutil.which(name) is None]
    if missing:
        print(f"错误：缺少命令：{', '.join(missing)}", file=sys.stderr)
        return 2

    try:
        text = args.text if args.text is not None else args.text_file.read_text(encoding="utf-8")
    except OSError as error:
        print(f"错误：无法读取文本：{error}", file=sys.stderr)
        return 2
    text = text.strip()
    if not text:
        print("错误：文本不能为空。", file=sys.stderr)
        return 2

    output = args.output.resolve()
    if output.suffix.lower() != ".wav":
        print("错误：预览输出必须使用 .wav。", file=sys.stderr)
        return 2
    output.parent.mkdir(parents=True, exist_ok=True)

    try:
        with tempfile.TemporaryDirectory(prefix=".voice-sample-", dir=output.parent) as temporary:
            aiff = Path(temporary) / "sample.aiff"
            run(["say", "-v", args.voice, "-r", str(args.rate), "-o", str(aiff), "--", text])
            run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-y",
                    "-i",
                    str(aiff),
                    "-ar",
                    "48000",
                    "-ac",
                    "1",
                    "-c:a",
                    "pcm_s16le",
                    str(output),
                ]
            )
        duration = probe_duration(output)
    except (subprocess.CalledProcessError, json.JSONDecodeError, KeyError) as error:
        print(f"错误：音色样本生成失败：{error}", file=sys.stderr)
        return 1

    if duration <= 0 or output.stat().st_size == 0:
        print("错误：输出样本为空。", file=sys.stderr)
        return 3

    print(f"完成音色预览：{output}")
    print(f"voice={args.voice}, rate={args.rate}, duration={duration:.2f}s")
    print("说明：这是 macOS 本地 TTS 预览，只用于音色与节奏审批，不代表商业级最终配音。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
