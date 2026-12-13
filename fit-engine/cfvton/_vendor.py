"""
The parts of FASHN VTON v1.5 (Apache-2.0, github.com/fashn-AI/fashn-vton-1.5) this
engine builds on: the try-on transformer, the DWPose detector and small helpers.

The fashn_vton package's own __init__ (and its preprocessing package) import
FASHN's human parser, whose weights carry NVIDIA's SegFormer licence
(non-commercial). This engine never uses that parser, so the package is
registered here without running those __init__ files, and only the
Apache-2.0 modules below are imported.
"""
import importlib.util
import sys
import types


def _register(name: str) -> None:
    if name in sys.modules:
        return
    spec = importlib.util.find_spec(name)
    if spec is None or not spec.submodule_search_locations:
        raise ImportError(
            f'{name} is not installed. Run fit-engine/setup.ps1, which installs FASHN VTON v1.5 into the engine venv.'
        )
    module = types.ModuleType(name)
    module.__path__ = list(spec.submodule_search_locations)
    module.__package__ = name
    sys.modules[name] = module


_register('fashn_vton')

from fashn_vton.tryon_mmdit import TryOnModel  # noqa: E402
from fashn_vton.utils.checkpoint import load_checkpoint  # noqa: E402
from fashn_vton.utils.keypoints import get_dummy_dw_keypoints  # noqa: E402
from fashn_vton.utils.sampling import get_rf_schedule, time_shift  # noqa: E402
from fashn_vton.dwpose import DWposeDetector, draw_pose  # noqa: E402

__all__ = ['TryOnModel', 'load_checkpoint', 'get_dummy_dw_keypoints', 'get_rf_schedule', 'time_shift',
           'DWposeDetector', 'draw_pose']
