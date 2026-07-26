#!/usr/bin/env python3
"""Validate a story-to-video v2 project and its production gates."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from fractions import Fraction
from pathlib import Path
from typing import Any

MODES = {"structure": 0, "storyboard": 1, "batch": 2, "final": 3}
GATE_KEYS = (
    "audio",
    "style",
    "reference_pack",
    "storyboard",
    "capability",
    "pilot",
    "batch",
    "final",
)
APPROVED_GATE_STATUS = {
    "audio": "approved",
    "style": "approved",
    "reference_pack": "approved",
    "storyboard": "approved",
    "capability": "passed",
    "pilot": "approved",
    "batch": "approved",
    "final": "approved",
}
VALID_GATE_STATUSES = {
    "pending",
    "approved",
    "passed",
    "rejected",
    "revoked",
    "blocked",
}
VALID_CHAIN_MODES = {"reset", "continue", "cutaway"}
VALID_TRANSITIONS = {"cut", "crossfade", "dissolve", "fade_in", "fade_out"}
REQUIRED_HUMAN_CHECKS = {
    "visual_medium_consistency",
    "character_identity_consistency",
    "scene_geometry_consistency",
    "prop_ownership_continuity",
    "action_and_screen_direction",
    "voice_timbre_matches_sample",
    "speech_intelligibility_and_pronunciation",
    "music_sfx_balance",
    "subtitle_sync",
}
REQUIRED_MECHANICAL_CHECKS = {
    "full_decode",
    "video_stream",
    "audio_stream",
    "resolution",
    "frame_rate_timebase",
    "duration",
    "sample_rate_channels",
    "av_duration_sync",
    "non_silent_audio",
    "loudness_true_peak",
    "black_and_freeze_scan",
    "render_manifest_lineage",
}
SHA256_PATTERN = re.compile(r"^[0-9a-f]{64}$")
PLACEHOLDER_TEXT = {
    "",
    "待定义",
    "to_be_selected",
    "由作者或用户自由描述的视觉风格",
    "具体描述媒介、人物渲染、材质、色彩、灯光、镜头与特效强度",
}


class Validator:
    def __init__(self, root: Path, mode: str) -> None:
        self.root = root.resolve()
        self.mode = mode
        self.level = MODES[mode]
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.linked: dict[str, Any] = {}
        self.validated_generation_receipts: set[str] = set()
        self.validated_tail_manifests: set[str] = set()
        self.validated_first_frame_receipts: set[str] = set()

    def error(self, location: str, message: str) -> None:
        self.errors.append(f"{location}: {message}")

    def warn(self, location: str, message: str) -> None:
        self.warnings.append(f"{location}: {message}")

    def require_file(self, relative: str, location: str) -> Path | None:
        path = (self.root / relative).resolve()
        try:
            path.relative_to(self.root)
        except ValueError:
            self.error(location, "路径逃出项目目录")
            return None
        if not path.is_file():
            self.error(location, f"文件不存在：{relative}")
            return None
        return path


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def video_request_fingerprint(
    workflow_command: str,
    image_sha256: str,
    prompt: str,
    duration: int,
    resolution_name: str,
) -> str:
    payload = {
        "workflow": workflow_command,
        "image_sha256": normalize_sha(image_sha256),
        "prompt": " ".join(prompt.split()),
        "duration": duration,
        "resolution_name": resolution_name,
    }
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def continuation_request_fingerprint(
    workflow_command: str,
    input_tail_sha256: str,
    reference_inputs: list[dict[str, Any]],
    prompt: str,
    aspect_ratio: str,
) -> str:
    payload = {
        "workflow": workflow_command,
        "input_tail_sha256": normalize_sha(input_tail_sha256),
        "reference_inputs": [
            {
                "reference_id": item.get("reference_id"),
                "version": item.get("version"),
                "sha256": normalize_sha(item.get("sha256")),
            }
            for item in reference_inputs
        ],
        "prompt": " ".join(prompt.split()),
        "aspect_ratio": aspect_ratio,
    }
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def production_plan_fingerprint(data: dict[str, Any]) -> str:
    """Hash only the approved creative/edit plan, excluding mutable generation state."""
    plan_shots = []
    for shot in data.get("shots", []):
        if not isinstance(shot, dict):
            plan_shots.append(shot)
            continue
        generation = shot.get("generation", {})
        artifacts = shot.get("artifacts", {})
        lineage = shot.get("lineage", {})
        plan_shots.append(
            {
                "id": shot.get("id"),
                "sequence_id": shot.get("sequence_id"),
                "story_beat": shot.get("story_beat"),
                "character_ids": shot.get("character_ids"),
                "location_id": shot.get("location_id"),
                "consumes": shot.get("consumes"),
                "generation": {
                    "duration_seconds": generation.get("duration_seconds"),
                    "resolution_name": generation.get("resolution_name"),
                    "first_frame_prompt": generation.get("first_frame_prompt"),
                    "motion_prompt": generation.get("motion_prompt"),
                },
                "edit": shot.get("edit"),
                "audio": shot.get("audio"),
                "chain": shot.get("chain"),
                "storyboard_frame": {
                    "path": artifacts.get("first_frame"),
                    "sha256": normalize_sha(artifacts.get("first_frame_sha256")),
                },
                "lineage_plan": {
                    "root_reference_ids": lineage.get("root_reference_ids"),
                    "is_native_continuation": lineage.get("is_native_continuation"),
                    "continuity_method": lineage.get("continuity_method"),
                },
            }
        )
    payload = {
        "schema_version": data.get("schema_version"),
        "project": data.get("project"),
        "timeline": data.get("timeline"),
        "shots": plan_shots,
    }
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def close_enough(left: float, right: float, tolerance: float) -> bool:
    return abs(left - right) <= tolerance


def normalize_sha(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    return value[7:] if value.startswith("sha256:") else value


def meaningful_text(value: Any) -> bool:
    return isinstance(value, str) and value.strip() not in PLACEHOLDER_TEXT


def load_shotlist(validator: Validator) -> dict[str, Any] | None:
    path = validator.root / "shotlist.json"
    if not path.is_file():
        validator.error("shotlist.json", "文件不存在")
        return None
    try:
        data = read_json(path)
    except (OSError, json.JSONDecodeError) as error:
        validator.error("shotlist.json", f"无法读取 JSON：{error}")
        return None
    if not isinstance(data, dict):
        validator.error("shotlist.json", "顶层必须是对象")
        return None
    return data


def validate_project_settings(v: Validator, data: dict[str, Any]) -> tuple[float, float]:
    if data.get("schema_version") != "2.0":
        v.error("schema_version", "必须为 2.0")

    project = data.get("project")
    if not isinstance(project, dict):
        v.error("project", "必须是对象")
        return 24.0, 0.25

    for key in (
        "slug",
        "title",
        "target_timeline_duration_seconds",
        "aspect_ratio",
        "resolution",
        "frame_rate",
        "timebase",
        "language",
        "final_requires_audio",
        "style_profile_path",
        "reference_pack_path",
        "audio_brief_path",
    ):
        if key not in project:
            v.error(f"project.{key}", "缺少必填字段")

    fps_raw = project.get("frame_rate", 24)
    fps = float(fps_raw) if is_number(fps_raw) and fps_raw > 0 else 24.0
    if fps_raw != fps_raw or not is_number(fps_raw) or fps_raw <= 0:
        v.error("project.frame_rate", "必须是正数")

    timebase = project.get("timebase")
    if isinstance(timebase, str):
        try:
            timebase_value = float(Fraction(timebase))
            if not close_enough(timebase_value, 1.0 / fps, 1e-6):
                v.error("project.timebase", "必须与 frame_rate 互为倒数")
        except (ValueError, ZeroDivisionError):
            v.error("project.timebase", "必须是合法分数，例如 1/24")
    else:
        v.error("project.timebase", "必须是字符串分数")

    resolution = project.get("resolution")
    if not isinstance(resolution, dict):
        v.error("project.resolution", "必须是对象")
    else:
        if resolution.get("name") not in {"480p", "720p"}:
            v.error("project.resolution.name", "只能为 480p 或 720p")
        for key in ("width", "height"):
            value = resolution.get(key)
            if not isinstance(value, int) or isinstance(value, bool) or value <= 0 or value % 2:
                v.error(f"project.resolution.{key}", "必须是正偶数")

    target = project.get("target_timeline_duration_seconds")
    if not is_number(target) or target <= 0:
        v.error("project.target_timeline_duration_seconds", "必须是正数")

    if project.get("final_requires_audio") is not True:
        v.error("project.final_requires_audio", "Story-to-video v2 的 production final 必须为 true")

    tolerance = max(0.25, 1.0 / fps)
    return fps, tolerance


def validate_shots(v: Validator, data: dict[str, Any], fps: float, tolerance: float) -> None:
    shots = data.get("shots")
    if not isinstance(shots, list) or not shots:
        v.error("shots", "必须是非空数组")
        return

    ids: list[str] = []
    shot_by_id: dict[str, dict[str, Any]] = {}
    previous: dict[str, Any] | None = None
    chain_lengths: dict[str, int] = {}
    chain_last: dict[str, tuple[str, int]] = {}

    for index, shot in enumerate(shots):
        location = f"shots[{index}]"
        if not isinstance(shot, dict):
            v.error(location, "必须是对象")
            continue

        shot_id = shot.get("id")
        if not isinstance(shot_id, str) or not shot_id:
            v.error(f"{location}.id", "必须是非空字符串")
            continue
        if shot_id in shot_by_id:
            v.error(f"{location}.id", f"重复 id：{shot_id}")
        ids.append(shot_id)
        shot_by_id[shot_id] = shot

        generation = shot.get("generation")
        if not isinstance(generation, dict):
            v.error(f"{location}.generation", "必须是对象")
            continue
        duration = generation.get("duration_seconds")
        if duration not in {6, 10}:
            v.error(f"{location}.generation.duration_seconds", "只能为 6 或 10")
        project_resolution = data.get("project", {}).get("resolution", {}).get("name")
        if generation.get("resolution_name") != project_resolution:
            v.error(f"{location}.generation.resolution_name", "必须与项目分辨率名称一致")

        edit = shot.get("edit")
        if not isinstance(edit, dict):
            v.error(f"{location}.edit", "必须是对象")
            continue
        numeric_fields = (
            "source_in_seconds",
            "source_out_seconds",
            "playback_rate",
            "timeline_start_seconds",
            "timeline_end_seconds",
            "timeline_duration_seconds",
        )
        for field in numeric_fields:
            if not is_number(edit.get(field)):
                v.error(f"{location}.edit.{field}", "必须是有限数字")
        if not all(is_number(edit.get(field)) for field in numeric_fields):
            continue

        source_in = float(edit["source_in_seconds"])
        source_out = float(edit["source_out_seconds"])
        rate = float(edit["playback_rate"])
        start = float(edit["timeline_start_seconds"])
        end = float(edit["timeline_end_seconds"])
        timeline_duration = float(edit["timeline_duration_seconds"])

        if source_in < 0 or source_out <= source_in or (is_number(duration) and source_out > float(duration) + tolerance):
            v.error(f"{location}.edit", "必须满足 0 <= source_in < source_out <= generation duration")
        if rate <= 0:
            v.error(f"{location}.edit.playback_rate", "必须大于 0")
        if start < 0 or end <= start:
            v.error(f"{location}.edit", "必须满足 0 <= timeline_start < timeline_end")
        if not close_enough(timeline_duration, end - start, tolerance):
            v.error(f"{location}.edit.timeline_duration_seconds", "必须等于 timeline_end - timeline_start")
        if rate > 0 and not close_enough(timeline_duration, (source_out - source_in) / rate, tolerance):
            v.error(f"{location}.edit", "时间线时长必须等于源区间长度除以 playback_rate")

        for field in (
            "source_in_seconds",
            "source_out_seconds",
            "timeline_start_seconds",
            "timeline_end_seconds",
        ):
            value = float(edit[field])
            snapped = round(value * fps) / fps
            if abs(value - snapped) > 1e-6:
                v.error(f"{location}.edit.{field}", "必须精确对齐项目帧边界")

        transition = edit.get("transition_in")
        if not isinstance(transition, dict):
            v.error(f"{location}.edit.transition_in", "必须是对象")
            transition_type = "cut"
            overlap = 0.0
        else:
            transition_type = transition.get("type")
            overlap_raw = transition.get("overlap_seconds")
            overlap = float(overlap_raw) if is_number(overlap_raw) else 0.0
            if transition_type not in VALID_TRANSITIONS:
                v.error(f"{location}.edit.transition_in.type", "转场类型不受支持")
            if not is_number(overlap_raw) or overlap < 0:
                v.error(f"{location}.edit.transition_in.overlap_seconds", "必须是非负数")
            if transition_type == "cut" and overlap != 0:
                v.error(f"{location}.edit.transition_in", "cut 的 overlap 必须为 0")
            if transition_type in {"crossfade", "dissolve"} and overlap <= 0:
                v.error(f"{location}.edit.transition_in", "crossfade/dissolve 必须有正 overlap")
            if overlap > min(1.0, 0.5 * timeline_duration) + tolerance:
                v.error(f"{location}.edit.transition_in.overlap_seconds", "转场重叠过长")
            snapped_overlap = round(overlap * fps) / fps
            if abs(overlap - snapped_overlap) > 1e-6:
                v.error(f"{location}.edit.transition_in.overlap_seconds", "必须精确对齐项目帧边界")

        if previous is None:
            if not close_enough(start, 0.0, tolerance):
                v.error(f"{location}.edit.timeline_start_seconds", "第一镜必须从 0 开始")
            if overlap != 0:
                v.error(f"{location}.edit.transition_in", "第一镜不能与前镜重叠")
        else:
            previous_end = float(previous["edit"]["timeline_end_seconds"])
            expected_start = previous_end - overlap
            if not close_enough(start, expected_start, tolerance):
                v.error(f"{location}.edit.timeline_start_seconds", "与前镜结束时间及 overlap 不一致")
        previous = shot

        audio = shot.get("audio")
        if not isinstance(audio, dict):
            v.error(f"{location}.audio", "必须是对象")
        else:
            for field in ("pre_roll_seconds", "post_roll_seconds"):
                value = audio.get(field)
                if not is_number(value) or value < 0:
                    v.error(f"{location}.audio.{field}", "必须是非负数")
            pre_roll = audio.get("pre_roll_seconds")
            if is_number(pre_roll) and start - float(pre_roll) < -tolerance:
                v.error(f"{location}.audio.pre_roll_seconds", "导致音频开始时间小于 0")

        chain = shot.get("chain")
        if not isinstance(chain, dict):
            v.error(f"{location}.chain", "必须是对象")
        else:
            mode = chain.get("mode")
            predecessor = chain.get("predecessor_id")
            source_end = chain.get("source_end_frame")
            chain_id = chain.get("chain_id")
            chain_index = chain.get("chain_index")
            immediate_predecessor = ids[-2] if len(ids) > 1 else None
            if mode not in VALID_CHAIN_MODES:
                v.error(f"{location}.chain.mode", "只能为 reset/continue/cutaway")
            if not isinstance(chain_id, str) or not chain_id:
                v.error(f"{location}.chain.chain_id", "必须是非空字符串")
            else:
                chain_lengths[chain_id] = chain_lengths.get(chain_id, 0) + 1
            if not isinstance(chain_index, int) or isinstance(chain_index, bool) or chain_index < 1:
                v.error(f"{location}.chain.chain_index", "必须是正整数")
            if predecessor is not None and predecessor not in shot_by_id:
                v.error(f"{location}.chain.predecessor_id", "必须引用前面已经出现的镜头")
            if mode == "continue":
                if predecessor is None:
                    v.error(f"{location}.chain.predecessor_id", "continue 必须有 predecessor")
                elif predecessor != immediate_predecessor:
                    v.error(f"{location}.chain.predecessor_id", "continue 必须引用时间线中紧邻的前镜")
                prior_chain = chain_last.get(chain_id) if isinstance(chain_id, str) else None
                if prior_chain is None or prior_chain[0] != predecessor:
                    v.error(f"{location}.chain.chain_id", "continue 必须与 predecessor 属于同一 chain")
                elif isinstance(chain_index, int) and chain_index != prior_chain[1] + 1:
                    v.error(f"{location}.chain.chain_index", "continue 的 chain_index 必须连续")
                if not isinstance(source_end, str) or not source_end:
                    v.error(f"{location}.chain.source_end_frame", "continue 必须规划上一镜尾帧路径")
                predecessor_shot = shot_by_id.get(predecessor)
                predecessor_tail = (
                    predecessor_shot.get("artifacts", {}).get("tail_frame")
                    if isinstance(predecessor_shot, dict)
                    else None
                )
                if source_end != predecessor_tail:
                    v.error(f"{location}.chain.source_end_frame", "必须等于 predecessor 的 artifacts.tail_frame")
            if mode == "reset":
                if predecessor is not None or source_end is not None:
                    v.error(f"{location}.chain", "reset 不得依赖前镜尾帧")
                if chain_index != 1:
                    v.error(f"{location}.chain.chain_index", "reset 必须从 1 开始")
                if isinstance(chain_id, str) and chain_id in chain_last:
                    v.error(f"{location}.chain.chain_id", "reset 必须使用新的 chain_id")
            if mode == "cutaway" and predecessor is not None and predecessor != immediate_predecessor:
                v.error(f"{location}.chain.predecessor_id", "cutaway 如依赖前镜，必须引用紧邻前镜")
            if isinstance(chain_id, str) and isinstance(chain_index, int):
                chain_last[chain_id] = (shot_id, chain_index)

        lineage = shot.get("lineage")
        if not isinstance(lineage, dict):
            v.error(f"{location}.lineage", "必须是对象")
        else:
            if lineage.get("is_native_continuation") is not False:
                v.error(f"{location}.lineage.is_native_continuation", "当前工具不支持原生 continuation，必须为 false")
            parents = lineage.get("parent_artifacts")
            if not isinstance(parents, list):
                v.error(f"{location}.lineage.parent_artifacts", "必须是数组")
            elif isinstance(chain, dict) and chain.get("mode") == "continue" and v.level >= MODES["final"]:
                predecessor_shot = shot_by_id.get(chain.get("predecessor_id"), {})
                required_parent_paths = {
                    predecessor_shot.get("artifacts", {}).get("real_clip"),
                    predecessor_shot.get("artifacts", {}).get("tail_frame"),
                }
                parent_by_path = {
                    parent.get("path"): parent
                    for parent in parents
                    if isinstance(parent, dict) and isinstance(parent.get("path"), str)
                }
                for required_path in required_parent_paths:
                    if not isinstance(required_path, str) or required_path not in parent_by_path:
                        v.error(f"{location}.lineage.parent_artifacts", "continue 必须记录 predecessor real clip 与 tail frame")
                        continue
                    parent = parent_by_path[required_path]
                    recorded_sha = normalize_sha(parent.get("sha256"))
                    if recorded_sha is None or not SHA256_PATTERN.fullmatch(recorded_sha):
                        v.error(f"{location}.lineage.parent_artifacts", "parent artifact 必须记录合法 SHA-256")
                        continue
                    parent_path = v.require_file(required_path, f"{location}.lineage.parent_artifacts")
                    if parent_path is not None and sha256_file(parent_path) != recorded_sha:
                        v.error(f"{location}.lineage.parent_artifacts", "parent artifact hash 已变化，后代必须 invalidated")

        artifacts = shot.get("artifacts")
        if not isinstance(artifacts, dict):
            v.error(f"{location}.artifacts", "必须是对象")
        else:
            real_clip = artifacts.get("real_clip")
            if isinstance(real_clip, str) and "animatic" in Path(real_clip).parts:
                v.error(f"{location}.artifacts.real_clip", "animatic 不得冒充真实 clip")

        status = shot.get("status")
        if isinstance(status, dict) and status.get("final_real") in {"ready", "approved"}:
            if not isinstance(artifacts, dict) or not artifacts.get("real_clip"):
                v.error(f"{location}.status.final_real", "无真实 clip 时不能 ready/approved")

    for chain_id, length in chain_lengths.items():
        if length > 4:
            v.error(f"chain.{chain_id}", "单条 chain 最多 4 镜，之后必须 reset")

    valid_shots = [shot for shot in shots if isinstance(shot, dict) and isinstance(shot.get("edit"), dict)]
    if valid_shots:
        planned = data.get("timeline", {}).get("planned_duration_seconds")
        max_end = max(float(shot["edit"].get("timeline_end_seconds", 0)) for shot in valid_shots)
        if not is_number(planned) or not close_enough(float(planned), max_end, tolerance):
            v.error("timeline.planned_duration_seconds", "必须等于最大 timeline_end")
        target = data.get("project", {}).get("target_timeline_duration_seconds")
        if is_number(target) and not close_enough(float(target), max_end, tolerance):
            v.error("project.target_timeline_duration_seconds", "必须与计划时间线总长一致")


def validate_gate_bindings(v: Validator, data: dict[str, Any]) -> None:
    gates = data.get("gates")
    if not isinstance(gates, dict):
        v.error("gates", "必须是对象")
        return
    for key in GATE_KEYS:
        gate = gates.get(key)
        if not isinstance(gate, dict):
            v.error(f"gates.{key}", "缺少 gate 对象")
            continue
        status = gate.get("status")
        if status not in VALID_GATE_STATUSES:
            v.error(f"gates.{key}.status", "状态不合法")

    history = data.get("approval_history")
    if not isinstance(history, list):
        v.error("approval_history", "必须是数组")
        return
    by_id: dict[str, dict[str, Any]] = {}
    revoked: set[str] = set()
    for index, record in enumerate(history):
        location = f"approval_history[{index}]"
        if not isinstance(record, dict):
            v.error(location, "必须是对象")
            continue
        record_id = record.get("approval_id")
        if not isinstance(record_id, str) or not record_id:
            v.error(f"{location}.approval_id", "必须是非空字符串")
            continue
        if record_id in by_id:
            v.error(f"{location}.approval_id", "审批 id 重复")
        by_id[record_id] = record
        if record.get("decision") not in {"approved", "rejected", "revoked"}:
            v.error(f"{location}.decision", "只能为 approved/rejected/revoked")
        if not isinstance(record.get("approved_by"), str) or not record.get("approved_by"):
            v.error(f"{location}.approved_by", "必须记录审批者")
        if not isinstance(record.get("approved_at"), str) or not record.get("approved_at"):
            v.error(f"{location}.approved_at", "必须记录审批时间")
        if isinstance(record.get("revokes"), str):
            revoked.add(record["revokes"])

    for key in GATE_KEYS:
        gate = gates.get(key)
        if not isinstance(gate, dict):
            continue
        expected = APPROVED_GATE_STATUS[key]
        if gate.get("status") != expected:
            continue
        approval_id = gate.get("approval_id")
        if not isinstance(approval_id, str) or approval_id not in by_id:
            v.error(f"gates.{key}.approval_id", "通过的 gate 必须引用审批历史")
            continue
        record = by_id[approval_id]
        if approval_id in revoked or record.get("decision") != "approved" or record.get("gate") != key:
            v.error(f"gates.{key}.approval_id", "审批记录已撤销、未批准或 gate 不匹配")

        artifact = gate.get("artifact")
        if artifact is None:
            v.error(f"gates.{key}.artifact", "通过的 gate 必须绑定 artifact")
            continue
        if not isinstance(artifact, dict):
            v.error(f"gates.{key}.artifact", "必须是对象或 null")
            continue
        relative = artifact.get("path")
        version = artifact.get("version")
        recorded_sha = normalize_sha(artifact.get("sha256"))
        if not isinstance(relative, str) or not relative:
            v.error(f"gates.{key}.artifact.path", "必须是非空路径")
            continue
        if not isinstance(version, int) or version < 1:
            v.error(f"gates.{key}.artifact.version", "必须是正整数")
        if recorded_sha is None or not SHA256_PATTERN.fullmatch(recorded_sha):
            v.error(f"gates.{key}.artifact.sha256", "通过的 gate 必须记录合法 SHA-256")
            continue
        path = v.require_file(relative, f"gates.{key}.artifact.path")
        if path is not None and sha256_file(path) != recorded_sha:
            v.error(f"gates.{key}.artifact.sha256", "文件 hash 已变化，审批失效")
        record_artifact = record.get("artifact")
        if not isinstance(record_artifact, dict):
            v.error(f"approval_history.{approval_id}.artifact", "审批记录必须绑定 artifact")
        else:
            if (
                record_artifact.get("path") != relative
                or record_artifact.get("version") != version
                or normalize_sha(record_artifact.get("sha256")) != recorded_sha
            ):
                v.error(f"approval_history.{approval_id}.artifact", "与 gate artifact 不一致")


def load_linked_files(v: Validator, data: dict[str, Any]) -> None:
    if v.level < MODES["storyboard"]:
        return
    project = data.get("project", {})
    paths = {
        "style": project.get("style_profile_path"),
        "references": project.get("reference_pack_path"),
        "audio": project.get("audio_brief_path"),
    }
    for key, relative in paths.items():
        if not isinstance(relative, str) or not relative:
            v.error(f"project.{key}_path", "必须是非空路径")
            continue
        path = v.require_file(relative, f"project.{key}_path")
        if path is None:
            continue
        try:
            v.linked[key] = read_json(path)
        except (OSError, json.JSONDecodeError) as error:
            v.error(f"project.{key}_path", f"无法读取 JSON：{error}")


def validate_storyboard_dependencies(v: Validator, data: dict[str, Any]) -> None:
    if v.level < MODES["storyboard"]:
        return
    gates = data.get("gates", {})
    for key in ("audio", "style", "reference_pack"):
        if not isinstance(gates.get(key), dict) or gates[key].get("status") != "approved":
            v.error(f"gates.{key}.status", "storyboard 模式前必须 approved")

    style = v.linked.get("style")
    if isinstance(style, dict):
        if style.get("schema_version") != "1.0":
            v.error("style-profile.schema_version", "必须为 1.0")
        if not isinstance(style.get("version"), int) or isinstance(style.get("version"), bool) or style.get("version") < 1:
            v.error("style-profile.version", "必须是正整数")
        for field in ("id", "user_direction", "style_family", "render_medium", "positive_style_prompt"):
            if not meaningful_text(style.get(field)):
                v.error(f"style-profile.{field}", "必须填写已选择的具体风格，不能保留模板占位值")
        forbidden_drift = style.get("forbidden_drift")
        if (
            not isinstance(forbidden_drift, list)
            or not forbidden_drift
            or any(not meaningful_text(item) for item in forbidden_drift)
        ):
            v.error("style-profile.forbidden_drift", "必须列出至少一条具体的禁止漂移规则")
        style_lock = style.get("lock", {})
        if style_lock.get("status") != "locked":
            v.error("style-profile.lock.status", "必须为 locked")
        if not style_lock.get("locked_at"):
            v.error("style-profile.lock.locked_at", "锁定风格时必须记录时间")
        master = style.get("master_style_frame")
        if not isinstance(master, dict):
            v.error("style-profile.master_style_frame", "必须是对象")
        else:
            if master.get("approval_status") != "approved":
                v.error("style-profile.master_style_frame", "Master Style Frame 必须 approved")
            if not isinstance(master.get("version"), int) or isinstance(master.get("version"), bool) or master.get("version") < 1:
                v.error("style-profile.master_style_frame.version", "必须是正整数")
            master_path = master.get("path")
            master_sha = normalize_sha(master.get("sha256"))
            if not isinstance(master_path, str) or not master_path:
                v.error("style-profile.master_style_frame.path", "必须是非空路径")
            elif master_sha is None or not SHA256_PATTERN.fullmatch(master_sha):
                v.error("style-profile.master_style_frame.sha256", "必须记录合法 SHA-256")
            else:
                actual_master = v.require_file(master_path, "style-profile.master_style_frame.path")
                if actual_master is not None and sha256_file(actual_master) != master_sha:
                    v.error("style-profile.master_style_frame.sha256", "实际 Style Frame hash 不匹配")

    references = v.linked.get("references")
    reference_map: dict[str, dict[str, Any]] = {}
    if isinstance(references, dict):
        if references.get("schema_version") != "1.0":
            v.error("reference-pack.schema_version", "必须为 1.0")
        if not isinstance(references.get("version"), int) or isinstance(references.get("version"), bool) or references.get("version") < 1:
            v.error("reference-pack.version", "必须是正整数")
        if isinstance(style, dict) and references.get("style_profile_id") != style.get("id"):
            v.error("reference-pack.style_profile_id", "必须引用当前已锁定 Style Profile")
        if references.get("approval_status") != "approved":
            v.error("reference-pack.approval_status", "必须为 approved")
        items = references.get("items")
        if not isinstance(items, list):
            v.error("reference-pack.items", "必须是数组")
        else:
            for item_index, item in enumerate(items):
                location = f"reference-pack.items[{item_index}]"
                if not isinstance(item, dict) or not isinstance(item.get("id"), str):
                    v.error(location, "必须包含字符串 id")
                    continue
                if item["id"] in reference_map:
                    v.error(f"{location}.id", "reference id 重复")
                reference_map[item["id"]] = item
                if item.get("type") not in {"style", "identity", "scene_root", "wardrobe", "prop", "hero_prop"}:
                    v.error(f"{location}.type", "reference type 不合法")
                if not isinstance(item.get("version"), int) or isinstance(item.get("version"), bool) or item.get("version") < 1:
                    v.error(f"{location}.version", "必须是正整数")
                item_path = item.get("path")
                item_sha = normalize_sha(item.get("sha256"))
                if not isinstance(item_path, str) or not item_path:
                    v.error(f"{location}.path", "必须是非空路径")
                elif item_sha is None or not SHA256_PATTERN.fullmatch(item_sha):
                    v.error(f"{location}.sha256", "必须记录合法 SHA-256")
                else:
                    actual_item = v.require_file(item_path, f"{location}.path")
                    if actual_item is not None and sha256_file(actual_item) != item_sha:
                        v.error(f"{location}.sha256", "实际 reference 文件 hash 不匹配")
                approval = item.get("approval")
                if not isinstance(approval, dict) or approval.get("status") != "approved":
                    v.error(f"{location}.approval", "reference 必须 approved")
                elif not approval.get("approved_by") or not approval.get("approved_at"):
                    v.error(f"{location}.approval", "必须记录审批者和时间")
                source = item.get("source")
                license_info = item.get("license")
                if not isinstance(source, dict) or not source.get("kind"):
                    v.error(f"{location}.source", "必须记录来源")
                if not isinstance(license_info, dict) or not license_info.get("type"):
                    v.error(f"{location}.license", "必须记录授权类型")

        style_items = [item for item in reference_map.values() if item.get("type") == "style"]
        if len(style_items) != 1:
            v.error("reference-pack.items", "必须恰好有一个 style reference")
        elif isinstance(style, dict) and isinstance(style.get("master_style_frame"), dict):
            style_item = style_items[0]
            style_master = style["master_style_frame"]
            if (
                style_item.get("path") != style_master.get("path")
                or style_item.get("version") != style_master.get("version")
                or normalize_sha(style_item.get("sha256")) != normalize_sha(style_master.get("sha256"))
            ):
                v.error("reference-pack.items.style", "必须与 Master Style Frame 的 path/version/hash 完全一致")

    audio = v.linked.get("audio")
    cue_ids: set[str] = set()
    if isinstance(audio, dict):
        if audio.get("schema_version") != "1.0":
            v.error("audio-brief.schema_version", "必须为 1.0")
        if not isinstance(audio.get("version"), int) or isinstance(audio.get("version"), bool) or audio.get("version") < 1:
            v.error("audio-brief.version", "必须是正整数")
        project_requires = data.get("project", {}).get("final_requires_audio")
        if audio.get("audio_required") != project_requires:
            v.error("audio-brief.audio_required", "必须与 project.final_requires_audio 一致")

        approval = audio.get("approval")
        if (
            not isinstance(approval, dict)
            or approval.get("status") != "approved"
            or not approval.get("approved_by")
            or not approval.get("approved_at")
        ):
            v.error("audio-brief.approval", "必须 approved 并记录审批者和时间")

        voice = audio.get("voice")
        voice_required = isinstance(voice, dict) and voice.get("required") is True
        if not isinstance(voice, dict) or not isinstance(voice.get("required"), bool):
            v.error("audio-brief.voice.required", "必须是布尔值")
        approved_sample: tuple[str, str] | None = None
        approved_sample_record: dict[str, Any] | None = None
        sample_approval = voice.get("sample_approval", {}) if isinstance(voice, dict) else {}
        if project_requires and voice_required:
            if (
                not isinstance(sample_approval, dict)
                or sample_approval.get("status") != "approved"
                or not sample_approval.get("approved_provider")
                or not sample_approval.get("approved_voice")
                or not sample_approval.get("approved_by")
                or not sample_approval.get("approved_at")
            ):
                v.error("audio-brief.voice.sample_approval", "必须批准具体音色样本并记录 provider、voice、审批者和时间")
            samples = sample_approval.get("samples") if isinstance(sample_approval, dict) else None
            sample_assets: list[tuple[dict[str, Any], tuple[str, str] | None]] = []
            if not isinstance(samples, list) or not samples:
                v.error("audio-brief.voice.sample_approval.samples", "必须至少包含一个可追溯音色样本")
            else:
                for sample_index, sample in enumerate(samples):
                    location = f"audio-brief.voice.sample_approval.samples[{sample_index}]"
                    if not isinstance(sample, dict):
                        v.error(location, "必须是对象")
                        continue
                    if not sample.get("provider") or not sample.get("voice"):
                        v.error(location, "必须记录 provider 与 voice")
                    if sample.get("stage") not in {"preview", "production"}:
                        v.error(f"{location}.stage", "只能为 preview 或 production")
                    sample_assets.append((sample, validate_report_asset(v, sample, location)))
            approved_sample = validate_report_asset(
                v,
                sample_approval.get("approved_sample") if isinstance(sample_approval, dict) else None,
                "audio-brief.voice.sample_approval.approved_sample",
            )
            if approved_sample is not None:
                for sample, asset in sample_assets:
                    if (
                        asset == approved_sample
                        and sample.get("provider") == sample_approval.get("approved_provider")
                        and sample.get("voice") == sample_approval.get("approved_voice")
                    ):
                        approved_sample_record = sample
                        break
                if approved_sample_record is None:
                    v.error(
                        "audio-brief.voice.sample_approval.approved_sample",
                        "必须匹配 samples 中同 provider/voice/path/hash 的候选",
                    )

        cues = audio.get("cues")
        if not isinstance(cues, list):
            v.error("audio-brief.cues", "必须是数组")
        else:
            if project_requires and not cues:
                v.error("audio-brief.cues", "有声项目必须至少有一个 approved cue")
            planned_duration = data.get("timeline", {}).get("planned_duration_seconds")
            for cue_index, cue in enumerate(cues):
                location = f"audio-brief.cues[{cue_index}]"
                if not isinstance(cue, dict) or not isinstance(cue.get("id"), str) or not cue.get("id"):
                    v.error(location, "必须包含非空字符串 id")
                    continue
                cue_id = cue["id"]
                if cue_id in cue_ids:
                    v.error(f"{location}.id", "cue id 重复")
                cue_ids.add(cue_id)
                if cue.get("type") not in {"narration", "dialogue", "sfx", "music"}:
                    v.error(f"{location}.type", "cue type 不合法")
                if not isinstance(cue.get("version"), int) or isinstance(cue.get("version"), bool) or cue.get("version") < 1:
                    v.error(f"{location}.version", "必须是正整数")
                start = cue.get("timeline_start_seconds")
                end = cue.get("timeline_end_seconds")
                if not is_number(cue.get("gain_db")):
                    v.error(f"{location}.gain_db", "必须是有限数字")
                if not is_number(start) or not is_number(end) or start < 0 or end <= start:
                    v.error(location, "cue 时间范围无效")
                elif is_number(planned_duration) and end > planned_duration + 0.25:
                    v.error(location, "cue 超出编辑时间线")
                if cue.get("status") != "approved":
                    v.error(f"{location}.status", "进入 storyboard 前 cue 必须 approved")
                asset = cue.get("asset")
                cue_sha = normalize_sha(cue.get("sha256"))
                if not isinstance(asset, str) or not asset:
                    v.error(f"{location}.asset", "approved cue 必须有资产路径")
                elif cue_sha is None or not SHA256_PATTERN.fullmatch(cue_sha):
                    v.error(f"{location}.sha256", "approved cue 必须记录合法 SHA-256")
                else:
                    cue_path = v.require_file(asset, f"{location}.asset")
                    if cue_path is not None and sha256_file(cue_path) != cue_sha:
                        v.error(f"{location}.sha256", "实际 cue 文件 hash 不匹配")

        if v.level >= MODES["batch"] and project_requires and voice_required:
            production = voice.get("production_provider", {}) if isinstance(voice, dict) else {}
            if (
                not isinstance(production, dict)
                or not production.get("provider")
                or not production.get("voice")
                or production.get("status") != "approved"
            ):
                v.error("audio-brief.voice.production_provider", "batch/final 前必须批准 production voice provider 与 voice")
            elif (
                production.get("provider") != sample_approval.get("approved_provider")
                or production.get("voice") != sample_approval.get("approved_voice")
                or approved_sample_record is None
                or approved_sample_record.get("stage") != "production"
            ):
                v.error(
                    "audio-brief.voice.production_provider",
                    "必须与已批准的 production 音色样本 provider/voice 一致",
                )

    for index, shot in enumerate(data.get("shots", [])):
        if not isinstance(shot, dict):
            continue
        consumes = shot.get("consumes")
        valid_consumes: list[tuple[dict[str, Any], dict[str, Any]]] = []
        seen_reference_ids: set[str] = set()
        if not isinstance(consumes, list) or not consumes:
            v.error(f"shots[{index}].consumes", "每镜必须引用 Style、Scene Root 及所需 Identity")
            consumes = []
        for consume_index, consume in enumerate(consumes):
            location = f"shots[{index}].consumes[{consume_index}]"
            if not isinstance(consume, dict):
                v.error(location, "必须是对象")
                continue
            ref_id = consume.get("reference_id")
            if ref_id in seen_reference_ids:
                v.error(f"{location}.reference_id", "同一镜头不得重复引用同一 reference")
            if isinstance(ref_id, str):
                seen_reference_ids.add(ref_id)
            item = reference_map.get(ref_id)
            if item is None:
                v.error(f"{location}.reference_id", "reference 不存在")
                continue
            valid_consumes.append((consume, item))
            if consume.get("version") != item.get("version"):
                v.error(f"{location}.version", "与 reference pack 版本不一致")
            if consume.get("role") != item.get("type"):
                v.error(f"{location}.role", "必须与 reference type 一致")
            required_for = item.get("required_for")
            if (
                not isinstance(required_for, list)
                or ("all_shots" not in required_for and shot.get("id") not in required_for)
            ):
                v.error(location, "reference.required_for 未声明当前镜头")
            consumed_sha = normalize_sha(consume.get("sha256"))
            item_sha = normalize_sha(item.get("sha256"))
            if consume.get("required") is True:
                if item.get("approval", {}).get("status") != "approved":
                    v.error(location, "required reference 未批准")
                if consumed_sha is None or item_sha is None or consumed_sha != item_sha:
                    v.error(f"{location}.sha256", "必须与已批准 reference hash 一致")
            if v.level >= MODES["final"] and item.get("license", {}).get("type") == "unknown":
                v.error(location, "final 不允许使用未知授权 reference")

        style_consumes = [(consume, item) for consume, item in valid_consumes if item.get("type") == "style"]
        if len(style_consumes) != 1 or style_consumes[0][0].get("required") is not True:
            v.error(f"shots[{index}].consumes", "每镜必须且只能 required 一个 Master Style reference")
        scene_consumes = [(consume, item) for consume, item in valid_consumes if item.get("type") == "scene_root"]
        if len(scene_consumes) != 1 or scene_consumes[0][0].get("required") is not True:
            v.error(f"shots[{index}].consumes", "每镜必须且只能 required 一个 Scene Root reference")
        elif scene_consumes[0][1].get("location_id") != shot.get("location_id"):
            v.error(f"shots[{index}].consumes", "Scene Root 必须匹配镜头 location_id")
        character_ids = shot.get("character_ids")
        if not isinstance(character_ids, list) or any(not isinstance(item, str) or not item for item in character_ids):
            v.error(f"shots[{index}].character_ids", "必须是字符串数组")
            character_ids = []
        identity_items = [
            item
            for consume, item in valid_consumes
            if item.get("type") == "identity" and consume.get("required") is True
        ]
        for character_id in character_ids:
            if sum(item.get("character_id") == character_id for item in identity_items) != 1:
                v.error(
                    f"shots[{index}].consumes",
                    f"角色 {character_id} 必须且只能有一个 required Identity reference",
                )

        shot_audio = shot.get("audio", {})
        if isinstance(shot_audio, dict):
            for field in ("narration_cue_ids", "dialogue_cue_ids", "sfx_cue_ids", "music_cue_ids"):
                for cue_id in shot_audio.get(field, []):
                    if cue_id not in cue_ids:
                        v.error(f"shots[{index}].audio.{field}", f"cue 不存在：{cue_id}")


def validate_video_api(v: Validator, data: dict[str, Any]) -> None:
    api = data.get("video_api")
    if not isinstance(api, dict):
        v.error("video_api", "必须是对象")
        return
    if api.get("workflow_command") != "/imagine-video":
        v.error("video_api.workflow_command", "视频工作流必须为 /imagine-video")
    if api.get("max_concurrency") != 1:
        v.error("video_api.max_concurrency", "必须为 1")
    if api.get("observed_capabilities") != [
        "text_description",
        "image_input",
        "shot_planning",
        "source_image_generation",
        "video_animation",
    ]:
        v.error("video_api.observed_capabilities", "必须精确记录 /imagine-video 能力")

    requests = api.get("requests")
    if not isinstance(requests, list):
        v.error("video_api.requests", "必须是数组")
        return
    active_fingerprints: dict[str, str] = {}
    running_count = 0
    succeeded_intervals: list[tuple[int, datetime, datetime, str, str]] = []
    succeeded_outputs: set[str] = set()
    for index, request in enumerate(requests):
        location = f"video_api.requests[{index}]"
        if not isinstance(request, dict):
            v.error(location, "必须是对象")
            continue
        fingerprint = request.get("request_fingerprint")
        status = request.get("status")
        if status in {"queued", "running", "succeeded", "unknown_outcome"}:
            if not isinstance(fingerprint, str) or not fingerprint:
                v.error(f"{location}.request_fingerprint", "活跃/成功/未知请求必须有 fingerprint")
            elif fingerprint in active_fingerprints:
                v.error(f"{location}.request_fingerprint", f"与 {active_fingerprints[fingerprint]} 重复")
            else:
                active_fingerprints[fingerprint] = location
        if status == "running":
            running_count += 1
        if status == "succeeded":
            sequence = request.get("sequence_number")
            started_at = request.get("started_at")
            completed_at = request.get("completed_at")
            shot_id = request.get("shot_id")
            output = request.get("output_clip")
            if not isinstance(sequence, int) or isinstance(sequence, bool) or sequence < 1:
                v.error(f"{location}.sequence_number", "succeeded 请求必须有正整数序号")
            if not isinstance(shot_id, str) or not shot_id:
                v.error(f"{location}.shot_id", "succeeded 请求必须绑定 shot_id")
            output_path = output.get("path") if isinstance(output, dict) else None
            if not isinstance(output_path, str) or not output_path:
                v.error(f"{location}.output_clip", "succeeded 请求必须绑定输出 clip")
            elif output_path in succeeded_outputs:
                v.error(f"{location}.output_clip.path", "不同 succeeded 请求不得共享输出 clip")
            else:
                succeeded_outputs.add(output_path)
            try:
                started = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
                completed = datetime.fromisoformat(completed_at.replace("Z", "+00:00"))
                if completed <= started:
                    raise ValueError("completion must follow start")
                if isinstance(sequence, int) and isinstance(shot_id, str):
                    succeeded_intervals.append((sequence, started, completed, shot_id, location))
            except (AttributeError, TypeError, ValueError):
                v.error(f"{location}.started_at", "必须记录合法且递增的 started_at/completed_at")
        if status == "unknown_outcome" and request.get("resolution") not in {
            "accepted_loss",
            "found_artifact",
            "approved_regeneration",
            "abandoned",
        }:
            v.error(f"{location}.resolution", "unknown outcome 必须人工 reconcile")

    if running_count > 1:
        v.error("video_api.requests", "single-flight queue 同时最多一个 running 请求")
    ordered = sorted(succeeded_intervals, key=lambda item: item[0])
    if len({item[0] for item in ordered}) != len(ordered):
        v.error("video_api.requests", "succeeded 请求 sequence_number 不得重复")
    for previous, current in zip(ordered, ordered[1:]):
        if current[1] < previous[2]:
            v.error(
                current[4],
                f"与 {previous[4]} 时间重叠，违反 max_concurrency=1",
            )

    last_error = api.get("last_error")
    if isinstance(last_error, dict) and last_error.get("kind") == "rate_limit_429":
        if api.get("queue_state") != "paused":
            v.error("video_api.queue_state", "429 后必须 paused")
        if not api.get("resume_cursor"):
            v.error("video_api.resume_cursor", "429 后必须持久化恢复游标")

    blocker = api.get("last_blocker")
    if isinstance(blocker, dict) and blocker.get("retryable") is False:
        if api.get("preflight_status") == "passed":
            v.error("video_api.preflight_status", "存在非重试 blocker 时不能 passed")
        if v.level >= MODES["batch"]:
            v.error("video_api.last_blocker", "非重试 blocker 阻止 batch/final")


def validate_continuation_workflow(v: Validator, data: dict[str, Any]) -> None:
    workflow = data.get("continuation_workflow")
    if not isinstance(workflow, dict):
        v.error("continuation_workflow", "必须是对象")
        return
    if workflow.get("workflow_command") != "/imagine-video":
        v.error("continuation_workflow.workflow_command", "必须为 /imagine-video")
    if workflow.get("observed_capabilities") != [
        "image_input",
        "text_description",
        "source_image_generation",
        "video_animation",
    ]:
        v.error("continuation_workflow.observed_capabilities", "必须记录 tail-conditioned workflow 能力")
    requests = workflow.get("requests")
    if not isinstance(requests, list):
        v.error("continuation_workflow.requests", "必须是数组")
        return
    active: dict[str, str] = {}
    for index, request in enumerate(requests):
        location = f"continuation_workflow.requests[{index}]"
        if not isinstance(request, dict):
            v.error(location, "必须是对象")
            continue
        fingerprint = request.get("request_fingerprint")
        status = request.get("status")
        if status in {"queued", "running", "succeeded", "unknown_outcome"}:
            if not isinstance(fingerprint, str) or not fingerprint:
                v.error(f"{location}.request_fingerprint", "活跃/成功/未知请求必须有 fingerprint")
            elif fingerprint in active:
                v.error(f"{location}.request_fingerprint", f"与 {active[fingerprint]} 重复")
            else:
                active[fingerprint] = location
        if status == "unknown_outcome" and request.get("resolution") not in {
            "accepted_loss",
            "found_artifact",
            "approved_regeneration",
            "abandoned",
        }:
            v.error(f"{location}.resolution", "unknown outcome 必须人工 reconcile")


def validate_report_asset(
    v: Validator, entry: Any, location: str, expected_path: str | None = None
) -> tuple[str, str] | None:
    if not isinstance(entry, dict):
        v.error(location, "必须是资产对象")
        return None
    relative = entry.get("path")
    recorded_sha = normalize_sha(entry.get("sha256"))
    if not isinstance(relative, str) or not relative:
        v.error(f"{location}.path", "必须是非空路径")
        return None
    if expected_path is not None and relative != expected_path:
        v.error(f"{location}.path", "与 shotlist 记录路径不一致")
    if recorded_sha is None or not SHA256_PATTERN.fullmatch(recorded_sha):
        v.error(f"{location}.sha256", "必须记录合法 SHA-256")
        return None
    path = v.require_file(relative, f"{location}.path")
    if path is not None and sha256_file(path) != recorded_sha:
        v.error(f"{location}.sha256", "实际文件 hash 不匹配")
    return relative, recorded_sha


def validate_generation_receipt(
    v: Validator,
    data: dict[str, Any],
    shot: dict[str, Any],
    location: str,
) -> None:
    shot_id = shot.get("id")
    if not isinstance(shot_id, str) or shot_id in v.validated_generation_receipts:
        return
    v.validated_generation_receipts.add(shot_id)
    artifacts = shot.get("artifacts", {})
    receipt_asset = validate_report_asset(
        v,
        {
            "path": artifacts.get("generation_receipt"),
            "sha256": artifacts.get("generation_receipt_sha256"),
        },
        f"{location}.generation_receipt",
    )
    if receipt_asset is None:
        return
    receipt_path = v.root / receipt_asset[0]
    try:
        receipt = read_json(receipt_path)
    except (OSError, json.JSONDecodeError) as error:
        v.error(f"{location}.generation_receipt", f"无法读取：{error}")
        return
    if not isinstance(receipt, dict):
        v.error(f"{location}.generation_receipt", "必须是 JSON 对象")
        return
    if receipt.get("schema_version") != "1.0" or receipt.get("version") != 1:
        v.error(f"{location}.generation_receipt", "schema/version 必须为 1.0/1")
    if receipt.get("artifact_kind") != "generated_real_video" or receipt.get("status") != "succeeded":
        v.error(f"{location}.generation_receipt", "必须声明 succeeded generated_real_video")
    if receipt.get("shot_id") != shot_id:
        v.error(f"{location}.generation_receipt.shot_id", "必须匹配当前镜头")
    if receipt.get("production_plan_fingerprint") != production_plan_fingerprint(data):
        v.error(f"{location}.generation_receipt.production_plan_fingerprint", "必须绑定当前生产计划")
    api = data.get("video_api", {})
    if receipt.get("workflow_command") != api.get("workflow_command"):
        v.error(
            f"{location}.generation_receipt.workflow_command",
            "必须记录 /imagine-video workflow",
        )
    request = receipt.get("request")
    if not isinstance(request, dict):
        v.error(f"{location}.generation_receipt.request", "必须是对象")
        return
    generation = shot.get("generation", {})
    expected_request = {
        "prompt": generation.get("motion_prompt"),
        "duration": generation.get("duration_seconds"),
        "resolution_name": generation.get("resolution_name"),
    }
    for field, expected in expected_request.items():
        if request.get(field) != expected:
            v.error(f"{location}.generation_receipt.request.{field}", "必须与 approved shot plan 一致")
    input_asset = validate_report_asset(
        v,
        request.get("input_frame"),
        f"{location}.generation_receipt.request.input_frame",
        artifacts.get("first_frame"),
    )
    if input_asset is not None and input_asset[1] != normalize_sha(artifacts.get("first_frame_sha256")):
        v.error(f"{location}.generation_receipt.request.input_frame.sha256", "必须匹配 approved first frame")
    expected_fingerprint = None
    if (
        input_asset is not None
        and isinstance(request.get("prompt"), str)
        and isinstance(request.get("duration"), int)
        and isinstance(request.get("resolution_name"), str)
        and isinstance(api.get("workflow_command"), str)
    ):
        expected_fingerprint = video_request_fingerprint(
            api["workflow_command"],
            input_asset[1],
            request["prompt"],
            request["duration"],
            request["resolution_name"],
        )
    fingerprint = request.get("request_fingerprint")
    if fingerprint != expected_fingerprint:
        v.error(f"{location}.generation_receipt.request.request_fingerprint", "请求 fingerprint 不可重算")
    tool_result = receipt.get("tool_result")
    if not isinstance(tool_result, dict):
        v.error(f"{location}.generation_receipt.tool_result", "必须是对象")
        return
    output_asset = validate_report_asset(
        v,
        tool_result.get("output_clip"),
        f"{location}.generation_receipt.tool_result.output_clip",
        artifacts.get("real_clip"),
    )
    if output_asset is not None and output_asset[1] != normalize_sha(artifacts.get("real_clip_sha256")):
        v.error(f"{location}.generation_receipt.tool_result.output_clip.sha256", "必须匹配 real clip")
    if not receipt.get("created_at"):
        v.error(f"{location}.generation_receipt.created_at", "必须记录创建时间")
    matching_requests = [
        item
        for item in api.get("requests", [])
        if isinstance(item, dict) and item.get("request_fingerprint") == fingerprint
    ]
    if len(matching_requests) != 1:
        v.error(f"{location}.generation_receipt.request.request_fingerprint", "必须匹配唯一 API request")
    else:
        api_request = matching_requests[0]
        if (
            api_request.get("status") != "succeeded"
            or api_request.get("shot_id") != shot_id
            or api_request.get("output_clip") != tool_result.get("output_clip")
        ):
            v.error(f"{location}.generation_receipt", "必须与 succeeded API request 的 shot/output 一致")


def validate_first_frame_receipt(
    v: Validator,
    data: dict[str, Any],
    shot: dict[str, Any],
    location: str,
) -> None:
    if shot.get("chain", {}).get("mode") != "continue":
        return
    shot_id = shot.get("id")
    if not isinstance(shot_id, str) or shot_id in v.validated_first_frame_receipts:
        return
    v.validated_first_frame_receipts.add(shot_id)
    artifacts = shot.get("artifacts", {})
    receipt_asset = validate_report_asset(
        v,
        {
            "path": artifacts.get("first_frame_receipt"),
            "sha256": artifacts.get("first_frame_receipt_sha256"),
        },
        f"{location}.first_frame_receipt",
    )
    if receipt_asset is None:
        return
    try:
        receipt = read_json(v.root / receipt_asset[0])
    except (OSError, json.JSONDecodeError) as error:
        v.error(f"{location}.first_frame_receipt", f"无法读取：{error}")
        return
    if not isinstance(receipt, dict):
        v.error(f"{location}.first_frame_receipt", "必须是 JSON 对象")
        return
    if (
        receipt.get("schema_version") != "1.0"
        or receipt.get("version") != 1
        or receipt.get("artifact_kind") != "tail_conditioned_imagine_video_source"
        or receipt.get("status") != "succeeded"
        or receipt.get("shot_id") != shot_id
    ):
        v.error(f"{location}.first_frame_receipt", "schema/kind/status/shot_id 不匹配")
    if receipt.get("production_plan_fingerprint") != production_plan_fingerprint(data):
        v.error(f"{location}.first_frame_receipt.production_plan_fingerprint", "必须绑定当前生产计划")
    continuation = data.get("continuation_workflow", {})
    if receipt.get("workflow_command") != continuation.get("workflow_command"):
        v.error(
            f"{location}.first_frame_receipt.workflow_command",
            "必须匹配 /imagine-video",
        )
    shot_map = {
        item.get("id"): item for item in data.get("shots", []) if isinstance(item, dict)
    }
    predecessor = shot_map.get(shot.get("chain", {}).get("predecessor_id"), {})
    predecessor_artifacts = predecessor.get("artifacts", {}) if isinstance(predecessor, dict) else {}
    request = receipt.get("request")
    if not isinstance(request, dict):
        v.error(f"{location}.first_frame_receipt.request", "必须是对象")
        return
    input_tail = validate_report_asset(
        v,
        request.get("input_tail_frame"),
        f"{location}.first_frame_receipt.request.input_tail_frame",
        predecessor_artifacts.get("tail_frame"),
    )
    if input_tail is not None and input_tail[1] != normalize_sha(predecessor_artifacts.get("tail_frame_sha256")):
        v.error(f"{location}.first_frame_receipt.request.input_tail_frame.sha256", "必须匹配 predecessor tail")
    reference_map = {
        item.get("id"): item
        for item in v.linked.get("references", {}).get("items", [])
        if isinstance(item, dict)
    }
    expected_references = []
    for consume in shot.get("consumes", []):
        if not isinstance(consume, dict):
            continue
        reference = reference_map.get(consume.get("reference_id"), {})
        expected_references.append(
            {
                "reference_id": consume.get("reference_id"),
                "version": consume.get("version"),
                "path": reference.get("path"),
                "sha256": normalize_sha(consume.get("sha256")),
            }
        )
    if request.get("reference_inputs") != expected_references:
        v.error(f"{location}.first_frame_receipt.request.reference_inputs", "必须绑定当前镜头全部 approved references")
    generation = shot.get("generation", {})
    if request.get("prompt") != generation.get("first_frame_prompt"):
        v.error(f"{location}.first_frame_receipt.request.prompt", "必须匹配 approved first-frame prompt")
    if request.get("aspect_ratio") != data.get("project", {}).get("aspect_ratio"):
        v.error(f"{location}.first_frame_receipt.request.aspect_ratio", "必须匹配项目画幅")
    expected_fingerprint = None
    if (
        input_tail is not None
        and isinstance(request.get("reference_inputs"), list)
        and isinstance(request.get("prompt"), str)
        and isinstance(request.get("aspect_ratio"), str)
        and isinstance(continuation.get("workflow_command"), str)
    ):
        expected_fingerprint = continuation_request_fingerprint(
            continuation["workflow_command"],
            input_tail[1],
            request["reference_inputs"],
            request["prompt"],
            request["aspect_ratio"],
        )
    fingerprint = request.get("request_fingerprint")
    if fingerprint != expected_fingerprint:
        v.error(f"{location}.first_frame_receipt.request.request_fingerprint", "continuation workflow fingerprint 不可重算")
    tool_result = receipt.get("tool_result")
    if not isinstance(tool_result, dict):
        v.error(f"{location}.first_frame_receipt.tool_result", "必须是对象")
        return
    output_asset = validate_report_asset(
        v,
        tool_result.get("output_first_frame"),
        f"{location}.first_frame_receipt.tool_result.output_first_frame",
        artifacts.get("first_frame"),
    )
    if output_asset is not None and output_asset[1] != normalize_sha(artifacts.get("first_frame_sha256")):
        v.error(f"{location}.first_frame_receipt.tool_result.output_first_frame.sha256", "必须匹配 next first frame")
    if not receipt.get("created_at"):
        v.error(f"{location}.first_frame_receipt.created_at", "必须记录创建时间")
    matching = [
        item
        for item in continuation.get("requests", [])
        if isinstance(item, dict) and item.get("request_fingerprint") == fingerprint
    ]
    if len(matching) != 1:
        v.error(f"{location}.first_frame_receipt.request.request_fingerprint", "必须匹配唯一 /imagine-video continuation request")
    elif (
        matching[0].get("status") != "succeeded"
        or matching[0].get("shot_id") != shot_id
        or matching[0].get("output_first_frame") != tool_result.get("output_first_frame")
    ):
        v.error(f"{location}.first_frame_receipt", "必须与 succeeded continuation request 的 shot/output 一致")


def validate_capability_report(v: Validator, data: dict[str, Any]) -> None:
    if v.level < MODES["batch"]:
        return
    gate = data.get("gates", {}).get("capability", {})
    artifact = gate.get("artifact") if isinstance(gate, dict) else None
    if not isinstance(artifact, dict) or not isinstance(artifact.get("path"), str):
        v.error("gates.capability.artifact", "Capability gate 必须绑定结构化 preflight report")
        return
    report_path = v.require_file(artifact["path"], "gates.capability.artifact.path")
    if report_path is None:
        return
    try:
        report = read_json(report_path)
    except (OSError, json.JSONDecodeError) as error:
        v.error("gates.capability.artifact.path", f"无法读取 preflight report：{error}")
        return
    if not isinstance(report, dict):
        v.error("capability-report", "必须是 JSON 对象")
        return
    api = data.get("video_api", {})
    if report.get("schema_version") != "1.0" or report.get("version") != artifact.get("version"):
        v.error("capability-report", "schema/version 必须与 gate artifact 一致")
    if report.get("status") != "passed" or not report.get("checked_by") or not report.get("checked_at"):
        v.error("capability-report", "必须 passed 并记录检查者和时间")
    for field in (
        "workflow_command",
        "observed_capabilities",
        "max_concurrency",
    ):
        if report.get(field) != api.get(field):
            v.error(f"capability-report.{field}", "必须与当前 video_api 能力记录一致")
    for field in ("zdr_requires_upload_url", "upload_url_available"):
        if report.get(field) != api.get(field):
            v.error(f"capability-report.{field}", "必须与当前 video_api 记录一致")
    if report.get("zdr_requires_upload_url") is True and report.get("upload_url_available") is not True:
        v.error("capability-report", "ZDR 要求 upload_url 但工具不可提供，不能 passed")

    request = report.get("test_request")
    if not isinstance(request, dict):
        v.error("capability-report.test_request", "必须记录唯一能力测试请求")
        return
    shot_map = {
        shot.get("id"): shot for shot in data.get("shots", []) if isinstance(shot, dict)
    }
    shot = shot_map.get(request.get("shot_id"))
    if shot is None:
        v.error("capability-report.test_request.shot_id", "必须引用项目镜头")
        return
    fingerprint = request.get("request_fingerprint")
    generation = shot.get("generation", {})
    artifacts = shot.get("artifacts", {})
    expected_fingerprint = None
    if (
        isinstance(api.get("workflow_command"), str)
        and isinstance(artifacts.get("first_frame_sha256"), str)
        and isinstance(generation.get("motion_prompt"), str)
        and isinstance(request.get("duration"), int)
        and isinstance(request.get("resolution_name"), str)
    ):
        expected_fingerprint = video_request_fingerprint(
            api["workflow_command"],
            artifacts["first_frame_sha256"],
            generation["motion_prompt"],
            request["duration"],
            request["resolution_name"],
        )
    if fingerprint != expected_fingerprint:
        v.error(
            "capability-report.test_request.request_fingerprint",
            "必须由 tool + image SHA + normalized prompt + duration + resolution 确定性计算",
        )
    matching_requests = [
        item
        for item in api.get("requests", [])
        if isinstance(item, dict) and item.get("request_fingerprint") == fingerprint
    ]
    if (
        not isinstance(fingerprint, str)
        or not fingerprint
        or len(matching_requests) != 1
        or matching_requests[0].get("status") != "succeeded"
    ):
        v.error("capability-report.test_request.request_fingerprint", "必须匹配唯一 succeeded API 请求")
    if request.get("status") != "succeeded":
        v.error("capability-report.test_request.status", "能力测试必须 succeeded")
    if request.get("duration") != 6:
        v.error("capability-report.test_request.duration", "能力测试必须只运行一次 6 秒请求")
    if request.get("resolution_name") != data.get("project", {}).get("resolution", {}).get("name"):
        v.error("capability-report.test_request.resolution_name", "必须与项目分辨率一致")
    artifacts = shot.get("artifacts", {})
    input_asset = validate_report_asset(
        v,
        request.get("input_frame"),
        "capability-report.test_request.input_frame",
        artifacts.get("first_frame"),
    )
    if input_asset is not None and input_asset[1] != normalize_sha(artifacts.get("first_frame_sha256")):
        v.error("capability-report.test_request.input_frame.sha256", "必须与 approved Pilot 首帧一致")
    output_asset = validate_report_asset(
        v,
        request.get("output_clip"),
        "capability-report.test_request.output_clip",
        artifacts.get("real_clip"),
    )
    if output_asset is not None and output_asset[1] != normalize_sha(artifacts.get("real_clip_sha256")):
        v.error("capability-report.test_request.output_clip.sha256", "必须与能力测试真实 clip 一致")


def validate_plan_approval_reports(v: Validator, data: dict[str, Any]) -> None:
    if v.level < MODES["batch"]:
        return
    gates = data.get("gates", {})
    expected_fingerprint = production_plan_fingerprint(data)

    storyboard_gate = gates.get("storyboard", {})
    storyboard_artifact = storyboard_gate.get("artifact") if isinstance(storyboard_gate, dict) else None
    if not isinstance(storyboard_artifact, dict) or not isinstance(storyboard_artifact.get("path"), str):
        v.error("gates.storyboard.artifact", "Storyboard gate 必须绑定结构化审批报告")
    else:
        report_path = v.require_file(storyboard_artifact["path"], "gates.storyboard.artifact.path")
        if report_path is not None:
            try:
                report = read_json(report_path)
            except (OSError, json.JSONDecodeError) as error:
                v.error("gates.storyboard.artifact.path", f"无法读取 Storyboard report：{error}")
                report = None
            if isinstance(report, dict):
                if report.get("schema_version") != "1.0" or report.get("version") != storyboard_artifact.get("version"):
                    v.error("storyboard-report", "schema/version 必须与 gate artifact 一致")
                if report.get("status") != "approved" or not report.get("approved_by") or not report.get("approved_at"):
                    v.error("storyboard-report", "必须 approved 并记录审批者和时间")
                if report.get("production_plan_fingerprint") != expected_fingerprint:
                    v.error("storyboard-report.production_plan_fingerprint", "分镜或编辑计划已变化，必须重新审批")
                expected_ids = [shot.get("id") for shot in data.get("shots", []) if isinstance(shot, dict)]
                if report.get("shot_ids") != expected_ids:
                    v.error("storyboard-report.shot_ids", "必须与 shotlist 镜头顺序完全一致")
                expected_upstream = {
                    key: {
                        "path": gates.get(key, {}).get("artifact", {}).get("path"),
                        "version": gates.get(key, {}).get("artifact", {}).get("version"),
                        "sha256": normalize_sha(gates.get(key, {}).get("artifact", {}).get("sha256")),
                    }
                    for key in ("audio", "style", "reference_pack")
                }
                if report.get("upstream_artifacts") != expected_upstream:
                    v.error("storyboard-report.upstream_artifacts", "必须绑定当前 Audio/Style/Reference approvals")
                frames = report.get("first_frames")
                shots = [shot for shot in data.get("shots", []) if isinstance(shot, dict)]
                if not isinstance(frames, list) or len(frames) != len(shots):
                    v.error("storyboard-report.first_frames", "必须为每个镜头绑定一张首帧")
                else:
                    for index, (frame, shot) in enumerate(zip(frames, shots, strict=True)):
                        location = f"storyboard-report.first_frames[{index}]"
                        if not isinstance(frame, dict) or frame.get("shot_id") != shot.get("id"):
                            v.error(location, "shot_id 必须与 shotlist 顺序一致")
                            continue
                        asset = validate_report_asset(
                            v,
                            frame,
                            location,
                            shot.get("artifacts", {}).get("first_frame"),
                        )
                        if asset is not None and asset[1] != normalize_sha(
                            shot.get("artifacts", {}).get("first_frame_sha256")
                        ):
                            v.error(f"{location}.sha256", "必须与 shotlist 首帧 SHA-256 一致")
            elif report is not None:
                v.error("storyboard-report", "必须是 JSON 对象")

    batch_gate = gates.get("batch", {})
    batch_artifact = batch_gate.get("artifact") if isinstance(batch_gate, dict) else None
    if not isinstance(batch_artifact, dict) or not isinstance(batch_artifact.get("path"), str):
        v.error("gates.batch.artifact", "Batch gate 必须绑定结构化审批报告")
        return
    report_path = v.require_file(batch_artifact["path"], "gates.batch.artifact.path")
    if report_path is None:
        return
    try:
        report = read_json(report_path)
    except (OSError, json.JSONDecodeError) as error:
        v.error("gates.batch.artifact.path", f"无法读取 Batch report：{error}")
        return
    if not isinstance(report, dict):
        v.error("batch-report", "必须是 JSON 对象")
        return
    if report.get("schema_version") != "1.0" or report.get("version") != batch_artifact.get("version"):
        v.error("batch-report", "schema/version 必须与 gate artifact 一致")
    if report.get("status") != "approved" or not report.get("approved_by") or not report.get("approved_at"):
        v.error("batch-report", "必须 approved 并记录审批者和时间")
    if report.get("production_plan_fingerprint") != expected_fingerprint:
        v.error("batch-report.production_plan_fingerprint", "生产计划已变化，必须重新审批 Batch")
    expected_dependencies = {
        key: {
            "path": gates.get(key, {}).get("artifact", {}).get("path"),
            "version": gates.get(key, {}).get("artifact", {}).get("version"),
            "sha256": normalize_sha(gates.get(key, {}).get("artifact", {}).get("sha256")),
        }
        for key in ("storyboard", "capability", "pilot")
    }
    if report.get("dependencies") != expected_dependencies:
        v.error("batch-report.dependencies", "必须绑定当前 Storyboard/Capability/Pilot approvals")


def validate_pilot_report(v: Validator, data: dict[str, Any]) -> None:
    if v.level < MODES["batch"]:
        return
    gate = data.get("gates", {}).get("pilot", {})
    artifact = gate.get("artifact") if isinstance(gate, dict) else None
    if not isinstance(artifact, dict) or not isinstance(artifact.get("path"), str):
        v.error("gates.pilot.artifact", "Pilot gate 必须绑定结构化报告")
        return
    report_path = v.require_file(artifact["path"], "gates.pilot.artifact.path")
    if report_path is None:
        return
    try:
        report = read_json(report_path)
    except (OSError, json.JSONDecodeError) as error:
        v.error("gates.pilot.artifact.path", f"无法读取 Pilot report：{error}")
        return
    if not isinstance(report, dict) or report.get("schema_version") != "1.0":
        v.error("pilot-report", "schema_version 必须为 1.0")
        return
    if report.get("version") != artifact.get("version"):
        v.error("pilot-report.version", "必须与 Pilot gate artifact version 一致")
    if report.get("status") != "approved" or not report.get("approved_by") or not report.get("approved_at"):
        v.error("pilot-report", "必须 approved 并记录审批者和时间")

    pilot_ids = report.get("pilot_shot_ids")
    if not isinstance(pilot_ids, list) or len(pilot_ids) != 3 or len(set(pilot_ids)) != 3:
        v.error("pilot-report.pilot_shot_ids", "必须恰好包含 3 个不同镜头")
        return
    shots = data.get("shots", [])
    shot_order = [shot.get("id") for shot in shots if isinstance(shot, dict)]
    try:
        positions = [shot_order.index(shot_id) for shot_id in pilot_ids]
    except ValueError:
        v.error("pilot-report.pilot_shot_ids", "包含不存在的镜头")
        return
    if positions != list(range(positions[0], positions[0] + 3)):
        v.error("pilot-report.pilot_shot_ids", "三镜 Pilot 必须在时间线上连续")
    shot_map = {shot.get("id"): shot for shot in shots if isinstance(shot, dict)}
    pilot_shots = [shot_map[shot_id] for shot_id in pilot_ids]
    chain_ids = [shot.get("chain", {}).get("chain_id") for shot in pilot_shots]
    chain_indices = [shot.get("chain", {}).get("chain_index") for shot in pilot_shots]
    indices_are_ints = all(isinstance(value, int) and not isinstance(value, bool) for value in chain_indices)
    expected_indices = (
        [chain_indices[0], chain_indices[0] + 1, chain_indices[0] + 2]
        if indices_are_ints
        else []
    )
    if len(set(chain_ids)) != 1 or not indices_are_ints or chain_indices != expected_indices:
        v.error("pilot-report.pilot_shot_ids", "三镜必须属于同一连续 chain")
    for offset in (1, 2):
        chain = pilot_shots[offset].get("chain", {})
        if chain.get("mode") != "continue" or chain.get("predecessor_id") != pilot_ids[offset - 1]:
            v.error(f"pilot-report.pilot_shot_ids[{offset}]", "后两镜必须 continue 紧邻前镜")

    report_shots = report.get("shots")
    if not isinstance(report_shots, list) or {item.get("shot_id") for item in report_shots if isinstance(item, dict)} != set(pilot_ids):
        v.error("pilot-report.shots", "必须为三个 Pilot 镜头各提供一条结果")
        return
    report_by_id = {item["shot_id"]: item for item in report_shots if isinstance(item, dict)}
    assets: dict[str, dict[str, tuple[str, str] | None]] = {}
    for shot_id in pilot_ids:
        item = report_by_id[shot_id]
        shot = shot_map[shot_id]
        validate_generation_receipt(v, data, shot, f"pilot-report.shots.{shot_id}")
        validate_tail_extraction(v, data, shot, f"pilot-report.shots.{shot_id}")
        validate_first_frame_receipt(v, data, shot, f"pilot-report.shots.{shot_id}")
        if item.get("mechanical_qa_status") != "pass" or item.get("human_visual_qa_status") != "approved":
            v.error(f"pilot-report.shots.{shot_id}", "Mechanical 与 Human Visual QA 必须通过")
        shot_artifacts = shot.get("artifacts", {})
        shot_status = shot.get("status", {})
        assets[shot_id] = {
            "generation_receipt": validate_report_asset(
                v,
                item.get("generation_receipt"),
                f"pilot-report.shots.{shot_id}.generation_receipt",
                shot_artifacts.get("generation_receipt"),
            ),
            "real_clip": validate_report_asset(
                v,
                item.get("real_clip"),
                f"pilot-report.shots.{shot_id}.real_clip",
                shot_artifacts.get("real_clip"),
            ),
            "first_frame": validate_report_asset(
                v,
                item.get("first_frame"),
                f"pilot-report.shots.{shot_id}.first_frame",
                shot_artifacts.get("first_frame"),
            ),
            "tail_frame": validate_report_asset(
                v,
                item.get("tail_frame"),
                f"pilot-report.shots.{shot_id}.tail_frame",
                shot_artifacts.get("tail_frame"),
            ),
            "tail_extraction_manifest": validate_report_asset(
                v,
                item.get("tail_extraction_manifest"),
                f"pilot-report.shots.{shot_id}.tail_extraction_manifest",
                shot_artifacts.get("tail_extraction_manifest"),
            ),
        }
        if shot.get("chain", {}).get("mode") == "continue":
            assets[shot_id]["first_frame_receipt"] = validate_report_asset(
                v,
                item.get("first_frame_receipt"),
                f"pilot-report.shots.{shot_id}.first_frame_receipt",
                shot_artifacts.get("first_frame_receipt"),
            )
        artifact_sha_fields = {
            "generation_receipt": "generation_receipt_sha256",
            "real_clip": "real_clip_sha256",
            "first_frame": "first_frame_sha256",
            "tail_frame": "tail_frame_sha256",
            "tail_extraction_manifest": "tail_extraction_manifest_sha256",
        }
        if shot.get("chain", {}).get("mode") == "continue":
            artifact_sha_fields["first_frame_receipt"] = "first_frame_receipt_sha256"
        for asset_name, sha_field in artifact_sha_fields.items():
            report_asset = assets[shot_id][asset_name]
            if report_asset is None or normalize_sha(shot_artifacts.get(sha_field)) != report_asset[1]:
                v.error(
                    f"pilot-report.shots.{shot_id}.{asset_name}.sha256",
                    "必须与 shotlist artifact SHA-256 一致",
                )
        for status_field in ("real_clip", "first_frame", "tail_frame"):
            if shot_status.get(status_field) != "qa_passed":
                v.error(
                    f"shots.{shot_id}.status.{status_field}",
                    "Pilot 资产必须 qa_passed",
                )

    transitions = report.get("transitions")
    expected_pairs = list(zip(pilot_ids, pilot_ids[1:]))
    if not isinstance(transitions, list) or len(transitions) != 2:
        v.error("pilot-report.transitions", "必须包含两条镜间连续性结果")
        return
    for index, (transition, pair) in enumerate(zip(transitions, expected_pairs, strict=True)):
        location = f"pilot-report.transitions[{index}]"
        if not isinstance(transition, dict) or (
            transition.get("from_shot_id"), transition.get("to_shot_id")
        ) != pair:
            v.error(location, "from/to 必须匹配连续 Pilot 镜头")
            continue
        previous_tail = assets[pair[0]]["tail_frame"]
        next_first = assets[pair[1]]["first_frame"]
        validate_report_asset(
            v,
            transition.get("source_tail_frame"),
            f"{location}.source_tail_frame",
            previous_tail[0] if previous_tail else None,
        )
        validate_report_asset(
            v,
            transition.get("next_first_frame"),
            f"{location}.next_first_frame",
            next_first[0] if next_first else None,
        )
        next_receipt = assets[pair[1]].get("first_frame_receipt")
        transition_receipt = validate_report_asset(
            v,
            transition.get("continuation_receipt"),
            f"{location}.continuation_receipt",
            next_receipt[0] if next_receipt else None,
        )
        if transition_receipt is not None and next_receipt is not None and transition_receipt[1] != next_receipt[1]:
            v.error(f"{location}.continuation_receipt.sha256", "必须匹配后镜 first-frame receipt")
        for check in (
            "identity_continuity",
            "style_continuity",
            "scene_geometry_continuity",
            "screen_direction_continuity",
            "prop_ownership_continuity",
            "action_continuity",
            "audio_rhythm",
        ):
            if transition.get(check) != "approved":
                v.error(f"{location}.{check}", "必须 approved")
        if transition.get("status") != "approved":
            v.error(f"{location}.status", "必须 approved")


def validate_mode_gates(v: Validator, data: dict[str, Any]) -> None:
    gates = data.get("gates", {})
    if v.level >= MODES["batch"]:
        required = ("audio", "style", "reference_pack", "storyboard", "capability", "pilot", "batch")
        for key in required:
            expected = APPROVED_GATE_STATUS[key]
            if not isinstance(gates.get(key), dict) or gates[key].get("status") != expected:
                v.error(f"gates.{key}.status", f"batch 模式必须为 {expected}")
        api = data.get("video_api", {})
        if api.get("preflight_status") != "passed":
            v.error("video_api.preflight_status", "batch 模式必须 passed")
        if api.get("queue_state") not in {"idle", "completed"}:
            v.error("video_api.queue_state", "开始 batch 前必须 idle/completed")
        for index, shot in enumerate(data.get("shots", [])):
            if not isinstance(shot, dict):
                continue
            edit = shot.get("edit", {})
            transition = edit.get("transition_in", {})
            if transition.get("type") != "cut" or transition.get("overlap_seconds") != 0:
                v.error(
                    f"shots[{index}].edit.transition_in",
                    "当前真实 timeline renderer 只支持 cut/0 overlap；不能进入 batch",
                )
            if edit.get("playback_rate") != 1.0:
                v.error(
                    f"shots[{index}].edit.playback_rate",
                    "当前真实 timeline renderer 只支持 1.0 倍速；不能进入 batch",
                )
            chain = shot.get("chain", {})
            if chain.get("mode") == "reset":
                first_frame = shot.get("artifacts", {}).get("first_frame")
                if not isinstance(first_frame, str) or not first_frame:
                    v.error(f"shots[{index}].artifacts.first_frame", "每条 chain 的 reset 根镜头必须有首帧")
                else:
                    v.require_file(first_frame, f"shots[{index}].artifacts.first_frame")
                if shot.get("status", {}).get("first_frame") != "qa_passed":
                    v.error(f"shots[{index}].status.first_frame", "reset 根镜头首帧必须 qa_passed")

    if v.level >= MODES["final"]:
        if not isinstance(gates.get("final"), dict) or gates["final"].get("status") != "approved":
            v.error("gates.final.status", "final 模式必须 approved")


def probe_media(path: Path) -> dict[str, Any]:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)],
        check=True,
        text=True,
        capture_output=True,
    )
    return json.loads(result.stdout)


def rgb_frame_bytes(path: Path, timestamp: float | None = None) -> bytes:
    command = ["ffmpeg", "-v", "error"]
    if timestamp is not None:
        command.extend(["-ss", f"{timestamp:.9f}"])
    command.extend(
        [
            "-i",
            str(path),
            "-frames:v",
            "1",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-",
        ]
    )
    return subprocess.run(command, check=True, stdout=subprocess.PIPE).stdout


def image_dimensions(path: Path) -> tuple[int, int]:
    media = probe_media(path)
    videos = [stream for stream in media.get("streams", []) if stream.get("codec_type") == "video"]
    if not videos:
        raise ValueError("image has no video stream")
    return int(videos[0]["width"]), int(videos[0]["height"])


def validate_tail_extraction(
    v: Validator,
    data: dict[str, Any],
    shot: dict[str, Any],
    location: str,
) -> None:
    shot_id = shot.get("id")
    if not isinstance(shot_id, str) or shot_id in v.validated_tail_manifests:
        return
    v.validated_tail_manifests.add(shot_id)
    artifacts = shot.get("artifacts", {})
    manifest_asset = validate_report_asset(
        v,
        {
            "path": artifacts.get("tail_extraction_manifest"),
            "sha256": artifacts.get("tail_extraction_manifest_sha256"),
        },
        f"{location}.tail_extraction_manifest",
    )
    if manifest_asset is None:
        return
    try:
        manifest = read_json(v.root / manifest_asset[0])
    except (OSError, json.JSONDecodeError) as error:
        v.error(f"{location}.tail_extraction_manifest", f"无法读取：{error}")
        return
    if not isinstance(manifest, dict):
        v.error(f"{location}.tail_extraction_manifest", "必须是 JSON 对象")
        return
    if (
        manifest.get("schema_version") != "1.0"
        or manifest.get("version") != 1
        or manifest.get("extractor") != "extract_tail.py"
        or manifest.get("shot_id") != shot_id
    ):
        v.error(f"{location}.tail_extraction_manifest", "schema/extractor/shot_id 不匹配")
    source_asset = validate_report_asset(
        v,
        manifest.get("source_clip"),
        f"{location}.tail_extraction_manifest.source_clip",
        artifacts.get("real_clip"),
    )
    if source_asset is not None and source_asset[1] != normalize_sha(artifacts.get("real_clip_sha256")):
        v.error(f"{location}.tail_extraction_manifest.source_clip.sha256", "必须匹配 real clip")
    timestamp = manifest.get("timestamp_seconds")
    edit = shot.get("edit", {})
    fps = float(data.get("project", {}).get("frame_rate", 24))
    if not is_number(timestamp):
        v.error(f"{location}.tail_extraction_manifest.timestamp_seconds", "必须是有限数字")
    else:
        timestamp_value = float(timestamp)
        source_in = float(edit.get("source_in_seconds", 0))
        source_out = float(edit.get("source_out_seconds", 0))
        if timestamp_value < source_in or timestamp_value > source_out:
            v.error(f"{location}.tail_extraction_manifest.timestamp_seconds", "必须位于 approved edit window")
        if source_out - timestamp_value > max(0.5, 2.0 / fps) + 1e-6:
            v.error(f"{location}.tail_extraction_manifest.timestamp_seconds", "必须位于剪辑点前 0.5 秒内")
        if abs(timestamp_value - round(timestamp_value * fps) / fps) > 1e-6:
            v.error(f"{location}.tail_extraction_manifest.timestamp_seconds", "必须对齐项目帧边界")
    tail_entry = manifest.get("tail_frame")
    tail_asset = validate_report_asset(
        v,
        tail_entry,
        f"{location}.tail_extraction_manifest.tail_frame",
        artifacts.get("tail_frame"),
    )
    if tail_asset is not None and tail_asset[1] != normalize_sha(artifacts.get("tail_frame_sha256")):
        v.error(f"{location}.tail_extraction_manifest.tail_frame.sha256", "必须匹配 shotlist tail frame")
    pixel_sha = normalize_sha(tail_entry.get("pixel_sha256")) if isinstance(tail_entry, dict) else None
    if pixel_sha is None or not SHA256_PATTERN.fullmatch(pixel_sha):
        v.error(f"{location}.tail_extraction_manifest.tail_frame.pixel_sha256", "必须记录合法像素 SHA-256")
        return
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        v.error(f"{location}.tail_extraction_manifest", "缺少 ffmpeg/ffprobe，无法重放 tail 提取")
        return
    if source_asset is None or tail_asset is None or not is_number(timestamp):
        return
    try:
        tail_path = v.root / tail_asset[0]
        actual_tail_pixels = hashlib.sha256(rgb_frame_bytes(tail_path)).hexdigest()
        replayed_pixels = hashlib.sha256(
            rgb_frame_bytes(v.root / source_asset[0], float(timestamp))
        ).hexdigest()
        width, height = image_dimensions(tail_path)
    except (subprocess.CalledProcessError, json.JSONDecodeError, KeyError, TypeError, ValueError):
        v.error(f"{location}.tail_extraction_manifest", "无法重放或解码 tail frame")
        return
    if actual_tail_pixels != pixel_sha:
        v.error(f"{location}.tail_extraction_manifest.tail_frame.pixel_sha256", "tail 文件像素 hash 不匹配")
    if replayed_pixels != pixel_sha:
        v.error(f"{location}.tail_extraction_manifest", "从 predecessor real clip 重提取的像素不匹配")
    if not isinstance(tail_entry, dict) or tail_entry.get("width") != width or tail_entry.get("height") != height:
        v.error(f"{location}.tail_extraction_manifest.tail_frame", "图像尺寸与 manifest 不一致")
    if not manifest.get("created_at"):
        v.error(f"{location}.tail_extraction_manifest.created_at", "必须记录创建时间")


def stream_duration(stream: dict[str, Any], fallback: float | None = None) -> float | None:
    raw = stream.get("duration")
    if raw not in (None, "N/A"):
        try:
            return float(raw)
        except ValueError:
            pass
    duration_ts = stream.get("duration_ts")
    time_base = stream.get("time_base")
    if duration_ts is not None and isinstance(time_base, str):
        try:
            return float(duration_ts) * float(Fraction(time_base))
        except (ValueError, ZeroDivisionError):
            pass
    return fallback


def stream_frame_rate(stream: dict[str, Any]) -> float | None:
    value = stream.get("avg_frame_rate") or stream.get("r_frame_rate")
    if not isinstance(value, str) or value == "0/0":
        return None
    try:
        return float(Fraction(value))
    except (ValueError, ZeroDivisionError):
        return None


def scan_visual_media(path: Path) -> tuple[bool, str]:
    result = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostats",
            "-i",
            str(path),
            "-an",
            "-vf",
            "blackdetect=d=0.5:pic_th=0.98,freezedetect=n=-60dB:d=2",
            "-f",
            "null",
            "-",
        ],
        text=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )
    if result.returncode != 0:
        return False, "ffmpeg visual scan failed"
    black = bool(re.search(r"black_start:", result.stderr))
    frozen = bool(re.search(r"freeze_start:", result.stderr))
    if black or frozen:
        return False, f"black_segment={black}, freeze_over_2s={frozen}"
    return True, "no black segment >=0.5s or freeze >=2s"


def audio_pcm_sha256(path: Path) -> str:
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


def measure_loudness(path: Path) -> tuple[float, float] | None:
    result = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostats",
            "-i",
            str(path),
            "-map",
            "0:a:0",
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
            "-f",
            "null",
            "-",
        ],
        text=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )
    blocks = re.findall(r"\{\s*\"input_i\".*?\}", result.stderr, flags=re.DOTALL)
    if not blocks:
        return None
    try:
        metrics = json.loads(blocks[-1])
        integrated = float(metrics["input_i"])
        peak = float(metrics["input_tp"])
    except (json.JSONDecodeError, KeyError, TypeError, ValueError):
        return None
    if not math.isfinite(integrated) or not math.isfinite(peak):
        return None
    return integrated, peak


def declared_file(
    v: Validator, relative: Any, sha_value: Any, location: str
) -> tuple[Path, str] | None:
    if not isinstance(relative, str) or not relative:
        v.error(f"{location}.path", "必须是非空路径")
        return None
    recorded_sha = normalize_sha(sha_value)
    if recorded_sha is None or not SHA256_PATTERN.fullmatch(recorded_sha):
        v.error(f"{location}.sha256", "必须记录合法 SHA-256")
        return None
    path = v.require_file(relative, f"{location}.path")
    if path is None:
        return None
    if sha256_file(path) != recorded_sha:
        v.error(f"{location}.sha256", "实际文件 hash 不匹配")
    return path, recorded_sha


def validate_audio_render_manifest(
    v: Validator,
    data: dict[str, Any],
    final: dict[str, Any],
    audio_mix: Path,
) -> None:
    manifest_asset = declared_file(
        v,
        final.get("audio_render_manifest_path"),
        final.get("audio_render_manifest_sha256"),
        "final.audio_render_manifest",
    )
    if manifest_asset is None:
        return
    try:
        manifest = read_json(manifest_asset[0])
    except (OSError, json.JSONDecodeError) as error:
        v.error("final.audio_render_manifest", f"无法读取：{error}")
        return
    if not isinstance(manifest, dict):
        v.error("final.audio_render_manifest", "必须是 JSON 对象")
        return
    if (
        manifest.get("schema_version") != "1.0"
        or manifest.get("version") != 1
        or manifest.get("mixer") != "mix_audio.py"
    ):
        v.error("final.audio_render_manifest", "schema/version/mixer 不匹配")
    if manifest.get("project_slug") != data.get("project", {}).get("slug"):
        v.error("final.audio_render_manifest.project_slug", "与项目不一致")
    if manifest.get("timeline_duration_seconds") != data.get("timeline", {}).get("planned_duration_seconds"):
        v.error("final.audio_render_manifest.timeline_duration_seconds", "与时间线不一致")
    audio = v.linked.get("audio", {})
    if manifest.get("mix_target") != audio.get("mix_target"):
        v.error("final.audio_render_manifest.mix_target", "必须与 approved Audio Brief 一致")
    expected_cues = [
        {
            "cue_id": cue.get("id"),
            "type": cue.get("type"),
            "version": cue.get("version"),
            "path": cue.get("asset"),
            "sha256": normalize_sha(cue.get("sha256")),
            "timeline_start_seconds": cue.get("timeline_start_seconds"),
            "timeline_end_seconds": cue.get("timeline_end_seconds"),
            "gain_db": cue.get("gain_db", 0.0),
        }
        for cue in audio.get("cues", [])
        if isinstance(cue, dict)
    ]
    manifest_cues = manifest.get("cues")
    if manifest_cues != expected_cues:
        v.error("final.audio_render_manifest.cues", "必须完整绑定 approved cue、时间与 gain")
    if not isinstance(manifest.get("filter_graph"), str) or not manifest.get("filter_graph"):
        v.error("final.audio_render_manifest.filter_graph", "必须记录实际 mixer filter graph")
    output_asset = validate_report_asset(
        v,
        manifest.get("output"),
        "final.audio_render_manifest.output",
        final.get("audio_mix_path"),
    )
    if output_asset is not None and output_asset[1] != normalize_sha(final.get("audio_mix_sha256")):
        v.error("final.audio_render_manifest.output.sha256", "必须匹配 final audio mix")
    output_entry = manifest.get("output", {})
    recorded_pcm = normalize_sha(output_entry.get("pcm_sha256")) if isinstance(output_entry, dict) else None
    if recorded_pcm is None or not SHA256_PATTERN.fullmatch(recorded_pcm):
        v.error("final.audio_render_manifest.output.pcm_sha256", "必须记录合法 PCM SHA-256")
        return
    try:
        actual_pcm = audio_pcm_sha256(audio_mix)
    except subprocess.CalledProcessError:
        v.error("final.audio_render_manifest.output", "无法解码最终 audio mix")
        return
    if actual_pcm != recorded_pcm:
        v.error("final.audio_render_manifest.output.pcm_sha256", "最终 audio mix PCM 与 manifest 不一致")
    if not manifest.get("created_at"):
        v.error("final.audio_render_manifest.created_at", "必须记录创建时间")

    verify_root = v.root / "qa"
    verify_root.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(prefix=".audio-replay-", dir=verify_root) as temporary:
            temporary_path = Path(temporary)
            replay_output = temporary_path / "mix.wav"
            replay_manifest = temporary_path / "manifest.json"
            command = [
                sys.executable,
                str(Path(__file__).with_name("mix_audio.py")),
                str(v.root),
                "--output",
                str(replay_output.relative_to(v.root)),
                "--manifest",
                str(replay_manifest.relative_to(v.root)),
                "--no-update-shotlist",
            ]
            result = subprocess.run(command, text=True, capture_output=True)
            if result.returncode != 0:
                raise ValueError(result.stderr.strip() or "mix replay failed")
            replay = read_json(replay_manifest)
            replay_pcm = normalize_sha(replay.get("output", {}).get("pcm_sha256"))
            if replay_pcm != recorded_pcm:
                v.error("final.audio_render_manifest", "从 approved cues 重放得到的 PCM 不匹配")
    except (OSError, ValueError, json.JSONDecodeError) as error:
        v.error("final.audio_render_manifest", f"无法重放 audio mix：{error}")


def validate_render_manifest(
    v: Validator, data: dict[str, Any], final: dict[str, Any], output: Path, tolerance: float
) -> None:
    manifest_asset = declared_file(
        v,
        final.get("render_manifest_path"),
        final.get("render_manifest_sha256"),
        "final.render_manifest",
    )
    if manifest_asset is None:
        return
    manifest_path, _ = manifest_asset
    try:
        manifest = read_json(manifest_path)
    except (OSError, json.JSONDecodeError) as error:
        v.error("final.render_manifest", f"无法读取：{error}")
        return
    if not isinstance(manifest, dict) or manifest.get("schema_version") != "1.0":
        v.error("final.render_manifest", "schema_version 必须为 1.0")
        return
    project = data.get("project", {})
    if manifest.get("project_slug") != project.get("slug"):
        v.error("final.render_manifest.project_slug", "与项目不一致")
    if manifest.get("transition_support") != "cut_only":
        v.error("final.render_manifest.transition_support", "当前 renderer 必须为 cut_only")
    manifest_resolution = manifest.get("resolution", {})
    expected_resolution = project.get("resolution", {})
    if manifest.get("frame_rate") != project.get("frame_rate"):
        v.error("final.render_manifest.frame_rate", "与项目不一致")
    if (
        not isinstance(manifest_resolution, dict)
        or manifest_resolution.get("width") != expected_resolution.get("width")
        or manifest_resolution.get("height") != expected_resolution.get("height")
    ):
        v.error("final.render_manifest.resolution", "与项目不一致")

    output_entry = manifest.get("output")
    output_asset = validate_report_asset(
        v, output_entry, "final.render_manifest.output", final.get("real_video_path")
    )
    if output_asset is not None and output_asset[1] != sha256_file(output):
        v.error("final.render_manifest.output.sha256", "与 final 实际 hash 不一致")

    audio_entry = manifest.get("audio_mix")
    audio_asset = validate_report_asset(
        v, audio_entry, "final.render_manifest.audio_mix", final.get("audio_mix_path")
    )
    if audio_asset is not None and normalize_sha(final.get("audio_mix_sha256")) != audio_asset[1]:
        v.error("final.audio_mix_sha256", "与 render manifest 不一致")
    audio_render_asset = validate_report_asset(
        v,
        audio_entry.get("audio_render_manifest") if isinstance(audio_entry, dict) else None,
        "final.render_manifest.audio_mix.audio_render_manifest",
        final.get("audio_render_manifest_path"),
    )
    if (
        audio_render_asset is not None
        and audio_render_asset[1] != normalize_sha(final.get("audio_render_manifest_sha256"))
    ):
        v.error("final.audio_render_manifest_sha256", "与 render manifest 不一致")
    linked_audio = v.linked.get("audio", {})
    expected_cues = linked_audio.get("cues", []) if isinstance(linked_audio, dict) else []
    manifest_cues = audio_entry.get("cue_inputs") if isinstance(audio_entry, dict) else None
    if not isinstance(manifest_cues, list) or len(manifest_cues) != len(expected_cues):
        v.error("final.render_manifest.audio_mix.cue_inputs", "必须完整绑定所有 approved cue")
    else:
        for cue_index, (manifest_cue, expected_cue) in enumerate(
            zip(manifest_cues, expected_cues, strict=True)
        ):
            location = f"final.render_manifest.audio_mix.cue_inputs[{cue_index}]"
            if not isinstance(manifest_cue, dict) or (
                manifest_cue.get("cue_id") != expected_cue.get("id")
                or manifest_cue.get("type") != expected_cue.get("type")
                or manifest_cue.get("version") != expected_cue.get("version")
            ):
                v.error(location, "cue id/type/version 必须与 Audio Brief 一致")
                continue
            cue_asset = validate_report_asset(
                v,
                manifest_cue,
                location,
                expected_cue.get("asset"),
            )
            if cue_asset is not None and cue_asset[1] != normalize_sha(expected_cue.get("sha256")):
                v.error(f"{location}.sha256", "必须与 approved cue SHA-256 一致")

    voice = linked_audio.get("voice", {}) if isinstance(linked_audio, dict) else {}
    sample_approval = voice.get("sample_approval", {}) if isinstance(voice, dict) else {}
    voice_selection = audio_entry.get("voice_selection") if isinstance(audio_entry, dict) else None
    if voice.get("required") is True:
        if not isinstance(voice_selection, dict) or (
            voice_selection.get("required") is not True
            or voice_selection.get("provider") != sample_approval.get("approved_provider")
            or voice_selection.get("voice") != sample_approval.get("approved_voice")
        ):
            v.error("final.render_manifest.audio_mix.voice_selection", "必须绑定已批准的 production 音色")
        else:
            approved_sample = sample_approval.get("approved_sample", {})
            sample_asset = validate_report_asset(
                v,
                voice_selection.get("approved_sample"),
                "final.render_manifest.audio_mix.voice_selection.approved_sample",
                approved_sample.get("path") if isinstance(approved_sample, dict) else None,
            )
            if sample_asset is not None and sample_asset[1] != normalize_sha(approved_sample.get("sha256")):
                v.error(
                    "final.render_manifest.audio_mix.voice_selection.approved_sample.sha256",
                    "必须与已批准音色样本 SHA-256 一致",
                )

    manifest_shots = manifest.get("shots")
    shots = data.get("shots", [])
    expected_ids = [shot.get("id") for shot in shots if isinstance(shot, dict)]
    if not isinstance(manifest_shots, list) or [item.get("shot_id") for item in manifest_shots if isinstance(item, dict)] != expected_ids:
        v.error("final.render_manifest.shots", "镜头顺序必须与 shotlist 完全一致")
        return
    for index, (entry, shot) in enumerate(zip(manifest_shots, shots, strict=True)):
        location = f"final.render_manifest.shots[{index}]"
        artifacts = shot.get("artifacts", {})
        real_asset = validate_report_asset(
            v, entry.get("real_clip"), f"{location}.real_clip", artifacts.get("real_clip")
        )
        edited_asset = validate_report_asset(
            v, entry.get("edited_clip"), f"{location}.edited_clip", artifacts.get("edited_clip")
        )
        if real_asset is not None and normalize_sha(artifacts.get("real_clip_sha256")) != real_asset[1]:
            v.error(f"shots[{index}].artifacts.real_clip_sha256", "与 render manifest 不一致")
        if edited_asset is not None and normalize_sha(artifacts.get("edited_clip_sha256")) != edited_asset[1]:
            v.error(f"shots[{index}].artifacts.edited_clip_sha256", "与 render manifest 不一致")
        manifest_edit = entry.get("edit")
        shot_edit = shot.get("edit", {})
        expected_edit = {
            "source_in_seconds": float(shot_edit.get("source_in_seconds", 0)),
            "source_out_seconds": float(shot_edit.get("source_out_seconds", 0)),
            "timeline_start_seconds": float(shot_edit.get("timeline_start_seconds", 0)),
            "timeline_end_seconds": float(shot_edit.get("timeline_end_seconds", 0)),
        }
        if manifest_edit != expected_edit:
            v.error(f"{location}.edit", "与 approved shotlist 时间线不一致")
        if edited_asset is not None:
            try:
                edited_media = probe_media(v.root / edited_asset[0])
                edited_duration = float(edited_media.get("format", {}).get("duration"))
                expected_duration = float(shot_edit.get("timeline_duration_seconds"))
                if not close_enough(edited_duration, expected_duration, tolerance):
                    v.error(f"{location}.edited_clip", "实际时长与时间线不一致")
            except (subprocess.CalledProcessError, json.JSONDecodeError, TypeError, ValueError):
                v.error(f"{location}.edited_clip", "无法探测 edited clip")


def validate_mechanical_report(
    v: Validator,
    final: dict[str, Any],
    output: Path,
    actual: dict[str, float | int],
    tolerance: float,
) -> None:
    report_asset = declared_file(
        v,
        final.get("mechanical_qa_report_path"),
        final.get("mechanical_qa_report_sha256"),
        "final.mechanical_qa_report",
    )
    if report_asset is None:
        return
    report_path, _ = report_asset
    try:
        report = read_json(report_path)
    except (OSError, json.JSONDecodeError) as error:
        v.error("final.mechanical_qa_report", f"无法读取：{error}")
        return
    if not isinstance(report, dict) or report.get("schema_version") != "1.0":
        v.error("final.mechanical_qa_report", "schema_version 必须为 1.0")
        return
    if report.get("status") != "pass" or not report.get("checked_by") or not report.get("checked_at"):
        v.error("final.mechanical_qa_report", "必须 pass 并记录执行者和时间")
    report_video = validate_report_asset(
        v, report.get("final_video"), "final.mechanical_qa_report.final_video", final.get("real_video_path")
    )
    if report_video is not None and report_video[1] != sha256_file(output):
        v.error("final.mechanical_qa_report.final_video", "与 final 实际 hash 不一致")
    checks = report.get("checks")
    if (
        not isinstance(checks, dict)
        or set(checks) != REQUIRED_MECHANICAL_CHECKS
        or any(value != "pass" for value in checks.values())
    ):
        v.error("final.mechanical_qa_report.checks", "固定且完整的机械检查集合必须全部 pass")
    measurements = report.get("measurements")
    if not isinstance(measurements, dict):
        v.error("final.mechanical_qa_report.measurements", "必须是对象")
        return
    exact_fields = ("width", "height", "sample_rate_hz", "channels")
    for field in exact_fields:
        if measurements.get(field) != actual.get(field):
            v.error(f"final.mechanical_qa_report.measurements.{field}", "与实际测量不一致")
    approximate_fields = (
        "duration_seconds",
        "frame_rate",
        "integrated_lufs",
        "true_peak_db",
        "av_duration_delta_seconds",
    )
    for field in approximate_fields:
        measured = measurements.get(field)
        expected = actual.get(field)
        allowed = 0.25 if field in {"integrated_lufs", "true_peak_db"} else tolerance
        if not is_number(measured) or not is_number(expected) or not close_enough(float(measured), float(expected), allowed):
            v.error(f"final.mechanical_qa_report.measurements.{field}", "与实际测量不一致")


def validate_human_report(
    v: Validator,
    data: dict[str, Any],
    final: dict[str, Any],
    output: Path,
) -> None:
    report_asset = declared_file(
        v,
        final.get("human_qa_report_path"),
        final.get("human_qa_report_sha256"),
        "final.human_qa_report",
    )
    if report_asset is None:
        return
    try:
        report = read_json(report_asset[0])
    except (OSError, json.JSONDecodeError) as error:
        v.error("final.human_qa_report", f"无法读取：{error}")
        return
    if not isinstance(report, dict):
        v.error("final.human_qa_report", "必须是 JSON 对象")
        return
    if report.get("schema_version") != "1.0" or report.get("version") != 1:
        v.error("final.human_qa_report", "schema/version 必须为 1.0/1")
    if (
        report.get("status") != "approved"
        or report.get("approval_kind") != "user_attestation"
        or report.get("trust_model") != "local_unsigned"
        or not report.get("approved_by")
        or not report.get("approved_at")
    ):
        v.error("final.human_qa_report", "必须是带审批者/时间的本地用户 attestation")
    v.warn("final.human_qa_report", "local_unsigned 只防意外漂移，不抵御可重写审批文件的恶意执行者")
    report_video = validate_report_asset(
        v,
        report.get("final_video"),
        "final.human_qa_report.final_video",
        final.get("real_video_path"),
    )
    if report_video is not None and report_video[1] != sha256_file(output):
        v.error("final.human_qa_report.final_video.sha256", "必须匹配最终视频")
    audio_mix = validate_report_asset(
        v,
        report.get("audio_mix"),
        "final.human_qa_report.audio_mix",
        final.get("audio_mix_path"),
    )
    if audio_mix is not None and audio_mix[1] != normalize_sha(final.get("audio_mix_sha256")):
        v.error("final.human_qa_report.audio_mix.sha256", "必须匹配最终音频 mix")
    gates = data.get("gates", {})
    for key, report_key in (("style", "style_profile"), ("reference_pack", "reference_pack")):
        gate_artifact = gates.get(key, {}).get("artifact", {})
        entry = report.get(report_key)
        asset = validate_report_asset(
            v,
            entry,
            f"final.human_qa_report.{report_key}",
            gate_artifact.get("path"),
        )
        if (
            asset is not None
            and (
                asset[1] != normalize_sha(gate_artifact.get("sha256"))
                or not isinstance(entry, dict)
                or entry.get("version") != gate_artifact.get("version")
            )
        ):
            v.error(f"final.human_qa_report.{report_key}", "必须绑定当前 approved gate artifact")
    audio = v.linked.get("audio", {})
    sample_approval = audio.get("voice", {}).get("sample_approval", {})
    voice = report.get("approved_voice")
    if not isinstance(voice, dict) or (
        voice.get("provider") != sample_approval.get("approved_provider")
        or voice.get("voice") != sample_approval.get("approved_voice")
    ):
        v.error("final.human_qa_report.approved_voice", "必须匹配 approved production voice")
    else:
        approved_sample = sample_approval.get("approved_sample", {})
        sample_asset = validate_report_asset(
            v,
            voice.get("sample"),
            "final.human_qa_report.approved_voice.sample",
            approved_sample.get("path") if isinstance(approved_sample, dict) else None,
        )
        if sample_asset is not None and sample_asset[1] != normalize_sha(approved_sample.get("sha256")):
            v.error("final.human_qa_report.approved_voice.sample.sha256", "必须匹配获批音色样本")
    shots = [shot for shot in data.get("shots", []) if isinstance(shot, dict)]
    report_shots = report.get("shots")
    if not isinstance(report_shots, list) or len(report_shots) != len(shots):
        v.error("final.human_qa_report.shots", "必须逐镜绑定 clip 与 consumed references")
    else:
        for index, (entry, shot) in enumerate(zip(report_shots, shots, strict=True)):
            location = f"final.human_qa_report.shots[{index}]"
            if not isinstance(entry, dict) or entry.get("shot_id") != shot.get("id"):
                v.error(location, "shot_id/顺序必须与 shotlist 一致")
                continue
            clip = validate_report_asset(
                v,
                entry.get("real_clip"),
                f"{location}.real_clip",
                shot.get("artifacts", {}).get("real_clip"),
            )
            if clip is not None and clip[1] != normalize_sha(shot.get("artifacts", {}).get("real_clip_sha256")):
                v.error(f"{location}.real_clip.sha256", "必须匹配真实 clip")
            expected_references = [
                {
                    "reference_id": consume.get("reference_id"),
                    "version": consume.get("version"),
                    "sha256": normalize_sha(consume.get("sha256")),
                }
                for consume in shot.get("consumes", [])
                if isinstance(consume, dict)
            ]
            if entry.get("consumed_references") != expected_references:
                v.error(f"{location}.consumed_references", "必须绑定该镜全部 approved references")
    checks = report.get("checks")
    if (
        not isinstance(checks, dict)
        or set(checks) != REQUIRED_HUMAN_CHECKS
        or any(value != "approved" for value in checks.values())
    ):
        v.error("final.human_qa_report.checks", "固定且完整的 Human AV checklist 必须全部 approved")
    final_approval_id = gates.get("final", {}).get("approval_id")
    final_record = next(
        (
            item
            for item in data.get("approval_history", [])
            if isinstance(item, dict) and item.get("approval_id") == final_approval_id
        ),
        None,
    )
    if isinstance(final_record, dict) and final_record.get("approved_by") != report.get("approved_by"):
        v.error("final.human_qa_report.approved_by", "必须与 Final gate 审批者一致")


def validate_final(v: Validator, data: dict[str, Any], tolerance: float) -> None:
    if v.level < MODES["final"]:
        return
    project = data.get("project", {})
    final = data.get("final")
    if not isinstance(final, dict):
        v.error("final", "必须是对象")
        return

    for index, shot in enumerate(data.get("shots", [])):
        if not isinstance(shot, dict):
            continue
        artifacts = shot.get("artifacts", {})
        validate_generation_receipt(v, data, shot, f"shots[{index}].artifacts")
        validate_tail_extraction(v, data, shot, f"shots[{index}].artifacts")
        validate_first_frame_receipt(v, data, shot, f"shots[{index}].artifacts")
        real_asset = declared_file(
            v,
            artifacts.get("real_clip"),
            artifacts.get("real_clip_sha256"),
            f"shots[{index}].artifacts.real_clip",
        )
        if real_asset is not None and "animatic" in Path(real_asset[0]).parts:
            v.error(f"shots[{index}].artifacts.real_clip", "animatic 不能进入 final")
        if real_asset is not None and shutil.which("ffprobe") is not None:
            try:
                real_media = probe_media(real_asset[0])
                real_videos = [
                    stream
                    for stream in real_media.get("streams", [])
                    if stream.get("codec_type") == "video"
                ]
                if not real_videos:
                    v.error(f"shots[{index}].artifacts.real_clip", "真实 clip 缺少 video stream")
                actual_duration = float(real_media.get("format", {}).get("duration"))
                generated_duration = float(shot.get("generation", {}).get("duration_seconds"))
                if not close_enough(actual_duration, generated_duration, tolerance):
                    v.error(
                        f"shots[{index}].artifacts.real_clip",
                        "实际素材时长必须匹配声明的 6/10 秒 generation duration",
                    )
            except (subprocess.CalledProcessError, json.JSONDecodeError, TypeError, ValueError):
                v.error(f"shots[{index}].artifacts.real_clip", "无法探测真实 clip")
        declared_file(
            v,
            artifacts.get("edited_clip"),
            artifacts.get("edited_clip_sha256"),
            f"shots[{index}].artifacts.edited_clip",
        )
        qa = shot.get("qa", {})
        if qa.get("mechanical", {}).get("status") != "pass":
            v.error(f"shots[{index}].qa.mechanical.status", "必须 pass")
        if qa.get("human_visual", {}).get("status") != "approved":
            v.error(f"shots[{index}].qa.human_visual.status", "必须 approved")
        if project.get("final_requires_audio") and qa.get("human_audio", {}).get("status") != "approved":
            v.error(f"shots[{index}].qa.human_audio.status", "必须 approved")

    if final.get("mechanical_qa_status") != "pass":
        v.error("final.mechanical_qa_status", "必须 pass")
    if final.get("human_visual_qa_status") != "approved":
        v.error("final.human_visual_qa_status", "必须 approved")
    if project.get("final_requires_audio") and final.get("human_audio_qa_status") != "approved":
        v.error("final.human_audio_qa_status", "必须 approved")

    output_asset = declared_file(
        v,
        final.get("real_video_path"),
        data.get("gates", {}).get("final", {}).get("artifact", {}).get("sha256"),
        "final.real_video",
    )
    if output_asset is None:
        return
    output, _ = output_asset
    if shutil.which("ffprobe") is None or shutil.which("ffmpeg") is None:
        v.error("final.real_video", "缺少 ffprobe/ffmpeg，无法验证最终媒体")
        return
    try:
        media = probe_media(output)
        decode = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", str(output), "-f", "null", "-"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
        )
        if decode.returncode != 0:
            v.error("final.real_video", "全片解码失败")
    except (subprocess.CalledProcessError, json.JSONDecodeError) as error:
        v.error("final.real_video", f"ffprobe 失败：{error}")
        return
    visual_ok, visual_message = scan_visual_media(output)
    if not visual_ok:
        v.error("final.real_video", f"黑帧/冻结复检失败：{visual_message}")

    streams = media.get("streams", [])
    videos = [stream for stream in streams if stream.get("codec_type") == "video"]
    audios = [stream for stream in streams if stream.get("codec_type") == "audio"]
    if final.get("has_video_stream") is not bool(videos):
        v.error("final.has_video_stream", "必须与实际媒体一致")
    if final.get("has_audio_stream") is not bool(audios):
        v.error("final.has_audio_stream", "必须与实际媒体一致")
    if not videos:
        v.error("final.real_video", "缺少 video stream")
        return
    video = videos[0]
    resolution = project.get("resolution", {})
    if video.get("width") != resolution.get("width") or video.get("height") != resolution.get("height"):
        v.error("final.real_video", "分辨率与项目不一致")
    actual_fps = stream_frame_rate(video)
    expected_fps = float(project.get("frame_rate", 0))
    if actual_fps is None or not close_enough(actual_fps, expected_fps, 1e-3):
        v.error("final.real_video", "帧率与项目不一致")

    format_duration_raw = media.get("format", {}).get("duration")
    try:
        format_duration = float(format_duration_raw)
    except (TypeError, ValueError):
        format_duration = None
        v.error("final.real_video", "无法解析媒体时长")
    target = data.get("timeline", {}).get("planned_duration_seconds")
    if format_duration is not None and is_number(target) and not close_enough(format_duration, float(target), tolerance):
        v.error("final.real_video", "媒体时长与编辑时间线不一致")

    loudness: tuple[float, float] | None = None
    audio_stream_duration: float | None = None
    if project.get("final_requires_audio"):
        if not audios:
            v.error("final.real_video", "final_requires_audio=true，但缺少 audio stream")
        else:
            audio = audios[0]
            if audio.get("sample_rate") != "48000" or audio.get("channels") not in {1, 2}:
                v.error("final.real_video", "音轨必须为 48kHz mono/stereo")
            audio_stream_duration = stream_duration(audio, format_duration)
            video_stream_duration = stream_duration(video, format_duration)
            av_delta = (
                abs(video_stream_duration - audio_stream_duration)
                if video_stream_duration is not None and audio_stream_duration is not None
                else None
            )
            mix_target = v.linked.get("audio", {}).get("mix_target", {})
            av_tolerance = mix_target.get("av_duration_tolerance_seconds", 0.1)
            if av_delta is None or av_delta > float(av_tolerance):
                v.error("final.real_video", "A/V stream 时长不同步")
            loudness = measure_loudness(output)
            if loudness is None:
                v.error("final.real_video", "无法测量 loudness/true peak，或音轨近似静音")
            else:
                target_lufs = float(mix_target.get("target_lufs", -16.0))
                max_peak = float(mix_target.get("true_peak_db", -1.5))
                if abs(loudness[0] - target_lufs) > 2.0:
                    v.error("final.real_video", "实际 integrated loudness 超出目标 ±2 LUFS")
                if loudness[1] > max_peak:
                    v.error("final.real_video", "实际 true peak 超出上限")

    audio_mix = declared_file(
        v,
        final.get("audio_mix_path"),
        final.get("audio_mix_sha256"),
        "final.audio_mix",
    )
    if project.get("final_requires_audio") and audio_mix is None:
        v.error("final.audio_mix", "必须绑定实际 audio mix")
    if project.get("final_requires_audio") and audio_mix is not None:
        validate_audio_render_manifest(v, data, final, audio_mix[0])

    validate_render_manifest(v, data, final, output, tolerance)

    actual_metrics = {
        "duration_seconds": format_duration,
        "width": video.get("width"),
        "height": video.get("height"),
        "frame_rate": actual_fps,
        "sample_rate_hz": int(audios[0]["sample_rate"]) if audios else None,
        "channels": audios[0].get("channels") if audios else None,
        "integrated_lufs": loudness[0] if loudness else None,
        "true_peak_db": loudness[1] if loudness else None,
        "av_duration_delta_seconds": (
            abs(stream_duration(video, format_duration) - audio_stream_duration)
            if audio_stream_duration is not None and stream_duration(video, format_duration) is not None
            else None
        ),
    }
    validate_mechanical_report(v, final, output, actual_metrics, tolerance)
    validate_human_report(v, data, final, output)

    metrics = final.get("audio_metrics")
    if project.get("final_requires_audio"):
        if not isinstance(metrics, dict) or loudness is None:
            v.error("final.audio_metrics", "必须记录实际 loudness 与 true peak")
        else:
            recorded_lufs = metrics.get("integrated_lufs")
            recorded_peak = metrics.get("true_peak_db")
            if not is_number(recorded_lufs) or not close_enough(float(recorded_lufs), loudness[0], 0.25):
                v.error("final.audio_metrics.integrated_lufs", "与实际测量不一致")
            if not is_number(recorded_peak) or not close_enough(float(recorded_peak), loudness[1], 0.25):
                v.error("final.audio_metrics.true_peak_db", "与实际测量不一致")


def validate(root: Path, mode: str) -> tuple[list[str], list[str]]:
    validator = Validator(root, mode)
    data = load_shotlist(validator)
    if data is None:
        return validator.errors, validator.warnings
    fps, tolerance = validate_project_settings(validator, data)
    validate_shots(validator, data, fps, tolerance)
    validate_gate_bindings(validator, data)
    load_linked_files(validator, data)
    validate_storyboard_dependencies(validator, data)
    validate_video_api(validator, data)
    validate_continuation_workflow(validator, data)
    validate_mode_gates(validator, data)
    validate_capability_report(validator, data)
    validate_plan_approval_reports(validator, data)
    validate_pilot_report(validator, data)
    validate_final(validator, data, tolerance)
    return validator.errors, validator.warnings


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="校验 story-to-video v2 项目。")
    parser.add_argument("project", type=Path, help="包含 shotlist.json 的项目目录")
    parser.add_argument("--mode", choices=MODES, default="structure")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    errors, warnings = validate(args.project, args.mode)
    for warning in warnings:
        print(f"WARN: {warning}")
    for error in errors:
        print(f"ERROR: {error}", file=sys.stderr)
    if errors:
        print(f"FAIL: {len(errors)} error(s), {len(warnings)} warning(s)", file=sys.stderr)
        return 1
    print(f"PASS: {args.mode} ({len(warnings)} warning(s))")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
