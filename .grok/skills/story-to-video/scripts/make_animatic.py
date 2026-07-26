#!/usr/bin/env python3
"""Render an audio-driven storyboard animatic from a v2 project."""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from validate_project import probe_media, validate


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
        description="按 v2 编辑时间线生成有声 storyboard animatic。"
    )
    parser.add_argument("project", type=Path, help="包含 shotlist.json 的项目目录")
    parser.add_argument("--output", type=Path, help="默认 final/animatic-with-audio.mp4")
    parser.add_argument("--audio", type=Path, help="覆盖 shotlist timeline.audio_mix_path")
    return parser.parse_args()


def motion_filter(index: int, frame_count: int, width: int, height: int, fps: int) -> str:
    last = max(frame_count - 1, 1)
    mode = (index - 1) % 5
    if mode == 0:
        zoom, x, y = f"1+0.06*on/{last}", "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"
    elif mode == 1:
        zoom, x, y = "1.06", f"(iw-iw/zoom)*on/{last}", "ih/2-(ih/zoom/2)"
    elif mode == 2:
        zoom, x, y = f"1.06-0.06*on/{last}", "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"
    elif mode == 3:
        zoom, x, y = "1.06", f"(iw-iw/zoom)*(1-on/{last})", "ih/2-(ih/zoom/2)"
    else:
        zoom, x, y = "1.05", "iw/2-(iw/zoom/2)", f"(ih-ih/zoom)*on/{last}"
    return (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},"
        f"zoompan=z='{zoom}':x='{x}':y='{y}':d=1:s={width}x{height}:fps={fps},"
        "format=yuv420p"
    )


def duration(path: Path) -> float:
    media = probe_media(path)
    return float(media["format"]["duration"])


def main() -> int:
    args = parse_args()
    project = args.project.resolve()
    errors, warnings = validate(project, "storyboard")
    for warning in warnings:
        print(f"WARN: {warning}")
    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        print("错误：项目未通过 storyboard gate，拒绝生成 animatic。", file=sys.stderr)
        return 2

    missing = [name for name in ("ffmpeg", "ffprobe") if shutil.which(name) is None]
    if missing:
        print(f"错误：缺少命令：{', '.join(missing)}", file=sys.stderr)
        return 2

    shotlist = json.loads((project / "shotlist.json").read_text(encoding="utf-8"))
    project_settings = shotlist["project"]
    fps = int(project_settings["frame_rate"])
    width = int(project_settings["resolution"]["width"])
    height = int(project_settings["resolution"]["height"])
    shots = shotlist["shots"]

    if any(float(shot["edit"]["transition_in"]["overlap_seconds"]) != 0 for shot in shots):
        print("错误：当前 animatic renderer 只支持无 overlap 的 cut；不能静默忽略转场。", file=sys.stderr)
        return 2

    output = (args.output or (project / "final/animatic-with-audio.mp4")).resolve()
    clips_dir = project / "animatic/clips"
    clips_dir.mkdir(parents=True, exist_ok=True)
    output.parent.mkdir(parents=True, exist_ok=True)

    audio_relative = shotlist.get("timeline", {}).get("audio_mix_path")
    audio = args.audio.resolve() if args.audio else (project / audio_relative).resolve()
    requires_audio = project_settings.get("final_requires_audio") is True
    if requires_audio and not audio.is_file():
        print(f"错误：有声 animatic 必须先提供 rough audio mix：{audio}", file=sys.stderr)
        return 2

    clips: list[Path] = []
    expected_duration = float(shotlist["timeline"]["planned_duration_seconds"])
    try:
        for index, shot in enumerate(shots, start=1):
            frame_relative = shot["artifacts"].get("first_frame")
            if not isinstance(frame_relative, str):
                raise ValueError(f"{shot['id']} 缺少 artifacts.first_frame")
            frame = (project / frame_relative).resolve()
            if not frame.is_file():
                raise ValueError(f"首帧不存在：{frame_relative}")
            shot_duration = float(shot["edit"]["timeline_duration_seconds"])
            frame_count = round(shot_duration * fps)
            if frame_count <= 0:
                raise ValueError(f"{shot['id']} 时间线时长无效")
            clip = clips_dir / f"{shot['id']}.mp4"
            run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-y",
                    "-loop",
                    "1",
                    "-i",
                    str(frame),
                    "-vf",
                    motion_filter(index, frame_count, width, height, fps),
                    "-frames:v",
                    str(frame_count),
                    "-an",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "medium",
                    "-crf",
                    "18",
                    "-pix_fmt",
                    "yuv420p",
                    "-movflags",
                    "+faststart",
                    str(clip),
                ]
            )
            clips.append(clip)
            print(f"生成 storyboard 镜头：{clip.name}")

        with tempfile.TemporaryDirectory(prefix=".animatic-", dir=output.parent) as temporary:
            silent = Path(temporary) / "silent.mp4"
            stitch_script = Path(__file__).with_name("stitch_clips.py")
            run([sys.executable, str(stitch_script), "--output", str(silent), *(str(clip) for clip in clips)])
            silent_duration = duration(silent)
            tolerance = max(0.25, 1 / fps)
            if abs(silent_duration - expected_duration) > tolerance:
                raise ValueError(
                    f"silent animatic {silent_duration:.2f}s 与时间线 {expected_duration:.2f}s 不符"
                )

            if audio.is_file():
                audio_duration = duration(audio)
                if abs(audio_duration - expected_duration) > tolerance:
                    raise ValueError(
                        f"rough audio {audio_duration:.2f}s 与时间线 {expected_duration:.2f}s 不符"
                    )
                run(
                    [
                        "ffmpeg",
                        "-v",
                        "error",
                        "-y",
                        "-i",
                        str(silent),
                        "-i",
                        str(audio),
                        "-map",
                        "0:v:0",
                        "-map",
                        "1:a:0",
                        "-c:v",
                        "copy",
                        "-c:a",
                        "aac",
                        "-b:a",
                        "192k",
                        "-ar",
                        "48000",
                        "-ac",
                        "2",
                        "-t",
                        f"{expected_duration:.6f}",
                        "-movflags",
                        "+faststart",
                        str(output),
                    ]
                )
            else:
                shutil.copy2(silent, output)
    except (KeyError, ValueError, subprocess.CalledProcessError, json.JSONDecodeError) as error:
        print(f"错误：animatic 生成失败：{error}", file=sys.stderr)
        return 1

    media = probe_media(output)
    has_audio = any(stream.get("codec_type") == "audio" for stream in media.get("streams", []))
    if requires_audio and not has_audio:
        print("错误：输出缺少 audio stream。", file=sys.stderr)
        return 3

    print(f"完成 storyboard animatic：{output}")
    print(f"镜头数：{len(clips)}，时长：{duration(output):.2f}s，audio={has_audio}")
    print("说明：该产物只用于节奏、构图和声音时机审批，不批准真实动作或最终视觉。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
