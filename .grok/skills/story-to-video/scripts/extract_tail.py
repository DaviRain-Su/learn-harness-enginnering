#!/usr/bin/env python3
"""Extract a reproducible tail frame and bind it to its real source clip."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from fractions import Fraction
from pathlib import Path

from validate_project import sha256_file


def resolve_within(root: Path, relative: str, label: str) -> Path:
    path = (root / relative).resolve()
    try:
        path.relative_to(root)
    except ValueError as error:
        raise ValueError(f"{label} 逃出项目目录") from error
    return path


def frame_pixels(path: Path) -> tuple[str, int, int]:
    probe = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "json",
            str(path),
        ],
        check=True,
        text=True,
        capture_output=True,
    )
    stream = json.loads(probe.stdout)["streams"][0]
    pixels = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-frames:v",
            "1",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-",
        ],
        check=True,
        stdout=subprocess.PIPE,
    ).stdout
    return hashlib.sha256(pixels).hexdigest(), int(stream["width"]), int(stream["height"])


def extract_frame(source: Path, timestamp: float, output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-ss",
            f"{timestamp:.9f}",
            "-i",
            str(source),
            "-frames:v",
            "1",
            "-update",
            "1",
            str(output),
        ],
        check=True,
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="从真实视频提取并绑定稳定 tail frame。")
    parser.add_argument("project", type=Path)
    parser.add_argument("shot_id")
    parser.add_argument("--timestamp", type=float)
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
        shot = next(item for item in data["shots"] if item["id"] == args.shot_id)
        artifacts = shot["artifacts"]
        source = resolve_within(project, artifacts["real_clip"], "real_clip")
        if sha256_file(source) != artifacts["real_clip_sha256"]:
            raise ValueError("real clip hash 不匹配")
        fps = float(Fraction(data["project"]["timebase"])) ** -1
        edit = shot["edit"]
        timestamp = (
            args.timestamp
            if args.timestamp is not None
            else float(edit["source_out_seconds"]) - 1.0 / fps
        )
        timestamp = round(timestamp * fps) / fps
        if timestamp < float(edit["source_in_seconds"]) or timestamp > float(edit["source_out_seconds"]):
            raise ValueError("tail timestamp 必须位于 approved edit window")
        tail_relative = artifacts.get("tail_frame") or (
            f"chains/{shot['chain']['chain_id']}/tail-{shot['id']}.png"
        )
        tail = resolve_within(project, tail_relative, "tail_frame")
        extract_frame(source, timestamp, tail)
        pixel_sha, width, height = frame_pixels(tail)
        manifest_relative = (
            artifacts.get("tail_extraction_manifest")
            or f"chains/{shot['chain']['chain_id']}/tail-{shot['id']}.manifest.json"
        )
        manifest_path = resolve_within(project, manifest_relative, "tail_extraction_manifest")
        manifest = {
            "schema_version": "1.0",
            "version": 1,
            "extractor": "extract_tail.py",
            "shot_id": shot["id"],
            "source_clip": {
                "path": artifacts["real_clip"],
                "sha256": artifacts["real_clip_sha256"],
            },
            "timestamp_seconds": timestamp,
            "tail_frame": {
                "path": tail_relative,
                "sha256": sha256_file(tail),
                "pixel_sha256": pixel_sha,
                "width": width,
                "height": height,
            },
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        manifest_path.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        artifacts["tail_frame"] = tail_relative
        artifacts["tail_frame_sha256"] = manifest["tail_frame"]["sha256"]
        artifacts["tail_extraction_manifest"] = manifest_relative
        artifacts["tail_extraction_manifest_sha256"] = sha256_file(manifest_path)
        shot["status"]["tail_frame"] = "qa_passed"
        shotlist_path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    except (KeyError, StopIteration, ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f"错误：tail 提取失败：{error}", file=sys.stderr)
        return 1
    print(f"完成：{tail}")
    print(f"manifest：{manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
