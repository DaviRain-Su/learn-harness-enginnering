#!/usr/bin/env python3
"""Render a cut-only v2 timeline, mux its approved audio mix, and write lineage."""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from validate_project import probe_media, sha256_file, validate


def run(command: list[str], *, capture: bool = False) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        command,
        check=True,
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )


def media_duration(path: Path) -> float:
    return float(probe_media(path)["format"]["duration"])


def resolve_within(root: Path, relative: str, label: str) -> Path:
    path = (root / relative).resolve()
    try:
        path.relative_to(root)
    except ValueError as error:
        raise ValueError(f"{label} 逃出项目目录") from error
    return path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="按 shotlist v2 的 source in/out 渲染 cut-only 时间线并 mux 音频。"
    )
    parser.add_argument("project", type=Path)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    project = args.project.resolve()
    errors, warnings = validate(project, "batch")
    for warning in warnings:
        print(f"WARN: {warning}")
    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        print("错误：项目未通过 batch gate，拒绝渲染。", file=sys.stderr)
        return 2

    missing = [name for name in ("ffmpeg", "ffprobe") if shutil.which(name) is None]
    if missing:
        print(f"错误：缺少命令：{', '.join(missing)}", file=sys.stderr)
        return 2

    shotlist_path = project / "shotlist.json"
    data = json.loads(shotlist_path.read_text(encoding="utf-8"))
    settings = data["project"]
    audio_brief_path = resolve_within(project, settings["audio_brief_path"], "project.audio_brief_path")
    audio_brief = json.loads(audio_brief_path.read_text(encoding="utf-8"))
    width = int(settings["resolution"]["width"])
    height = int(settings["resolution"]["height"])
    fps = int(settings["frame_rate"])
    expected_duration = float(data["timeline"]["planned_duration_seconds"])
    tolerance = max(0.25, 1 / fps)

    for shot in data["shots"]:
        transition = shot["edit"]["transition_in"]
        if transition["type"] != "cut" or float(transition["overlap_seconds"]) != 0:
            print(
                f"错误：{shot['id']} 使用当前 renderer 不支持的转场。只支持 cut/0 overlap。",
                file=sys.stderr,
            )
            return 2

    try:
        output = resolve_within(project, data["final"]["real_video_path"], "final.real_video_path")
        audio = resolve_within(project, data["timeline"]["audio_mix_path"], "timeline.audio_mix_path")
        audio_render_manifest = resolve_within(
            project,
            data["final"]["audio_render_manifest_path"],
            "final.audio_render_manifest_path",
        )
        manifest_path = resolve_within(
            project, data["final"]["render_manifest_path"], "final.render_manifest_path"
        )
    except (KeyError, TypeError, ValueError) as error:
        print(f"错误：输出路径无效：{error}", file=sys.stderr)
        return 2
    edited_dir = project / "edited"
    output.parent.mkdir(parents=True, exist_ok=True)
    edited_dir.mkdir(parents=True, exist_ok=True)

    if settings.get("final_requires_audio") and not audio.is_file():
        print(f"错误：缺少最终音频 mix：{audio}", file=sys.stderr)
        return 2
    if settings.get("final_requires_audio"):
        expected_audio_manifest_sha = data["final"].get("audio_render_manifest_sha256")
        if (
            not audio_render_manifest.is_file()
            or sha256_file(audio_render_manifest) != expected_audio_manifest_sha
        ):
            print("错误：缺少或篡改 audio render manifest。", file=sys.stderr)
            return 2

    manifest_shots: list[dict] = []
    edited_clips: list[Path] = []
    try:
        for shot in data["shots"]:
            shot_id = shot["id"]
            artifacts = shot["artifacts"]
            relative_clip = artifacts.get("real_clip")
            recorded_clip_sha = artifacts.get("real_clip_sha256")
            if not isinstance(relative_clip, str) or not relative_clip:
                raise ValueError(f"{shot_id} 缺少 real_clip")
            source = (project / relative_clip).resolve()
            try:
                source.relative_to(project)
            except ValueError as error:
                raise ValueError(f"{shot_id} real_clip 逃出项目目录") from error
            if not source.is_file():
                raise ValueError(f"{shot_id} real_clip 不存在")
            actual_source_sha = sha256_file(source)
            if recorded_clip_sha not in {actual_source_sha, f"sha256:{actual_source_sha}"}:
                raise ValueError(f"{shot_id} real_clip hash 不匹配")

            edit = shot["edit"]
            source_in = float(edit["source_in_seconds"])
            source_out = float(edit["source_out_seconds"])
            duration = float(edit["timeline_duration_seconds"])
            edited = edited_dir / f"{shot_id}.mp4"
            run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-y",
                    "-i",
                    str(source),
                    "-ss",
                    f"{source_in:.6f}",
                    "-t",
                    f"{duration:.6f}",
                    "-an",
                    "-vf",
                    (
                        f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
                        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,"
                        f"setsar=1,fps={fps},format=yuv420p"
                    ),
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
                    str(edited),
                ]
            )
            actual_edited_duration = media_duration(edited)
            if abs(actual_edited_duration - duration) > tolerance:
                raise ValueError(
                    f"{shot_id} edited clip {actual_edited_duration:.2f}s 与计划 {duration:.2f}s 不符"
                )
            edited_sha = sha256_file(edited)
            artifacts["edited_clip"] = str(edited.relative_to(project))
            artifacts["edited_clip_sha256"] = edited_sha
            edited_clips.append(edited)
            manifest_shots.append(
                {
                    "shot_id": shot_id,
                    "real_clip": {"path": relative_clip, "sha256": actual_source_sha},
                    "edit": {
                        "source_in_seconds": source_in,
                        "source_out_seconds": source_out,
                        "timeline_start_seconds": float(edit["timeline_start_seconds"]),
                        "timeline_end_seconds": float(edit["timeline_end_seconds"]),
                    },
                    "edited_clip": {
                        "path": str(edited.relative_to(project)),
                        "sha256": edited_sha,
                    },
                }
            )

        with tempfile.TemporaryDirectory(prefix=".timeline-", dir=output.parent) as temporary:
            silent = Path(temporary) / "silent.mp4"
            stitch_script = Path(__file__).with_name("stitch_clips.py")
            run([sys.executable, str(stitch_script), "--output", str(silent), *(str(path) for path in edited_clips)])
            silent_duration = media_duration(silent)
            if abs(silent_duration - expected_duration) > tolerance:
                raise ValueError(
                    f"silent render {silent_duration:.2f}s 与时间线 {expected_duration:.2f}s 不符"
                )

            if audio.is_file():
                audio_duration = media_duration(audio)
                if abs(audio_duration - expected_duration) > tolerance:
                    raise ValueError(
                        f"audio mix {audio_duration:.2f}s 与时间线 {expected_duration:.2f}s 不符"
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

        audio_sha = sha256_file(audio) if audio.is_file() else None
        cue_inputs = []
        for cue in audio_brief.get("cues", []):
            cue_inputs.append(
                {
                    "cue_id": cue["id"],
                    "type": cue["type"],
                    "version": cue["version"],
                    "path": cue["asset"],
                    "sha256": cue["sha256"],
                }
            )
        sample_approval = audio_brief.get("voice", {}).get("sample_approval", {})
        approved_sample = sample_approval.get("approved_sample", {})
        voice_selection = {
            "required": audio_brief.get("voice", {}).get("required"),
            "provider": sample_approval.get("approved_provider"),
            "voice": sample_approval.get("approved_voice"),
            "approved_sample": {
                "path": approved_sample.get("path"),
                "sha256": approved_sample.get("sha256"),
            },
        }
        output_sha = sha256_file(output)
        manifest = {
            "schema_version": "1.0",
            "renderer": "render_timeline.py",
            "project_slug": settings["slug"],
            "frame_rate": fps,
            "resolution": {"width": width, "height": height},
            "transition_support": "cut_only",
            "shots": manifest_shots,
            "audio_mix": {
                "path": str(audio.relative_to(project)) if audio.is_file() else None,
                "sha256": audio_sha,
                "audio_render_manifest": {
                    "path": str(audio_render_manifest.relative_to(project)),
                    "sha256": sha256_file(audio_render_manifest),
                },
                "cue_inputs": cue_inputs,
                "voice_selection": voice_selection,
            },
            "output": {"path": str(output.relative_to(project)), "sha256": output_sha},
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        manifest_sha = sha256_file(manifest_path)
    except (KeyError, ValueError, OSError, subprocess.CalledProcessError, json.JSONDecodeError) as error:
        print(f"错误：时间线渲染失败：{error}", file=sys.stderr)
        return 1

    final = data["final"]
    final["audio_mix_path"] = str(audio.relative_to(project)) if audio.is_file() else None
    final["audio_mix_sha256"] = audio_sha
    final["render_manifest_sha256"] = manifest_sha
    final["has_video_stream"] = True
    final["has_audio_stream"] = audio.is_file()
    shotlist_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"完成真实时间线渲染：{output}")
    print(f"manifest：{manifest_path}")
    print(f"镜头数：{len(edited_clips)}，时长：{media_duration(output):.2f}s，audio={audio.is_file()}")
    print("说明：当前 renderer 只支持 cut；复杂转场会在渲染前被拒绝。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
