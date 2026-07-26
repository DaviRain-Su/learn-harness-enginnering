#!/usr/bin/env python3
"""Render an audio-first cue sheet into a deterministic 48 kHz stereo WAV mix."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

from validate_project import sha256_file


def resolve_within(root: Path, relative: str, label: str) -> Path:
    path = (root / relative).resolve()
    try:
        path.relative_to(root)
    except ValueError as error:
        raise ValueError(f"{label} 逃出项目目录") from error
    return path


def pcm_sha256(path: Path) -> str:
    pcm = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-map",
            "0:a:0",
            "-f",
            "s16le",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-",
        ],
        check=True,
        stdout=subprocess.PIPE,
    ).stdout
    return hashlib.sha256(pcm).hexdigest()


def build_filter(cues: list[dict], duration: float, mix_target: dict) -> str:
    chains = []
    labels = []
    for index, cue in enumerate(cues):
        cue_duration = float(cue["timeline_end_seconds"]) - float(cue["timeline_start_seconds"])
        delay_ms = round(float(cue["timeline_start_seconds"]) * 1000)
        gain_db = float(cue.get("gain_db", 0.0))
        label = f"cue{index}"
        chains.append(
            f"[{index}:a]atrim=start=0:duration={cue_duration:.9f},"
            f"asetpts=PTS-STARTPTS,aresample=48000,"
            f"aformat=sample_fmts=fltp:channel_layouts=stereo,"
            f"volume={gain_db:.6f}dB,adelay={delay_ms}|{delay_ms}[{label}]"
        )
        labels.append(f"[{label}]")
    target_lufs = float(mix_target["target_lufs"])
    peak = float(mix_target["true_peak_db"])
    chains.append(
        f"{''.join(labels)}amix=inputs={len(labels)}:duration=longest:dropout_transition=0,"
        f"apad,atrim=start=0:duration={duration:.9f},"
        f"loudnorm=I={target_lufs}:TP={peak}:LRA=11,"
        "aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo[mix]"
    )
    return ";".join(chains)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="按 approved cue sheet 渲染最终音频 mix。")
    parser.add_argument("project", type=Path)
    parser.add_argument("--output", default="audio/mix/final.wav")
    parser.add_argument("--manifest", default="audio/mix/render-manifest.json")
    parser.add_argument("--no-update-shotlist", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        print("错误：缺少 ffmpeg/ffprobe。", file=sys.stderr)
        return 2
    project = args.project.resolve()
    shotlist_path = project / "shotlist.json"
    try:
        data = json.loads(shotlist_path.read_text(encoding="utf-8"))
        settings = data["project"]
        audio_brief_path = resolve_within(project, settings["audio_brief_path"], "audio_brief")
        audio = json.loads(audio_brief_path.read_text(encoding="utf-8"))
        cues = audio["cues"]
        if settings.get("final_requires_audio") and not cues:
            raise ValueError("有声项目没有 cue")
        output = resolve_within(project, args.output, "audio mix output")
        manifest_path = resolve_within(project, args.manifest, "audio render manifest")
        output.parent.mkdir(parents=True, exist_ok=True)
        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        inputs: list[str] = []
        cue_entries = []
        for cue in cues:
            if cue.get("status") != "approved":
                raise ValueError(f"cue {cue.get('id')} 未 approved")
            asset = resolve_within(project, cue["asset"], f"cue {cue['id']}")
            if not asset.is_file() or sha256_file(asset) != cue["sha256"]:
                raise ValueError(f"cue {cue['id']} 文件/hash 不匹配")
            inputs.extend(["-i", str(asset)])
            cue_entries.append(
                {
                    "cue_id": cue["id"],
                    "type": cue["type"],
                    "version": cue["version"],
                    "path": cue["asset"],
                    "sha256": cue["sha256"],
                    "timeline_start_seconds": cue["timeline_start_seconds"],
                    "timeline_end_seconds": cue["timeline_end_seconds"],
                    "gain_db": cue.get("gain_db", 0.0),
                }
            )
        duration = float(data["timeline"]["planned_duration_seconds"])
        filter_graph = build_filter(cues, duration, audio["mix_target"])
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                *inputs,
                "-filter_complex",
                filter_graph,
                "-map",
                "[mix]",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-c:a",
                "pcm_s16le",
                str(output),
            ],
            check=True,
        )
        manifest = {
            "schema_version": "1.0",
            "version": 1,
            "mixer": "mix_audio.py",
            "project_slug": settings["slug"],
            "timeline_duration_seconds": duration,
            "mix_target": audio["mix_target"],
            "cues": cue_entries,
            "filter_graph": filter_graph,
            "output": {
                "path": str(output.relative_to(project)),
                "sha256": sha256_file(output),
                "pcm_sha256": pcm_sha256(output),
            },
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        manifest_path.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        if not args.no_update_shotlist:
            final = data["final"]
            final["audio_mix_path"] = str(output.relative_to(project))
            final["audio_mix_sha256"] = manifest["output"]["sha256"]
            final["audio_render_manifest_path"] = str(manifest_path.relative_to(project))
            final["audio_render_manifest_sha256"] = sha256_file(manifest_path)
            shotlist_path.write_text(
                json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
    except (KeyError, TypeError, ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f"错误：音频渲染失败：{error}", file=sys.stderr)
        return 1
    print(f"完成音频 mix：{output}")
    print(f"manifest：{manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
