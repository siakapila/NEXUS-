import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

_tmp = Path(tempfile.mkdtemp(prefix="nexus-test-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_tmp / 'test.db').as_posix()}"
os.environ["STORAGE_DIR"] = str(_tmp / "uploads")
os.environ.setdefault("MODEL_CACHE_DIR", str(ROOT / ".cache" / "models"))
os.environ["LLM_PROVIDER"] = os.environ.get("TEST_LLM_PROVIDER", "none")

SAMPLES = ROOT.parent / "samples"
