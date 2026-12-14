"""Whole-body pose (DWPose, Apache-2.0): body, hands and the 68 face points."""
from pathlib import Path

import numpy as np

from . import config

# DWPose also "finds" a face on a shirt with no one in it. Measured mean confidence of the
# 68 face points: real faces 0.89-1.0, invented ones on flat-lay shirts 0.09-0.40.
FACE_MIN_SCORE = 0.6
VISIBLE = 0.3  # keypoint score DWPose itself treats as visible


class PoseDetector:
    def __init__(self, dwpose_dir: Path = config.DWPOSE_DIR, device: str = 'cuda'):
        import onnxruntime
        onnxruntime.set_default_logger_severity(3)  # errors only; its CPU-fallback notices are expected
        from ._vendor import DWposeDetector
        missing = [f for f in ('yolox_l.onnx', 'dw-ll_ucoco_384.onnx') if not (Path(dwpose_dir) / f).exists()]
        if missing:
            raise FileNotFoundError(f'Missing DWPose files in {dwpose_dir}: {missing}. Run fit-engine/setup.ps1.')
        self._det = DWposeDetector(checkpoints_dir=str(dwpose_dir), device='cuda:0' if device == 'cuda' else 'cpu')

    def __call__(self, rgb: np.ndarray) -> dict:
        """Pose of the main person in an RGB uint8 image. Coordinates are 0..1, -1 where not visible.
        Adds 'face_score': mean confidence of the face points (see FACE_MIN_SCORE), and 'others':
        the 18 body points of everyone else in the photo (see compose.others_mask)."""
        raw = {}
        estimate = self._det.pose_estimation

        def capture(img):
            cand, sub = estimate(img)
            raw['cand'], raw['sub'] = cand.copy(), sub.copy()
            return cand, sub

        self._det.pose_estimation = capture
        try:
            pose = self._det(np.ascontiguousarray(rgb[..., ::-1]))
        finally:
            self._det.pose_estimation = estimate
        sub, cand = raw.get('sub'), raw.get('cand')
        pose['others'] = []
        if sub is not None and len(sub) > 1:
            best_cand, best_sub = self._det._find_best_candidate(sub, cand)
            best = int(np.argmin(np.abs(cand - best_cand).reshape(len(cand), -1).sum(axis=1)))
            h, w = rgb.shape[:2]
            for i in range(len(cand)):
                if i == best:
                    continue
                pts = cand[i, :18] / np.array([w, h], np.float32)
                pts[sub[i, :18] < VISIBLE] = -1
                if int((sub[i, :18] >= VISIBLE).sum()) >= 4:
                    pose['others'].append(pts)
            sub = best_sub
        pose['face_score'] = float(sub[0][24:92].mean()) if sub is not None and len(sub) else 0.0
        return pose

    @staticmethod
    def flat_lay() -> dict:
        """The 'no person' pose the base model expects for flat-lay garment photos."""
        from ._vendor import get_dummy_dw_keypoints
        return get_dummy_dw_keypoints()

    @staticmethod
    def draw(pose: dict, height: int, width: int) -> np.ndarray:
        from ._vendor import draw_pose
        return draw_pose(pose, height, width, grayscale=True)


def found_person(pose: dict) -> bool:
    """True when enough of a body (shoulders and hips or more) was detected."""
    subset = np.asarray(pose['bodies']['subset'])
    return subset.size > 0 and int((subset[0] >= 0).sum()) >= 6


def is_worn(pose: dict) -> bool:
    """True when a garment photo shows a person wearing it. A ghost-mannequin or flat-lay shirt
    can still look like a torso to the detector, so a visible face is required too."""
    return found_person(pose) and len(face_points(pose)) >= 20


def face_points(pose: dict) -> np.ndarray:
    """Visible face points as an (N, 2) array of 0..1 coordinates; none if the face is not a real one."""
    if pose.get('face_score', 1.0) < FACE_MIN_SCORE:
        return np.zeros((0, 2))
    faces = pose.get('faces')
    if faces is None or len(faces) == 0:
        return np.zeros((0, 2))
    pts = np.asarray(faces[0], dtype=np.float32)
    return pts[(pts[:, 0] >= 0) & (pts[:, 1] >= 0)]
