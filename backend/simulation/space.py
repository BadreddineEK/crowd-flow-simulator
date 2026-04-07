import numpy as np
from typing import List, Tuple
from .models import SpaceConfig, Wall, Exit


def build_wall_segments(space: SpaceConfig) -> List[Tuple[np.ndarray, np.ndarray]]:
    """Convert wall definitions to line segment pairs (start, end)."""
    segments = []

    # Boundary walls (always added)
    w, h = space.width, space.height
    boundary = [
        Wall(x1=0, y1=0, x2=w, y2=0),
        Wall(x1=w, y1=0, x2=w, y2=h),
        Wall(x1=w, y1=h, x2=0, y2=h),
        Wall(x1=0, y1=h, x2=0, y2=0),
    ]
    for wall in boundary + space.walls:
        start = np.array([wall.x1, wall.y1])
        end = np.array([wall.x2, wall.y2])
        segments.append((start, end))

    return segments


def nearest_point_on_segment(p: np.ndarray, a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Find the nearest point on segment AB to point P."""
    ab = b - a
    ab_sq = np.dot(ab, ab)
    if ab_sq < 1e-10:
        return a.copy()
    t = np.clip(np.dot(p - a, ab) / ab_sq, 0.0, 1.0)
    return a + t * ab


def exits_to_targets(exits: List[Exit]) -> np.ndarray:
    """Convert exit definitions to target positions (center of each exit)."""
    targets = []
    for exit_ in exits:
        targets.append([exit_.x, exit_.y])
    return np.array(targets) if targets else np.array([[0.0, 0.0]])
