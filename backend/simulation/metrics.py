import numpy as np
from typing import List
from .models import Bottleneck, SpaceConfig

GRID_RESOLUTION = 20  # 20x20 grid cells

# Density severity thresholds (persons/m²)
DENSITY_LOW = 1.0
DENSITY_MEDIUM = 2.5
DENSITY_HIGH = 4.0
DENSITY_CRITICAL = 6.0


def compute_density_grid(positions: np.ndarray, width: float, height: float) -> np.ndarray:
    """Compute a 2D density grid (persons per m²) from agent positions."""
    if len(positions) == 0:
        return np.zeros((GRID_RESOLUTION, GRID_RESOLUTION))

    cell_w = width / GRID_RESOLUTION
    cell_h = height / GRID_RESOLUTION
    cell_area = cell_w * cell_h

    grid = np.zeros((GRID_RESOLUTION, GRID_RESOLUTION))
    for pos in positions:
        col = int(np.clip(pos[0] / width * GRID_RESOLUTION, 0, GRID_RESOLUTION - 1))
        row = int(np.clip(pos[1] / height * GRID_RESOLUTION, 0, GRID_RESOLUTION - 1))
        grid[row, col] += 1

    return grid / cell_area


def classify_severity(density: float) -> str:
    if density >= DENSITY_CRITICAL:
        return "critical"
    elif density >= DENSITY_HIGH:
        return "high"
    elif density >= DENSITY_MEDIUM:
        return "medium"
    else:
        return "low"


def detect_bottlenecks(density_grids: List[np.ndarray], space: SpaceConfig) -> List[Bottleneck]:
    """Identify grid cells with peak density across all recorded frames."""
    if not density_grids:
        return []

    peak_grid = np.max(np.stack(density_grids), axis=0)

    cell_w = space.width / GRID_RESOLUTION
    cell_h = space.height / GRID_RESOLUTION

    bottlenecks = []
    threshold = DENSITY_MEDIUM

    for row in range(GRID_RESOLUTION):
        for col in range(GRID_RESOLUTION):
            d = peak_grid[row, col]
            if d >= threshold:
                x = (col + 0.5) * cell_w
                y = (row + 0.5) * cell_h

                # Match to nearest named exit if close
                label = f"Zone ({col},{row})"
                for exit_ in space.exits:
                    if abs(x - exit_.x) < cell_w * 2 and abs(y - exit_.y) < cell_h * 2:
                        label = f"Near '{exit_.label}'"
                        break

                bottlenecks.append(Bottleneck(
                    location=label,
                    severity=classify_severity(d),
                    peak_density=round(float(d), 2),
                    x=round(x, 2),
                    y=round(y, 2),
                ))

    # Sort by severity
    severity_order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    bottlenecks.sort(key=lambda b: severity_order[b.severity])

    return bottlenecks[:10]  # Top 10 worst zones
