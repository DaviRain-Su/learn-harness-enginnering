#!/usr/bin/env python3
"""Measure final AV media and write a hash-bound mechanical QA report."""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

from validate_project import (
    measure_loudness,
    probe_media,
    scan_visual_media,
    sha256_file,
    stream_duration,
    stream_frame_rate,
    validate,
)


def resolve_within(root: Path, relative: str, label: str) -> Path:
    path = (root / relative).resolve()
    try:
        path.relative_to(root)
    except ValueError as error:
        raise ValueError(f"{label} 逃出项目目录") from error
    return path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="检查最终 AV、render lineage、响度与冻结/黑帧，并写机械 QA report。"
    )
    parser.add_argument("project", type=Path)
    parser.add_argument("--checked-by", required=True)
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
        print("错误：项目未通过 batch gate，拒绝生成 Final QA report。", file=sys.stderr)
        return 2
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        print("错误：缺少 ffmpeg/ffprobe。", file=sys.stderr)
        return 2

    shotlist_path = project / "shotlist.json"
    data = json.loads(shotlist_path.read_text(encoding="utf-8"))
    final = data["final"]
    try:
        output = resolve_within(project, final["real_video_path"], "final.real_video_path")
        audio_mix = resolve_within(project, final["audio_mix_path"], "final.audio_mix_path")
        manifest_path = resolve_within(
            project, final["render_manifest_path"], "final.render_manifest_path"
        )
        report_path = resolve_within(
            project, final["mechanical_qa_report_path"], "final.mechanical_qa_report_path"
        )
    except (KeyError, TypeError, ValueError) as error:
        print(f"错误：QA 路径无效：{error}", file=sys.stderr)
        return 2

    checks: dict[str, str] = {}
    failures: list[str] = []

    def check(name: str, passed: bool, message: str) -> None:
        checks[name] = "pass" if passed else "fail"
        if not passed:
            failures.append(f"{name}: {message}")

    if not output.is_file():
        print(f"错误：final 不存在：{output}", file=sys.stderr)
        return 2
    media = probe_media(output)
    streams = media.get("streams", [])
    videos = [stream for stream in streams if stream.get("codec_type") == "video"]
    audios = [stream for stream in streams if stream.get("codec_type") == "audio"]
    video = videos[0] if videos else {}
    audio = audios[0] if audios else {}
    format_duration = float(media.get("format", {}).get("duration", 0))
    settings = data["project"]
    expected_duration = float(data["timeline"]["planned_duration_seconds"])
    fps = stream_frame_rate(video)

    decode = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(output), "-f", "null", "-"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
    )
    check("full_decode", decode.returncode == 0, decode.stderr)
    check("video_stream", bool(videos), "missing video stream")
    check("audio_stream", bool(audios), "missing audio stream")
    check(
        "resolution",
        video.get("width") == settings["resolution"]["width"]
        and video.get("height") == settings["resolution"]["height"],
        "resolution mismatch",
    )
    check(
        "frame_rate_timebase",
        fps is not None and abs(fps - float(settings["frame_rate"])) <= 1e-3,
        "frame rate mismatch",
    )
    tolerance = max(0.25, 1 / float(settings["frame_rate"]))
    check(
        "duration",
        abs(format_duration - expected_duration) <= tolerance,
        "timeline duration mismatch",
    )

    audio_duration = stream_duration(audio, format_duration) if audio else None
    video_duration = stream_duration(video, format_duration) if video else None
    av_delta = (
        abs(video_duration - audio_duration)
        if video_duration is not None and audio_duration is not None
        else None
    )
    audio_brief = json.loads(
        (project / settings["audio_brief_path"]).read_text(encoding="utf-8")
    )
    mix_target = audio_brief["mix_target"]
    check(
        "sample_rate_channels",
        bool(audio)
        and audio.get("sample_rate") == str(mix_target["sample_rate_hz"])
        and audio.get("channels") in {1, 2},
        "sample rate/channels mismatch",
    )
    check(
        "av_duration_sync",
        av_delta is not None and av_delta <= float(mix_target["av_duration_tolerance_seconds"]),
        "A/V duration mismatch",
    )
    loudness = measure_loudness(output) if audio else None
    check("non_silent_audio", loudness is not None, "silent or unmeasurable audio")
    check(
        "loudness_true_peak",
        loudness is not None
        and abs(loudness[0] - float(mix_target["target_lufs"])) <= 2.0
        and loudness[1] <= float(mix_target["true_peak_db"]),
        "loudness/peak outside target",
    )

    visual_ok, visual_message = scan_visual_media(output)
    check("black_and_freeze_scan", visual_ok, visual_message)

    lineage_ok = True
    if not manifest_path.is_file() or not audio_mix.is_file():
        lineage_ok = False
    else:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest_audio = manifest.get("audio_mix", {})
        expected_cues = [
            {
                "cue_id": cue["id"],
                "type": cue["type"],
                "version": cue["version"],
                "path": cue["asset"],
                "sha256": cue["sha256"],
            }
            for cue in audio_brief.get("cues", [])
        ]
        sample_approval = audio_brief.get("voice", {}).get("sample_approval", {})
        approved_sample = sample_approval.get("approved_sample", {})
        expected_voice = {
            "required": audio_brief.get("voice", {}).get("required"),
            "provider": sample_approval.get("approved_provider"),
            "voice": sample_approval.get("approved_voice"),
            "approved_sample": {
                "path": approved_sample.get("path"),
                "sha256": approved_sample.get("sha256"),
            },
        }
        lineage_ok = (
            manifest.get("output", {}).get("path") == final["real_video_path"]
            and manifest.get("output", {}).get("sha256") == sha256_file(output)
            and manifest_audio.get("path") == final["audio_mix_path"]
            and manifest_audio.get("sha256") == sha256_file(audio_mix)
            and manifest_audio.get("audio_render_manifest", {}).get("path")
            == final["audio_render_manifest_path"]
            and manifest_audio.get("audio_render_manifest", {}).get("sha256")
            == final["audio_render_manifest_sha256"]
            and manifest_audio.get("cue_inputs") == expected_cues
            and manifest_audio.get("voice_selection") == expected_voice
            and [item.get("shot_id") for item in manifest.get("shots", [])]
            == [shot.get("id") for shot in data["shots"]]
        )
    check("render_manifest_lineage", lineage_ok, "render manifest lineage mismatch")

    integrated_lufs = loudness[0] if loudness else None
    true_peak_db = loudness[1] if loudness else None
    report = {
        "schema_version": "1.0",
        "status": "pass" if not failures else "fail",
        "final_video": {
            "path": final["real_video_path"],
            "sha256": sha256_file(output),
        },
        "checks": checks,
        "measurements": {
            "duration_seconds": format_duration,
            "width": video.get("width"),
            "height": video.get("height"),
            "frame_rate": fps,
            "sample_rate_hz": int(audio["sample_rate"]) if audio else None,
            "channels": audio.get("channels") if audio else None,
            "integrated_lufs": integrated_lufs,
            "true_peak_db": true_peak_db,
            "av_duration_delta_seconds": av_delta,
        },
        "failures": failures,
        "checked_by": args.checked_by,
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    final["mechanical_qa_report_sha256"] = sha256_file(report_path)
    final["mechanical_qa_status"] = report["status"]
    final["audio_metrics"] = {
        "integrated_lufs": integrated_lufs,
        "true_peak_db": true_peak_db,
    }
    shotlist_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if failures:
        for failure in failures:
            print(f"FAIL: {failure}", file=sys.stderr)
        return 1
    print(f"PASS: final mechanical QA → {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
