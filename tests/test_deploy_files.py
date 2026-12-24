"""A fresh clone must be able to run the app: the four models it serves have to be committed, and the Docker
image has to take them from the place the code looks."""
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "main" / "scripts"))
from predict_esol_logp import MODEL_PATHS  # noqa: E402


@pytest.mark.skipif(shutil.which("git") is None or not (ROOT / ".git").exists(), reason="needs a git checkout")
def test_the_four_served_models_are_committed_so_a_clone_can_run():
    tracked = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
    missing = [path for path in MODEL_PATHS.values() if path not in tracked]
    assert not missing, f"not in git (check .gitignore and `git add`): {missing}"


def test_the_docker_image_copies_the_models_from_where_the_code_looks():
    dockerfile = (ROOT / "Dockerfile").read_text()
    assert "COPY --chown=app:app main/models/ main/models/" in dockerfile
    assert all(path.startswith("main/models/") for path in MODEL_PATHS.values())
