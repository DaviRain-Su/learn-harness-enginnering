#!/usr/bin/env python3
"""Validate and concatenate short MP4 clips into one video.

Fast path uses FFmpeg stream copy when all clips have compatible stream
signatures. --normalize re-encodes video-only clips to the first clip's size
and frame rate before concatenation.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path
from typing import Any


def command_exists(name: str) -> bool:
    return shutil.which(name) is not None


def run(command: list[str], *, capture: bool = False) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        command,
        check=True,
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )


def probe(path: Path) -> dict[str, Any]:
    result = run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            str(path),
        ],
        capture=True,
    )
    return json.loads(result.stdout)


def first_stream(metadata: dict[str, Any], codec_type: str) -> dict[str, Any] | None:
    return next(
        (stream for stream in metadata.get("streams", []) if stream.get("codec_type") == codec_type),
        None,
    )


def stream_signature(metadata: dict[str, Any]) -> tuple[Any, ...]:
    video = first_stream(metadata, "video")
    if video is None:
        raise ValueError("缺少视频流")

    audio = first_stream(metadata, "audio")
    video_signature = (
        video.get("codec_name"),
        video.get("profile"),
        video.get("width"),
        video.get("height"),
        video.get("pix_fmt"),
        video.get("r_frame_rate"),
    )
    audio_signature = None
    if audio is not None:
        audio_signature = (
            audio.get("codec_name"),
            audio.get("sample_rate"),
            audio.get("channels"),
            audio.get("channel_layout"),
        )
    return video_signature, audio_signature


def concat_quote(path: Path) -> str:
    return str(path.resolve()).replace("'", "'\\''")


def write_concat_list(paths: list[Path], destination: Path) -> None:
    lines = ["ffconcat version 1.0"]
    lines.extend(f"file '{concat_quote(path)}'" for path in paths)
    destination.write_text("\n".join(lines) + "\n", encoding="utf-8")


def concatenate(paths: list[Path], output: Path, temp_dir: Path) -> None:
    concat_file = temp_dir / "clips.ffconcat"
    write_concat_list(paths, concat_file)
    run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_file),
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            str(output),
        ]
    )


def parse_frame_rate(value: str | None) -> float:
    if not value or value == "0/0":
        return 30.0
    return float(Fraction(value))


def normalize_clips(
    paths: list[Path], metadata: list[dict[str, Any]], temp_dir: Path
) -> list[Path]:
    first_video = first_stream(metadata[0], "video")
    if first_video is None:
        raise ValueError(f"缺少视频流: {paths[0]}")

    width = int(first_video["width"])
    height = int(first_video["height"])
    fps = parse_frame_rate(first_video.get("r_frame_rate"))
    normalized: list[Path] = []

    for index, source in enumerate(paths, start=1):
        destination = temp_dir / f"normalized-{index:04d}.mp4"
        filter_graph = (
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps={fps:g}"
        )
        run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-i",
                str(source),
                "-vf",
                filter_graph,
                "-an",
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "18",
                "-pix_fmt",
                "yuv420p",
                str(destination),
            ]
        )
        normalized.append(destination)

    return normalized


def format_duration(metadata: dict[str, Any]) -> str:
    raw_duration = metadata.get("format", {}).get("duration")
    if raw_duration is None:
        return "未知"
    return f"{float(raw_duration):.2f} 秒"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="验证并拼接一组 6/10 秒 MP4 镜头。"
    )
    parser.add_argument("clips", nargs="+", type=Path, help="按顺序排列的输入短片")
    parser.add_argument("--output", required=True, type=Path, help="输出 MP4 路径")
    parser.add_argument(
        "--normalize",
        action="store_true",
        help="参数不一致时把视频重编码到第一段的尺寸和帧率",
    )
    parser.add_argument(
        "--drop-audio",
        action="store_true",
        help="明确允许 normalize 时移除现有音轨；该输出不得直接作为 final",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    missing_commands = [name for name in ("ffmpeg", "ffprobe") if not command_exists(name)]
    if missing_commands:
        print(f"错误：缺少命令：{', '.join(missing_commands)}", file=sys.stderr)
        return 2

    clips = [path.resolve() for path in args.clips]
    missing_files = [str(path) for path in clips if not path.is_file()]
    if missing_files:
        print("错误：以下输入文件不存在：", file=sys.stderr)
        print("\n".join(f"- {path}" for path in missing_files), file=sys.stderr)
        return 2

    output = args.output.resolve()
    if output in clips:
        print("错误：输出文件不能同时作为输入文件。", file=sys.stderr)
        return 2
    output.parent.mkdir(parents=True, exist_ok=True)

    try:
        metadata = [probe(path) for path in clips]
        signatures = [stream_signature(item) for item in metadata]
    except (subprocess.CalledProcessError, json.JSONDecodeError, ValueError) as error:
        print(f"错误：无法分析输入短片：{error}", file=sys.stderr)
        return 2

    compatible = all(signature == signatures[0] for signature in signatures[1:])
    has_audio = any(signature[1] is not None for signature in signatures)
    if not compatible and not args.normalize:
        print("错误：短片的编码、尺寸、帧率或音轨不一致。", file=sys.stderr)
        for path, signature in zip(clips, signatures, strict=True):
            print(f"- {path.name}: {signature}", file=sys.stderr)
        print("视频-only 素材可使用 --normalize；有音轨素材还必须显式加 --drop-audio。", file=sys.stderr)
        return 3
    if not compatible and args.normalize and has_audio and not args.drop_audio:
        print(
            "错误：normalize 会移除现有音轨；如确需低层视频标准化，请显式添加 --drop-audio，"
            "并在后续重新混音/mux。",
            file=sys.stderr,
        )
        return 3

    try:
        with tempfile.TemporaryDirectory(
            prefix=".story-to-video-", dir=output.parent
        ) as temporary:
            temp_dir = Path(temporary)
            concat_inputs = clips
            if not compatible:
                concat_inputs = normalize_clips(clips, metadata, temp_dir)
            concatenate(concat_inputs, output, temp_dir)
        output_metadata = probe(output)
    except subprocess.CalledProcessError as error:
        print(f"错误：FFmpeg 执行失败，退出码 {error.returncode}。", file=sys.stderr)
        return error.returncode or 1

    print(f"完成：{output}")
    print(f"镜头数：{len(clips)}")
    print(f"实际时长：{format_duration(output_metadata)}")
    print(f"拼接方式：{'无声标准化后拼接' if not compatible else 'stream copy（无重编码）'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
