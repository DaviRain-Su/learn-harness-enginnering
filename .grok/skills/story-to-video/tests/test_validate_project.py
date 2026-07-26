from __future__ import annotations

import copy
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SKILL_ROOT = Path(__file__).resolve().parents[1]
REFERENCES = SKILL_ROOT / "references"
SCRIPTS = SKILL_ROOT / "scripts"
MEDIA_CACHE = SKILL_ROOT / "tests/.tmp/media-cache"
sys.path.insert(0, str(SCRIPTS))

from extract_tail import extract_frame, frame_pixels  # noqa: E402
from validate_project import (  # noqa: E402
    audio_pcm_sha256,
    continuation_request_fingerprint,
    production_plan_fingerprint,
    sha256_file,
    validate,
    video_request_fingerprint,
)


class ProjectFixture:
    def __init__(self, root: Path) -> None:
        self.root = root

    def copy_template(self) -> dict:
        data = json.loads((REFERENCES / "shotlist-template.json").read_text(encoding="utf-8"))
        self.write_json("shotlist.json", data)
        return data

    def read_shotlist(self) -> dict:
        return json.loads((self.root / "shotlist.json").read_text(encoding="utf-8"))

    def write_shotlist(self, data: dict) -> None:
        self.write_json("shotlist.json", data)

    def write_json(self, relative: str, data: dict) -> Path:
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return path

    def read_json(self, relative: str) -> dict:
        return json.loads((self.root / relative).read_text(encoding="utf-8"))

    def write_bytes(self, relative: str, content: bytes = b"fixture") -> Path:
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        return path

    def refresh_gate_binding(self, data: dict, gate_name: str) -> None:
        gate = data["gates"][gate_name]
        artifact = gate.get("artifact")
        if not isinstance(artifact, dict):
            return
        path = self.root / artifact["path"]
        artifact["sha256"] = sha256_file(path)
        approval_id = gate.get("approval_id")
        for record in data["approval_history"]:
            if record.get("approval_id") == approval_id:
                record["artifact"] = copy.deepcopy(artifact)
                break

    def approve_gate(self, data: dict, gate_name: str, status: str | None = None) -> None:
        gate = data["gates"][gate_name]
        gate["status"] = status or ("passed" if gate_name == "capability" else "approved")
        approval_id = f"approval-{gate_name}"
        gate["approval_id"] = approval_id
        artifact = gate.get("artifact")
        record_artifact = None
        if isinstance(artifact, dict):
            path = self.root / artifact["path"]
            if not path.is_file():
                self.write_json(
                    artifact["path"],
                    {
                        "schema_version": "1.0",
                        "version": artifact["version"],
                        "gate": gate_name,
                        "status": gate["status"],
                    },
                )
            artifact["sha256"] = sha256_file(path)
            record_artifact = copy.deepcopy(artifact)
        data["approval_history"].append(
            {
                "approval_id": approval_id,
                "gate": gate_name,
                "decision": "approved",
                "artifact": record_artifact,
                "approved_by": "test-user",
                "approved_at": "2026-07-25T00:00:00Z",
                "revokes": None,
            }
        )

    def expand_to_three_shots(self, data: dict, reference_hashes: dict[str, str]) -> None:
        base = data["shots"][0]
        shots = []
        for index in range(3):
            number = index + 1
            shot = copy.deepcopy(base)
            shot_id = f"shot-{number:03d}"
            shot["id"] = shot_id
            shot["story_beat"] = f"连续 Pilot 节拍 {number}"
            shot["generation"]["first_frame_prompt"] = f"锁定风格与场景的第 {number} 镜首帧"
            shot["generation"]["motion_prompt"] = f"连续动作第 {number} 段，一个主体动作"
            shot["edit"].update(
                {
                    "source_in_seconds": 0.0,
                    "source_out_seconds": 1.5,
                    "playback_rate": 1.0,
                    "timeline_start_seconds": index * 1.5,
                    "timeline_end_seconds": (index + 1) * 1.5,
                    "timeline_duration_seconds": 1.5,
                    "transition_in": {"type": "cut", "overlap_seconds": 0.0},
                }
            )
            for consume in shot["consumes"]:
                consume["sha256"] = reference_hashes[consume["reference_id"]]
            tail_path = f"chains/chain-001/tail-{shot_id}.png"
            shot["artifacts"]["first_frame"] = f"frames/{shot_id}.jpg"
            shot["artifacts"]["tail_frame"] = tail_path
            if index == 0:
                shot["chain"].update(
                    {
                        "chain_id": "chain-001",
                        "chain_index": 1,
                        "mode": "reset",
                        "predecessor_id": None,
                        "source_end_frame": None,
                    }
                )
                shot["lineage"]["continuity_method"] = "scene_root_reset"
            else:
                predecessor = f"shot-{index:03d}"
                predecessor_tail = f"chains/chain-001/tail-{predecessor}.png"
                shot["chain"].update(
                    {
                        "chain_id": "chain-001",
                        "chain_index": number,
                        "mode": "continue",
                        "predecessor_id": predecessor,
                        "source_end_frame": predecessor_tail,
                    }
                )
                shot["lineage"]["continuity_method"] = "tail_conditioned_imagine_video_source"
            first_frame = self.write_bytes(shot["artifacts"]["first_frame"], f"frame-{number}".encode())
            shot["artifacts"]["first_frame_sha256"] = sha256_file(first_frame)
            shot["status"]["first_frame"] = "qa_passed"
            shots.append(shot)
        data["shots"] = shots

    def make_test_audio_asset(self, relative: str, duration: float) -> Path:
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                f"sine=frequency=220:sample_rate=48000:duration={duration}",
                "-af",
                "volume=-3dB",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-c:a",
                "pcm_s16le",
                str(path),
            ],
            check=True,
        )
        return path

    def prepare_storyboard(self, *, real_audio: bool = False) -> dict:
        data = self.copy_template()

        references = json.loads(
            (REFERENCES / "reference-pack-template.json").read_text(encoding="utf-8")
        )
        references["approval_status"] = "approved"
        by_id: dict[str, dict] = {}
        for item in references["items"]:
            path = self.write_bytes(item["path"], item["id"].encode("utf-8"))
            item["sha256"] = sha256_file(path)
            item["approval"]["status"] = "approved"
            item["approval"]["approved_by"] = "test-user"
            item["approval"]["approved_at"] = "2026-07-25T00:00:00Z"
            item["license"]["type"] = "internal"
            item["required_for"] = ["shot-001", "shot-002", "shot-003"]
            by_id[item["id"]] = item
        self.write_json("reference-pack/manifest.json", references)

        style = json.loads((REFERENCES / "style-profile-template.json").read_text(encoding="utf-8"))
        style["user_direction"] = "克制写实的三维国漫电影感，冷青城市夜景"
        style["render_medium"] = "stylized_3d_animation"
        style["positive_style_prompt"] = "统一三维角色材质、冷青夜景、电影镜头与低饱和暖色点光"
        style["master_style_frame"]["sha256"] = by_id["ref-style-master"]["sha256"]
        style["master_style_frame"]["approval_status"] = "approved"
        style["lock"]["status"] = "locked"
        style["lock"]["locked_at"] = "2026-07-25T00:00:00Z"
        self.write_json("style-profile.json", style)

        audio = json.loads((REFERENCES / "audio-brief-template.json").read_text(encoding="utf-8"))
        if real_audio:
            cue_asset = self.make_test_audio_asset("audio/voice/voice-001.wav", 2.8)
            voice_sample = self.root / "audio/voice-samples/narrator-v1.wav"
            voice_sample.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(cue_asset, voice_sample)
        else:
            voice_sample = self.write_bytes("audio/voice-samples/narrator-v1.wav", b"voice-sample")
            cue_asset = self.write_bytes("audio/voice/voice-001.wav", b"approved-voice-cue")
        audio["voice"]["preview_provider"].update(
            {"provider": "test_tts", "voice": "restrained-young-male", "status": "sampled"}
        )
        audio["voice"]["production_provider"].update(
            {"provider": "test_tts", "voice": "restrained-young-male", "status": "approved"}
        )
        voice_sample_asset = {
            "path": str(voice_sample.relative_to(self.root)),
            "sha256": sha256_file(voice_sample),
            "provider": "test_tts",
            "voice": "restrained-young-male",
            "stage": "production",
        }
        audio["voice"]["sample_approval"].update(
            {
                "status": "approved",
                "samples": [voice_sample_asset],
                "approved_sample": {
                    "path": voice_sample_asset["path"],
                    "sha256": voice_sample_asset["sha256"],
                },
                "approved_voice": "restrained-young-male",
                "approved_provider": "test_tts",
                "approved_by": "test-user",
                "approved_at": "2026-07-25T00:00:00Z",
            }
        )
        audio["cues"][0].update(
            {
                "asset": str(cue_asset.relative_to(self.root)),
                "sha256": sha256_file(cue_asset),
                "status": "approved",
            }
        )
        audio["approval"].update(
            {
                "status": "approved",
                "approved_by": "test-user",
                "approved_at": "2026-07-25T00:00:00Z",
            }
        )
        self.write_json("audio/audio-brief.json", audio)

        reference_hashes = {item_id: item["sha256"] for item_id, item in by_id.items()}
        self.expand_to_three_shots(data, reference_hashes)
        for gate in ("audio", "style", "reference_pack"):
            self.approve_gate(data, gate)
        self.write_shotlist(data)
        return data

    def make_real_clip(self, relative: str, variant: int) -> Path:
        MEDIA_CACHE.mkdir(parents=True, exist_ok=True)
        cached = MEDIA_CACHE / f"clip-{variant}.mp4"
        if not cached.is_file():
            subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "testsrc2=size=160x90:rate=24:duration=6",
                    "-vf",
                    f"hue=h={variant * 55}",
                    "-an",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "ultrafast",
                    "-pix_fmt",
                    "yuv420p",
                    str(cached),
                ],
                check=True,
            )
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(cached, path)
        return path

    def gate_artifact_identity(self, data: dict, gate_name: str) -> dict:
        artifact = data["gates"][gate_name]["artifact"]
        return {
            "path": artifact["path"],
            "version": artifact["version"],
            "sha256": artifact["sha256"],
        }

    def write_storyboard_report(self, data: dict) -> None:
        self.write_json(
            "qa/storyboard-approval.json",
            {
                "schema_version": "1.0",
                "version": 1,
                "status": "approved",
                "production_plan_fingerprint": production_plan_fingerprint(data),
                "shot_ids": [shot["id"] for shot in data["shots"]],
                "upstream_artifacts": {
                    key: self.gate_artifact_identity(data, key)
                    for key in ("audio", "style", "reference_pack")
                },
                "first_frames": [
                    {
                        "shot_id": shot["id"],
                        "path": shot["artifacts"]["first_frame"],
                        "sha256": shot["artifacts"]["first_frame_sha256"],
                    }
                    for shot in data["shots"]
                ],
                "approved_by": "test-user",
                "approved_at": "2026-07-25T00:00:00Z",
            },
        )

    def capability_fingerprint(self, data: dict) -> str:
        shot = data["shots"][0]
        return video_request_fingerprint(
            data["video_api"]["workflow_command"],
            shot["artifacts"]["first_frame_sha256"],
            shot["generation"]["motion_prompt"],
            6,
            data["project"]["resolution"]["name"],
        )

    def write_capability_report(self, data: dict) -> None:
        shot = data["shots"][0]
        self.write_json(
            "qa/video-api-preflight.json",
            {
                "schema_version": "1.0",
                "version": 1,
                "status": "passed",
                "workflow_command": data["video_api"]["workflow_command"],
                "observed_capabilities": data["video_api"]["observed_capabilities"],
                "max_concurrency": data["video_api"]["max_concurrency"],
                "test_request": {
                    "request_fingerprint": self.capability_fingerprint(data),
                    "shot_id": shot["id"],
                    "input_frame": {
                        "path": shot["artifacts"]["first_frame"],
                        "sha256": shot["artifacts"]["first_frame_sha256"],
                    },
                    "duration": 6,
                    "resolution_name": data["project"]["resolution"]["name"],
                    "status": "succeeded",
                    "output_clip": {
                        "path": shot["artifacts"]["real_clip"],
                        "sha256": shot["artifacts"]["real_clip_sha256"],
                    },
                },
                "zdr_requires_upload_url": data["video_api"]["zdr_requires_upload_url"],
                "upload_url_available": data["video_api"]["upload_url_available"],
                "checked_by": "test-user",
                "checked_at": "2026-07-25T00:00:00Z",
            },
        )

    def write_batch_report(self, data: dict) -> None:
        self.write_json(
            "qa/batch-approval.json",
            {
                "schema_version": "1.0",
                "version": 1,
                "status": "approved",
                "production_plan_fingerprint": production_plan_fingerprint(data),
                "dependencies": {
                    key: self.gate_artifact_identity(data, key)
                    for key in ("storyboard", "capability", "pilot")
                },
                "approved_by": "test-user",
                "approved_at": "2026-07-25T00:00:00Z",
            },
        )

    def prepare_batch(self, *, real_media: bool = True, real_audio: bool = False) -> dict:
        data = self.prepare_storyboard(real_audio=real_audio)
        report_shots = []
        video_requests = []
        image_requests = []
        reference_items = {
            item["id"]: item
            for item in self.read_json("reference-pack/manifest.json")["items"]
        }
        for index, shot in enumerate(data["shots"]):
            shot_id = shot["id"]
            clip_relative = f"clips/{shot_id}.mp4"
            clip = self.make_real_clip(clip_relative, index) if real_media else self.write_bytes(
                clip_relative, f"real-clip-{index + 1}".encode()
            )
            tail = self.root / shot["artifacts"]["tail_frame"]
            if real_media:
                timestamp = round(
                    (float(shot["edit"]["source_out_seconds"]) - 1 / 24) * 24
                ) / 24
                extract_frame(clip, timestamp, tail)
            else:
                tail = self.write_bytes(
                    shot["artifacts"]["tail_frame"], f"tail-{index + 1}".encode()
                )
            shot["artifacts"].update(
                {
                    "real_clip": clip_relative,
                    "real_clip_sha256": sha256_file(clip),
                    "tail_frame_sha256": sha256_file(tail),
                }
            )
            request_fingerprint = video_request_fingerprint(
                data["video_api"]["workflow_command"],
                shot["artifacts"]["first_frame_sha256"],
                shot["generation"]["motion_prompt"],
                shot["generation"]["duration_seconds"],
                shot["generation"]["resolution_name"],
            )
            output_clip = {
                "path": clip_relative,
                "sha256": shot["artifacts"]["real_clip_sha256"],
            }
            receipt_relative = f"qa/generation/{shot_id}.json"
            receipt_path = self.write_json(
                receipt_relative,
                {
                    "schema_version": "1.0",
                    "version": 1,
                    "artifact_kind": "generated_real_video",
                    "status": "succeeded",
                    "shot_id": shot_id,
                    "production_plan_fingerprint": production_plan_fingerprint(data),
                    "workflow_command": data["video_api"]["workflow_command"],
                    "request": {
                        "request_fingerprint": request_fingerprint,
                        "input_frame": {
                            "path": shot["artifacts"]["first_frame"],
                            "sha256": shot["artifacts"]["first_frame_sha256"],
                        },
                        "prompt": shot["generation"]["motion_prompt"],
                        "duration": shot["generation"]["duration_seconds"],
                        "resolution_name": shot["generation"]["resolution_name"],
                    },
                    "tool_result": {
                        "provider_job_id": None,
                        "provider_receipt_available": False,
                        "output_clip": output_clip,
                    },
                    "created_at": "2026-07-25T00:00:00Z",
                },
            )
            shot["artifacts"]["generation_receipt"] = receipt_relative
            shot["artifacts"]["generation_receipt_sha256"] = sha256_file(receipt_path)
            video_requests.append(
                {
                    "request_fingerprint": request_fingerprint,
                    "shot_id": shot_id,
                    "status": "succeeded",
                    "resolution": "found_artifact",
                    "sequence_number": index + 1,
                    "started_at": f"2026-07-25T00:00:{index * 7:02d}Z",
                    "completed_at": f"2026-07-25T00:00:{index * 7 + 6:02d}Z",
                    "output_clip": output_clip,
                }
            )
            if real_media:
                pixel_sha, tail_width, tail_height = frame_pixels(tail)
                tail_manifest_relative = (
                    f"chains/{shot['chain']['chain_id']}/tail-{shot_id}.manifest.json"
                )
                tail_manifest = self.write_json(
                    tail_manifest_relative,
                    {
                        "schema_version": "1.0",
                        "version": 1,
                        "extractor": "extract_tail.py",
                        "shot_id": shot_id,
                        "source_clip": output_clip,
                        "timestamp_seconds": timestamp,
                        "tail_frame": {
                            "path": shot["artifacts"]["tail_frame"],
                            "sha256": shot["artifacts"]["tail_frame_sha256"],
                            "pixel_sha256": pixel_sha,
                            "width": tail_width,
                            "height": tail_height,
                        },
                        "created_at": "2026-07-25T00:00:00Z",
                    },
                )
                shot["artifacts"]["tail_extraction_manifest"] = tail_manifest_relative
                shot["artifacts"]["tail_extraction_manifest_sha256"] = sha256_file(
                    tail_manifest
                )
            if index > 0:
                predecessor = data["shots"][index - 1]
                reference_inputs = [
                    {
                        "reference_id": consume["reference_id"],
                        "version": consume["version"],
                        "path": reference_items[consume["reference_id"]]["path"],
                        "sha256": consume["sha256"],
                    }
                    for consume in shot["consumes"]
                ]
                image_fingerprint = continuation_request_fingerprint(
                    data["continuation_workflow"]["workflow_command"],
                    predecessor["artifacts"]["tail_frame_sha256"],
                    reference_inputs,
                    shot["generation"]["first_frame_prompt"],
                    data["project"]["aspect_ratio"],
                )
                first_frame_output = {
                    "path": shot["artifacts"]["first_frame"],
                    "sha256": shot["artifacts"]["first_frame_sha256"],
                }
                first_receipt_relative = f"qa/image-edit/{shot_id}.json"
                first_receipt_path = self.write_json(
                    first_receipt_relative,
                    {
                        "schema_version": "1.0",
                        "version": 1,
                        "artifact_kind": "tail_conditioned_imagine_video_source",
                        "status": "succeeded",
                        "shot_id": shot_id,
                        "production_plan_fingerprint": production_plan_fingerprint(data),
                        "workflow_command": data["continuation_workflow"]["workflow_command"],
                        "request": {
                            "request_fingerprint": image_fingerprint,
                            "input_tail_frame": {
                                "path": predecessor["artifacts"]["tail_frame"],
                                "sha256": predecessor["artifacts"]["tail_frame_sha256"],
                            },
                            "reference_inputs": reference_inputs,
                            "prompt": shot["generation"]["first_frame_prompt"],
                            "aspect_ratio": data["project"]["aspect_ratio"],
                        },
                        "tool_result": {
                            "provider_job_id": None,
                            "provider_receipt_available": False,
                            "output_first_frame": first_frame_output,
                        },
                        "created_at": "2026-07-25T00:00:00Z",
                    },
                )
                shot["artifacts"]["first_frame_receipt"] = first_receipt_relative
                shot["artifacts"]["first_frame_receipt_sha256"] = sha256_file(
                    first_receipt_path
                )
                image_requests.append(
                    {
                        "request_fingerprint": image_fingerprint,
                        "shot_id": shot_id,
                        "status": "succeeded",
                        "resolution": "found_artifact",
                        "output_first_frame": first_frame_output,
                    }
                )
            shot["status"]["real_clip"] = "qa_passed"
            shot["status"]["tail_frame"] = "qa_passed"
            shot["qa"]["mechanical"]["status"] = "pass"
            shot["qa"]["human_visual"]["status"] = "approved"
            if index > 0:
                predecessor = data["shots"][index - 1]
                shot["lineage"]["parent_artifacts"] = [
                    {
                        "path": predecessor["artifacts"]["real_clip"],
                        "sha256": predecessor["artifacts"]["real_clip_sha256"],
                    },
                    {
                        "path": predecessor["artifacts"]["tail_frame"],
                        "sha256": predecessor["artifacts"]["tail_frame_sha256"],
                    },
                ]
            report_shots.append(
                {
                    "shot_id": shot_id,
                    "generation_receipt": {
                        "path": shot["artifacts"]["generation_receipt"],
                        "sha256": shot["artifacts"]["generation_receipt_sha256"],
                    },
                    "first_frame_receipt": (
                        {
                            "path": shot["artifacts"]["first_frame_receipt"],
                            "sha256": shot["artifacts"]["first_frame_receipt_sha256"],
                        }
                        if index > 0
                        else None
                    ),
                    "real_clip": {
                        "path": clip_relative,
                        "sha256": sha256_file(clip),
                    },
                    "first_frame": {
                        "path": shot["artifacts"]["first_frame"],
                        "sha256": shot["artifacts"]["first_frame_sha256"],
                    },
                    "tail_frame": {
                        "path": shot["artifacts"]["tail_frame"],
                        "sha256": shot["artifacts"]["tail_frame_sha256"],
                    },
                    "tail_extraction_manifest": {
                        "path": shot["artifacts"]["tail_extraction_manifest"],
                        "sha256": shot["artifacts"]["tail_extraction_manifest_sha256"],
                    },
                    "mechanical_qa_status": "pass",
                    "human_visual_qa_status": "approved",
                }
            )

        transitions = []
        for index in (0, 1):
            current = data["shots"][index]
            following = data["shots"][index + 1]
            transitions.append(
                {
                    "from_shot_id": current["id"],
                    "to_shot_id": following["id"],
                    "source_tail_frame": {
                        "path": current["artifacts"]["tail_frame"],
                        "sha256": current["artifacts"]["tail_frame_sha256"],
                    },
                    "next_first_frame": {
                        "path": following["artifacts"]["first_frame"],
                        "sha256": following["artifacts"]["first_frame_sha256"],
                    },
                    "continuation_receipt": {
                        "path": following["artifacts"]["first_frame_receipt"],
                        "sha256": following["artifacts"]["first_frame_receipt_sha256"],
                    },
                    "identity_continuity": "approved",
                    "style_continuity": "approved",
                    "scene_geometry_continuity": "approved",
                    "screen_direction_continuity": "approved",
                    "prop_ownership_continuity": "approved",
                    "action_continuity": "approved",
                    "audio_rhythm": "approved",
                    "status": "approved",
                }
            )
        self.write_json(
            "qa/pilot-report.json",
            {
                "schema_version": "1.0",
                "version": 1,
                "status": "approved",
                "pilot_shot_ids": [shot["id"] for shot in data["shots"]],
                "shots": report_shots,
                "transitions": transitions,
                "approved_by": "test-user",
                "approved_at": "2026-07-25T00:00:00Z",
            },
        )

        data["video_api"]["preflight_status"] = "passed"
        data["video_api"]["queue_state"] = "idle"
        data["video_api"]["zdr_requires_upload_url"] = False
        data["video_api"]["upload_url_available"] = False
        data["video_api"]["requests"] = video_requests
        data["continuation_workflow"]["requests"] = image_requests
        self.write_storyboard_report(data)
        self.approve_gate(data, "storyboard")
        self.write_capability_report(data)
        self.approve_gate(data, "capability")
        self.approve_gate(data, "pilot")
        self.write_batch_report(data)
        self.approve_gate(data, "batch")
        self.write_shotlist(data)
        return data

    def make_audio_mix(self) -> Path:
        subprocess.run(
            [sys.executable, str(SCRIPTS / "mix_audio.py"), str(self.root)],
            check=True,
            text=True,
            capture_output=True,
        )
        return self.root / "audio/mix/final.wav"

    def write_human_report(self, data: dict) -> None:
        final = data["final"]
        audio = self.read_json("audio/audio-brief.json")
        sample_approval = audio["voice"]["sample_approval"]
        report_path = self.write_json(
            final["human_qa_report_path"],
            {
                "schema_version": "1.0",
                "version": 1,
                "status": "approved",
                "approval_kind": "user_attestation",
                "trust_model": "local_unsigned",
                "final_video": {
                    "path": final["real_video_path"],
                    "sha256": sha256_file(self.root / final["real_video_path"]),
                },
                "audio_mix": {
                    "path": final["audio_mix_path"],
                    "sha256": final["audio_mix_sha256"],
                },
                "style_profile": copy.deepcopy(data["gates"]["style"]["artifact"]),
                "reference_pack": copy.deepcopy(
                    data["gates"]["reference_pack"]["artifact"]
                ),
                "approved_voice": {
                    "provider": sample_approval["approved_provider"],
                    "voice": sample_approval["approved_voice"],
                    "sample": copy.deepcopy(sample_approval["approved_sample"]),
                },
                "shots": [
                    {
                        "shot_id": shot["id"],
                        "real_clip": {
                            "path": shot["artifacts"]["real_clip"],
                            "sha256": shot["artifacts"]["real_clip_sha256"],
                        },
                        "consumed_references": [
                            {
                                "reference_id": consume["reference_id"],
                                "version": consume["version"],
                                "sha256": consume["sha256"],
                            }
                            for consume in shot["consumes"]
                        ],
                    }
                    for shot in data["shots"]
                ],
                "checks": {
                    "visual_medium_consistency": "approved",
                    "character_identity_consistency": "approved",
                    "scene_geometry_consistency": "approved",
                    "prop_ownership_continuity": "approved",
                    "action_and_screen_direction": "approved",
                    "voice_timbre_matches_sample": "approved",
                    "speech_intelligibility_and_pronunciation": "approved",
                    "music_sfx_balance": "approved",
                    "subtitle_sync": "approved",
                },
                "approved_by": "test-user",
                "approved_at": "2026-07-25T00:00:00Z",
            },
        )
        final["human_qa_report_sha256"] = sha256_file(report_path)

    def render_and_approve_final(self) -> dict:
        self.prepare_batch(real_media=True, real_audio=True)
        self.make_audio_mix()
        subprocess.run(
            [sys.executable, str(SCRIPTS / "render_timeline.py"), str(self.root)],
            check=True,
            text=True,
            capture_output=True,
        )
        subprocess.run(
            [
                sys.executable,
                str(SCRIPTS / "inspect_final.py"),
                str(self.root),
                "--checked-by",
                "test-inspector",
            ],
            check=True,
            text=True,
            capture_output=True,
        )
        data = self.read_shotlist()
        for shot in data["shots"]:
            shot["qa"]["mechanical"]["status"] = "pass"
            shot["qa"]["human_visual"]["status"] = "approved"
            shot["qa"]["human_audio"]["status"] = "approved"
            shot["status"]["final_real"] = "approved"
        data["final"]["human_visual_qa_status"] = "approved"
        data["final"]["human_audio_qa_status"] = "approved"
        self.write_human_report(data)
        self.approve_gate(data, "final")
        self.write_shotlist(data)
        return data


class ValidateProjectTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.temp_root = SKILL_ROOT / "tests/.tmp"
        cls.temp_root.mkdir(parents=True, exist_ok=True)

    @classmethod
    def tearDownClass(cls) -> None:
        shutil.rmtree(MEDIA_CACHE, ignore_errors=True)
        if cls.temp_root.is_dir() and not any(cls.temp_root.iterdir()):
            cls.temp_root.rmdir()

    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(prefix="project-", dir=self.temp_root)
        self.fixture = ProjectFixture(Path(self.temp.name))

    def tearDown(self) -> None:
        self.temp.cleanup()

    def assertErrorContains(self, errors: list[str], text: str) -> None:
        self.assertTrue(any(text in error for error in errors), "\n".join(errors))

    def test_template_passes_structure_mode(self) -> None:
        self.fixture.copy_template()
        errors, _ = validate(self.fixture.root, "structure")
        self.assertEqual([], errors)

    def test_audio_first_storyboard_fixture_passes(self) -> None:
        self.fixture.prepare_storyboard()
        errors, _ = validate(self.fixture.root, "storyboard")
        self.assertEqual([], errors)

    def test_video_workflow_must_use_imagine_video(self) -> None:
        data = self.fixture.copy_template()
        data["video_api"]["workflow_command"] = "direct-only"
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "structure")
        self.assertErrorContains(errors, "视频工作流必须为 /imagine-video")

    def test_production_final_cannot_disable_audio(self) -> None:
        data = self.fixture.copy_template()
        data["project"]["final_requires_audio"] = False
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "structure")
        self.assertErrorContains(errors, "production final 必须为 true")

    def test_generation_duration_must_be_six_or_ten(self) -> None:
        data = self.fixture.copy_template()
        data["shots"][0]["generation"]["duration_seconds"] = 8
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "structure")
        self.assertErrorContains(errors, "只能为 6 或 10")

    def test_edit_window_must_fit_generated_clip(self) -> None:
        data = self.fixture.copy_template()
        data["shots"][0]["edit"]["source_out_seconds"] = 7.0
        data["shots"][0]["edit"]["timeline_end_seconds"] = 7.0
        data["shots"][0]["edit"]["timeline_duration_seconds"] = 7.0
        data["timeline"]["planned_duration_seconds"] = 7.0
        data["project"]["target_timeline_duration_seconds"] = 7.0
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "structure")
        self.assertErrorContains(errors, "source_in < source_out <= generation duration")

    def test_continue_requires_predecessor_and_tail_frame(self) -> None:
        data = self.fixture.copy_template()
        data["shots"][0]["chain"]["mode"] = "continue"
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "structure")
        self.assertErrorContains(errors, "continue 必须有 predecessor")
        self.assertErrorContains(errors, "continue 必须规划上一镜尾帧路径")

    def test_animatic_cannot_masquerade_as_real_clip(self) -> None:
        data = self.fixture.copy_template()
        data["shots"][0]["artifacts"]["real_clip"] = "animatic/clips/shot-001.mp4"
        data["shots"][0]["status"]["final_real"] = "ready"
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "structure")
        self.assertErrorContains(errors, "animatic 不得冒充真实 clip")

    def test_gate_hash_drift_revokes_storyboard_readiness(self) -> None:
        self.fixture.prepare_storyboard()
        (self.fixture.root / "style-profile.json").write_text("{}\n", encoding="utf-8")
        errors, _ = validate(self.fixture.root, "storyboard")
        self.assertErrorContains(errors, "文件 hash 已变化，审批失效")

    def test_replacing_master_style_asset_fails(self) -> None:
        self.fixture.prepare_storyboard()
        self.fixture.write_bytes("reference-pack/style/master-style-frame.jpg", b"drifted-style")
        errors, _ = validate(self.fixture.root, "storyboard")
        self.assertErrorContains(errors, "实际 Style Frame hash 不匹配")

    def test_style_profile_cannot_keep_placeholder_medium(self) -> None:
        data = self.fixture.prepare_storyboard()
        style = self.fixture.read_json("style-profile.json")
        style["render_medium"] = "to_be_selected"
        self.fixture.write_json("style-profile.json", style)
        self.fixture.refresh_gate_binding(data, "style")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "storyboard")
        self.assertErrorContains(errors, "不能保留模板占位值")

    def test_each_shot_requires_style_scene_and_character_identity(self) -> None:
        cases = (
            ("style", "Master Style reference"),
            ("scene_root", "Scene Root reference"),
            ("identity", "角色 character-01"),
        )
        for role, expected in cases:
            with self.subTest(role=role):
                data = self.fixture.prepare_storyboard()
                data["shots"][0]["consumes"] = [
                    consume for consume in data["shots"][0]["consumes"] if consume["role"] != role
                ]
                self.fixture.write_shotlist(data)
                errors, _ = validate(self.fixture.root, "storyboard")
                self.assertErrorContains(errors, expected)

    def test_replacing_identity_or_scene_root_asset_fails(self) -> None:
        for relative in (
            "reference-pack/characters/character-01/identity.jpg",
            "reference-pack/locations/location-01/scene-root.jpg",
        ):
            with self.subTest(relative=relative):
                self.fixture.prepare_storyboard()
                self.fixture.write_bytes(relative, b"drifted-reference")
                errors, _ = validate(self.fixture.root, "storyboard")
                self.assertErrorContains(errors, "实际 reference 文件 hash 不匹配")

    def test_reference_path_cannot_escape_project(self) -> None:
        data = self.fixture.prepare_storyboard()
        references = self.fixture.read_json("reference-pack/manifest.json")
        references["items"][1]["path"] = "../escaped-identity.jpg"
        self.fixture.write_json("reference-pack/manifest.json", references)
        self.fixture.refresh_gate_binding(data, "reference_pack")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "storyboard")
        self.assertErrorContains(errors, "路径逃出项目目录")

    def test_batch_fixture_passes_real_three_shot_pilot(self) -> None:
        self.fixture.prepare_batch()
        errors, _ = validate(self.fixture.root, "batch")
        self.assertEqual([], errors)

    def test_continue_must_use_immediate_predecessor_tail(self) -> None:
        data = self.fixture.prepare_batch()
        data["shots"][1]["chain"]["source_end_frame"] = data["shots"][2]["artifacts"]["tail_frame"]
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "必须等于 predecessor 的 artifacts.tail_frame")

    def test_pilot_asset_hash_must_match_shotlist(self) -> None:
        data = self.fixture.prepare_batch()
        data["shots"][1]["artifacts"]["tail_frame_sha256"] = "0" * 64
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "必须与 shotlist artifact SHA-256 一致")

    def test_pilot_real_clip_requires_generation_receipt(self) -> None:
        data = self.fixture.prepare_batch()
        data["shots"][1]["artifacts"]["generation_receipt"] = None
        data["shots"][1]["artifacts"]["generation_receipt_sha256"] = None
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "generation_receipt.path")

    def test_continue_first_frame_requires_continuation_receipt(self) -> None:
        data = self.fixture.prepare_batch()
        data["shots"][1]["artifacts"]["first_frame_receipt"] = None
        data["shots"][1]["artifacts"]["first_frame_receipt_sha256"] = None
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "first_frame_receipt.path")

    def test_pilot_requires_prop_action_and_audio_rhythm_checks(self) -> None:
        data = self.fixture.prepare_batch()
        pilot = self.fixture.read_json("qa/pilot-report.json")
        pilot["transitions"][0]["action_continuity"] = "pending"
        self.fixture.write_json("qa/pilot-report.json", pilot)
        self.fixture.refresh_gate_binding(data, "pilot")
        self.fixture.write_batch_report(data)
        self.fixture.refresh_gate_binding(data, "batch")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "action_continuity")

    def test_two_shots_cannot_share_generation_receipt(self) -> None:
        data = self.fixture.prepare_batch()
        first = data["shots"][0]["artifacts"]
        second = data["shots"][1]["artifacts"]
        second["generation_receipt"] = first["generation_receipt"]
        second["generation_receipt_sha256"] = first["generation_receipt_sha256"]
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "必须匹配当前镜头")

    def test_random_tail_fails_even_if_json_hashes_are_refreshed(self) -> None:
        data = self.fixture.prepare_batch()
        first = data["shots"][0]["artifacts"]
        second = data["shots"][1]["artifacts"]
        first_tail = self.fixture.root / first["tail_frame"]
        shutil.copy2(self.fixture.root / second["tail_frame"], first_tail)
        first["tail_frame_sha256"] = sha256_file(first_tail)
        pixel_sha, width, height = frame_pixels(first_tail)
        manifest = self.fixture.read_json(first["tail_extraction_manifest"])
        manifest["tail_frame"].update(
            {
                "sha256": first["tail_frame_sha256"],
                "pixel_sha256": pixel_sha,
                "width": width,
                "height": height,
            }
        )
        manifest_path = self.fixture.write_json(first["tail_extraction_manifest"], manifest)
        first["tail_extraction_manifest_sha256"] = sha256_file(manifest_path)
        pilot = self.fixture.read_json("qa/pilot-report.json")
        pilot["shots"][0]["tail_frame"]["sha256"] = first["tail_frame_sha256"]
        pilot["shots"][0]["tail_extraction_manifest"]["sha256"] = first[
            "tail_extraction_manifest_sha256"
        ]
        pilot["transitions"][0]["source_tail_frame"]["sha256"] = first[
            "tail_frame_sha256"
        ]
        self.fixture.write_json("qa/pilot-report.json", pilot)
        self.fixture.refresh_gate_binding(data, "pilot")
        self.fixture.write_batch_report(data)
        self.fixture.refresh_gate_binding(data, "batch")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "从 predecessor real clip 重提取的像素不匹配")

    def test_unsupported_playback_rate_blocks_batch(self) -> None:
        data = self.fixture.prepare_batch()
        shot = data["shots"][0]
        shot["edit"]["source_out_seconds"] = 3.0
        shot["edit"]["playback_rate"] = 2.0
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "只支持 1.0 倍速")

    def test_single_shot_pilot_is_rejected(self) -> None:
        data = self.fixture.prepare_batch()
        report = self.fixture.read_json("qa/pilot-report.json")
        report["pilot_shot_ids"] = report["pilot_shot_ids"][:1]
        report["shots"] = report["shots"][:1]
        report["transitions"] = []
        self.fixture.write_json("qa/pilot-report.json", report)
        self.fixture.refresh_gate_binding(data, "pilot")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "必须恰好包含 3 个不同镜头")

    def test_two_shot_pilot_is_rejected(self) -> None:
        data = self.fixture.prepare_batch()
        report = self.fixture.read_json("qa/pilot-report.json")
        report["pilot_shot_ids"] = report["pilot_shot_ids"][:2]
        report["shots"] = report["shots"][:2]
        report["transitions"] = report["transitions"][:1]
        self.fixture.write_json("qa/pilot-report.json", report)
        self.fixture.refresh_gate_binding(data, "pilot")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "必须恰好包含 3 个不同镜头")

    def test_missing_production_voice_provider_blocks_batch(self) -> None:
        data = self.fixture.prepare_batch()
        audio = self.fixture.read_json("audio/audio-brief.json")
        audio["voice"]["production_provider"] = {
            "provider": None,
            "voice": None,
            "status": "not_configured",
        }
        self.fixture.write_json("audio/audio-brief.json", audio)
        self.fixture.refresh_gate_binding(data, "audio")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "必须批准 production voice provider 与 voice")

    def test_missing_approved_cue_asset_blocks_storyboard(self) -> None:
        self.fixture.prepare_storyboard()
        (self.fixture.root / "audio/voice/voice-001.wav").unlink()
        errors, _ = validate(self.fixture.root, "storyboard")
        self.assertErrorContains(errors, "文件不存在")

    def test_replacing_approved_voice_sample_blocks_storyboard(self) -> None:
        self.fixture.prepare_storyboard()
        self.fixture.write_bytes("audio/voice-samples/narrator-v1.wav", b"different-timbre")
        errors, _ = validate(self.fixture.root, "storyboard")
        self.assertErrorContains(errors, "实际文件 hash 不匹配")

    def test_production_voice_must_match_approved_sample(self) -> None:
        data = self.fixture.prepare_batch()
        audio = self.fixture.read_json("audio/audio-brief.json")
        audio["voice"]["production_provider"]["voice"] = "unapproved-voice"
        self.fixture.write_json("audio/audio-brief.json", audio)
        self.fixture.refresh_gate_binding(data, "audio")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "必须与已批准的 production 音色样本")

    def test_storyboard_change_after_approval_blocks_batch(self) -> None:
        data = self.fixture.prepare_batch()
        data["shots"][1]["generation"]["motion_prompt"] = "审批后偷偷改过的动作"
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "分镜或编辑计划已变化，必须重新审批")
        self.assertErrorContains(errors, "生产计划已变化，必须重新审批 Batch")

    def test_batch_gate_requires_artifact(self) -> None:
        data = self.fixture.prepare_batch()
        data["gates"]["batch"]["artifact"] = None
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "通过的 gate 必须绑定 artifact")

    def test_approval_requires_reviewer_and_timestamp(self) -> None:
        data = self.fixture.prepare_batch()
        record = next(
            item for item in data["approval_history"] if item["approval_id"] == "approval-batch"
        )
        record["approved_by"] = ""
        record["approved_at"] = None
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "必须记录审批者")
        self.assertErrorContains(errors, "必须记录审批时间")

    def test_duplicate_request_fingerprint_is_blocked(self) -> None:
        data = self.fixture.prepare_batch()
        request = {
            "request_fingerprint": "same-fingerprint",
            "status": "succeeded",
            "resolution": "found_artifact",
        }
        data["video_api"]["requests"] = [request, copy.deepcopy(request)]
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "request_fingerprint")

    def test_capability_fingerprint_must_be_deterministic(self) -> None:
        data = self.fixture.prepare_batch()
        report = self.fixture.read_json("qa/video-api-preflight.json")
        report["test_request"]["request_fingerprint"] = "invented-fingerprint"
        self.fixture.write_json("qa/video-api-preflight.json", report)
        self.fixture.refresh_gate_binding(data, "capability")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "必须由 tool + image SHA")

    def test_video_requests_must_not_overlap(self) -> None:
        data = self.fixture.prepare_batch()
        data["video_api"]["requests"][1]["started_at"] = "2026-07-25T00:00:05Z"
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "违反 max_concurrency=1")

    def test_zdr_blocker_prevents_batch(self) -> None:
        data = self.fixture.prepare_batch()
        data["video_api"]["preflight_status"] = "blocked"
        data["video_api"]["last_blocker"] = {
            "kind": "zdr_upload_url_required",
            "retryable": False,
        }
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "非重试 blocker")

    def test_unknown_outcome_requires_manual_reconciliation(self) -> None:
        data = self.fixture.prepare_batch()
        data["video_api"]["requests"] = [
            {
                "request_fingerprint": "unknown-request",
                "status": "unknown_outcome",
                "resolution": None,
            }
        ]
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "batch")
        self.assertErrorContains(errors, "unknown outcome 必须人工 reconcile")

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires ffmpeg")
    def test_real_three_shot_audio_pipeline_passes_final(self) -> None:
        self.fixture.render_and_approve_final()
        errors, _ = validate(self.fixture.root, "final")
        self.assertEqual([], errors)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires ffmpeg")
    def test_human_report_requires_complete_av_checks(self) -> None:
        data = self.fixture.render_and_approve_final()
        report = self.fixture.read_json("qa/final-human.json")
        del report["checks"]["voice_timbre_matches_sample"]
        report_path = self.fixture.write_json("qa/final-human.json", report)
        data["final"]["human_qa_report_sha256"] = sha256_file(report_path)
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "final")
        self.assertErrorContains(errors, "固定且完整的 Human AV checklist")

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires ffmpeg")
    def test_mechanical_report_cannot_omit_visual_scan(self) -> None:
        data = self.fixture.render_and_approve_final()
        report = self.fixture.read_json("qa/final-mechanical.json")
        del report["checks"]["black_and_freeze_scan"]
        report_path = self.fixture.write_json("qa/final-mechanical.json", report)
        data["final"]["mechanical_qa_report_sha256"] = sha256_file(report_path)
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "final")
        self.assertErrorContains(errors, "固定且完整的机械检查集合")

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires ffmpeg")
    def test_rogue_audio_mix_fails_even_if_manifests_are_refreshed(self) -> None:
        data = self.fixture.render_and_approve_final()
        mix_path = self.fixture.root / data["final"]["audio_mix_path"]
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=880:sample_rate=48000:duration=4.5",
                "-af",
                "loudnorm=I=-16:TP=-1.5:LRA=11",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-c:a",
                "pcm_s16le",
                str(mix_path),
            ],
            check=True,
        )
        final_video = self.fixture.root / data["final"]["real_video_path"]
        remuxed = final_video.with_name("rogue-audio.mp4")
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-i",
                str(final_video),
                "-i",
                str(mix_path),
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-t",
                "4.5",
                str(remuxed),
            ],
            check=True,
        )
        remuxed.replace(final_video)

        audio_manifest = self.fixture.read_json("audio/mix/render-manifest.json")
        audio_manifest["output"]["sha256"] = sha256_file(mix_path)
        audio_manifest["output"]["pcm_sha256"] = audio_pcm_sha256(mix_path)
        audio_manifest_path = self.fixture.write_json(
            "audio/mix/render-manifest.json", audio_manifest
        )
        data["final"]["audio_mix_sha256"] = sha256_file(mix_path)
        data["final"]["audio_render_manifest_sha256"] = sha256_file(audio_manifest_path)

        render_manifest = self.fixture.read_json("final/render-manifest.json")
        render_manifest["audio_mix"]["sha256"] = data["final"]["audio_mix_sha256"]
        render_manifest["audio_mix"]["audio_render_manifest"]["sha256"] = data["final"][
            "audio_render_manifest_sha256"
        ]
        render_manifest["output"]["sha256"] = sha256_file(final_video)
        render_manifest_path = self.fixture.write_json(
            "final/render-manifest.json", render_manifest
        )
        data["final"]["render_manifest_sha256"] = sha256_file(render_manifest_path)

        human = self.fixture.read_json("qa/final-human.json")
        human["final_video"]["sha256"] = sha256_file(final_video)
        human["audio_mix"]["sha256"] = data["final"]["audio_mix_sha256"]
        human_path = self.fixture.write_json("qa/final-human.json", human)
        data["final"]["human_qa_report_sha256"] = sha256_file(human_path)
        self.fixture.refresh_gate_binding(data, "final")
        self.fixture.write_shotlist(data)
        subprocess.run(
            [
                sys.executable,
                str(SCRIPTS / "inspect_final.py"),
                str(self.fixture.root),
                "--checked-by",
                "test-inspector",
            ],
            check=True,
            text=True,
            capture_output=True,
        )
        data = self.fixture.read_shotlist()
        self.fixture.refresh_gate_binding(data, "final")
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "final")
        self.assertErrorContains(errors, "从 approved cues 重放得到的 PCM 不匹配")

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires ffmpeg")
    def test_render_manifest_must_bind_approved_audio_cues(self) -> None:
        data = self.fixture.render_and_approve_final()
        manifest = self.fixture.read_json("final/render-manifest.json")
        manifest["audio_mix"]["cue_inputs"] = []
        manifest_path = self.fixture.write_json("final/render-manifest.json", manifest)
        data["final"]["render_manifest_sha256"] = sha256_file(manifest_path)
        self.fixture.write_shotlist(data)
        errors, _ = validate(self.fixture.root, "final")
        self.assertErrorContains(errors, "必须完整绑定所有 approved cue")

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires ffmpeg")
    def test_replacing_final_video_breaks_render_lineage(self) -> None:
        self.fixture.render_and_approve_final()
        final_video = self.fixture.root / "final/video.mp4"
        with final_video.open("ab") as handle:
            handle.write(b"unapproved-final-replacement")
        errors, _ = validate(self.fixture.root, "final")
        self.assertErrorContains(errors, "文件 hash 已变化，审批失效")
        self.assertErrorContains(errors, "与 final 实际 hash 不一致")


if __name__ == "__main__":
    unittest.main()
