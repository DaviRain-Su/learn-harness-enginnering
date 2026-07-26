from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

SKILL_ROOT = Path(__file__).resolve().parents[1]
SCRIPT = SKILL_ROOT / "scripts/stitch_clips.py"


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires ffmpeg")
class StitchClipsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.temp_root = SKILL_ROOT / "tests/.tmp"
        cls.temp_root.mkdir(parents=True, exist_ok=True)

    @classmethod
    def tearDownClass(cls) -> None:
        if cls.temp_root.is_dir() and not any(cls.temp_root.iterdir()):
            cls.temp_root.rmdir()

    def test_normalize_requires_explicit_audio_drop(self) -> None:
        with tempfile.TemporaryDirectory(prefix="stitch-", dir=self.temp_root) as temporary:
            root = Path(temporary)
            clips = []
            for index, size in enumerate(("320x180", "640x360"), start=1):
                clip = root / f"shot-{index:03d}.mp4"
                subprocess.run(
                    [
                        "ffmpeg",
                        "-v",
                        "error",
                        "-y",
                        "-f",
                        "lavfi",
                        "-i",
                        f"color=c=blue:s={size}:r=24:d=1",
                        "-f",
                        "lavfi",
                        "-i",
                        "sine=frequency=220:sample_rate=48000:duration=1",
                        "-shortest",
                        "-c:v",
                        "libx264",
                        "-pix_fmt",
                        "yuv420p",
                        "-c:a",
                        "aac",
                        str(clip),
                    ],
                    check=True,
                )
                clips.append(clip)

            output = root / "output.mp4"
            rejected = subprocess.run(
                [
                    "python3",
                    str(SCRIPT),
                    "--normalize",
                    "--output",
                    str(output),
                    *(str(clip) for clip in clips),
                ],
                text=True,
                capture_output=True,
            )
            self.assertEqual(3, rejected.returncode)
            self.assertIn("--drop-audio", rejected.stderr)

            subprocess.run(
                [
                    "python3",
                    str(SCRIPT),
                    "--normalize",
                    "--drop-audio",
                    "--output",
                    str(output),
                    *(str(clip) for clip in clips),
                ],
                check=True,
            )
            probe = subprocess.run(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_streams",
                    "-of",
                    "json",
                    str(output),
                ],
                check=True,
                text=True,
                capture_output=True,
            )
            streams = json.loads(probe.stdout)["streams"]
            self.assertTrue(any(stream["codec_type"] == "video" for stream in streams))
            self.assertFalse(any(stream["codec_type"] == "audio" for stream in streams))


if __name__ == "__main__":
    unittest.main()
