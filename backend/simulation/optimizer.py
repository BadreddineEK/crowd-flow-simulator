"""
Phase 6 – Optimisation automatique des sorties
Hill-climbing stochastic optimizer:
  - Perturbs exit positions and widths
  - Runs a fast mini-simulation for each candidate
  - Returns the best SpaceConfig found + diagnostics
"""
import copy
import numpy as np
from typing import Optional, List

from pydantic import BaseModel, Field
from .models import SpaceConfig, Exit, CrowdConfig, SimConfig, SimulationRequest
from .engine import run_simulation


# ─────────────────────────────────────────────────────────────────────────────
# Request / Response models
# ─────────────────────────────────────────────────────────────────────────────

class OptimizeRequest(BaseModel):
    space:      SpaceConfig
    crowd:      CrowdConfig
    simulation: SimConfig    = Field(default_factory=SimConfig)
    iterations: int          = Field(20, ge=5, le=100)


class OptimizeResult(BaseModel):
    best_space:              SpaceConfig
    original_evac_time:      Optional[float] = None
    best_evac_time:          Optional[float] = None
    improvement_seconds:     Optional[float] = None
    improvement_pct:         Optional[float] = None
    iterations_run:          int
    suggestion:              str
    history:                 List[float]     = Field(default_factory=list)


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

# Fast simulation: fewer steps, skip dense animation
_FAST_STEPS = 300

def _fast_sim(space: SpaceConfig, crowd: CrowdConfig, sim: SimConfig) -> Optional[float]:
    """Run a quick simulation and return evac_time (None if no one evacuated)."""
    fast_sim = SimConfig(
        dt=sim.dt,
        max_steps=_FAST_STEPS,
    )
    req = SimulationRequest(space=space, crowd=crowd, simulation=fast_sim)
    try:
        result = run_simulation(req)
        return result.evacuation_time_seconds
    except Exception:
        return None


def _is_horizontal(exit_obj: Exit, width: float, height: float) -> bool:
    """
    Returns True if the exit is on the top or bottom wall (horizontal orientation).
    Priority: explicit orientation field, then infer from position.
    """
    if exit_obj.orientation == 'vertical':
        return False
    if exit_obj.orientation == 'horizontal':
        return True
    # Auto-detect: if x is near the border walls (0 or width) → vertical; else horizontal
    near_x_border = (exit_obj.x < width * 0.15) or (exit_obj.x > width * 0.85)
    near_y_border = (exit_obj.y < height * 0.15) or (exit_obj.y > height * 0.85)
    if near_x_border and not near_y_border:
        return False   # left/right wall → vertical
    return True        # top/bottom wall → horizontal (default)


def _snap_to_border(exit_obj: Exit, width: float, height: float) -> Exit:
    """
    Snap an exit back to the nearest wall border after perturbation.
    Determines which border the exit belongs to based on its x/y coords,
    then clamps accordingly.
    """
    ex = copy.deepcopy(exit_obj)
    MARGIN = 0.5
    horiz = _is_horizontal(ex, width, height)

    if horiz:
        # Top or bottom wall: y is near 0 or height
        if ex.y < height / 2:
            ex.y = 0.0
        else:
            ex.y = height
        ex.x     = float(np.clip(ex.x, MARGIN, width - ex.width - MARGIN))
        ex.width  = float(np.clip(ex.width, 0.8, min(6.0, width * 0.4)))
        ex.height = 0.1
        ex.orientation = 'horizontal'
    else:
        # Left or right wall: x is near 0 or width
        if ex.x < width / 2:
            ex.x = 0.0
        else:
            ex.x = width
        ex.y      = float(np.clip(ex.y, MARGIN, height - ex.height - MARGIN))
        ex.height = float(np.clip(ex.height, 0.8, min(6.0, height * 0.4)))
        ex.width  = 0.1
        ex.orientation = 'vertical'
    return ex


def _perturb_space(space: SpaceConfig, rng: np.random.Generator,
                   temperature: float = 1.0) -> SpaceConfig:
    """
    Create a perturbed copy of space: shift exit positions and slightly vary widths.
    temperature in [0, 1] controls perturbation magnitude.
    """
    new_space = copy.deepcopy(space)
    W, H = space.width, space.height

    for ex in new_space.exits:
        horiz = _is_horizontal(ex, W, H)
        # Position shift: ±4m * temperature
        max_shift = 4.0 * temperature
        if horiz:
            ex.x += rng.uniform(-max_shift, max_shift)
        else:
            ex.y += rng.uniform(-max_shift, max_shift)

        # Width perturbation: ±0.6m * temperature
        w_delta = rng.uniform(-0.6 * temperature, 0.6 * temperature)
        if horiz:
            ex.width += w_delta
        else:
            ex.height += w_delta

        # Snap in-place
        snapped = _snap_to_border(ex, W, H)
        ex.x          = snapped.x
        ex.y          = snapped.y
        ex.width      = snapped.width
        ex.height     = snapped.height
        ex.orientation = snapped.orientation

    return new_space


def _generate_suggestion(original: Optional[float], best: Optional[float],
                          best_space: SpaceConfig) -> str:
    if original is None or best is None:
        return "Impossible d'évaluer l'évacuation (aucun agent évacué dans le temps imparti)."

    delta = original - best
    if delta <= 0:
        return (
            "La configuration actuelle est déjà proche de l'optimum pour le nombre "
            "d'itérations testées. Essayez d'augmenter le nombre d'itérations ou "
            "d'ajouter une sortie supplémentaire."
        )

    pct = delta / original * 100
    exit_widths = []
    for ex in best_space.exits:
        w = ex.width if ex.orientation in ("horizontal", None) else ex.height
        exit_widths.append(f"{ex.label or 'Sortie'} → {w:.1f}m")

    exits_desc = ", ".join(exit_widths)
    return (
        f"Configuration optimisée : {pct:.0f}% plus rapide (−{delta:.1f}s). "
        f"Largeurs suggérées : {exits_desc}. "
        "Appliquez la configuration pour visualiser le résultat."
    )


# ─────────────────────────────────────────────────────────────────────────────
# Main optimizer
# ─────────────────────────────────────────────────────────────────────────────

def optimize_exits(request: OptimizeRequest) -> OptimizeResult:
    """
    Hill-climbing optimizer with simulated annealing schedule.
    Tries `request.iterations` random perturbations, keeps the best.
    """
    rng = np.random.default_rng(seed=7)
    iterations = request.iterations

    # Evaluate original config
    original_time = _fast_sim(request.space, request.crowd, request.simulation)

    best_space = copy.deepcopy(request.space)
    best_time  = original_time
    history: List[float] = [original_time if original_time is not None else 9999.0]

    for i in range(iterations):
        # Annealing: temperature decreases from 1.0 to 0.2
        temperature = 1.0 - 0.8 * (i / max(iterations - 1, 1))

        candidate = _perturb_space(best_space, rng, temperature)
        t = _fast_sim(candidate, request.crowd, request.simulation)

        # Accept if better (strict hill-climbing)
        if t is not None and (best_time is None or t < best_time):
            best_space = candidate
            best_time  = t

        history.append(best_time if best_time is not None else 9999.0)

    improvement = None
    improvement_pct = None
    if original_time is not None and best_time is not None:
        improvement     = round(original_time - best_time, 2)
        improvement_pct = round(improvement / original_time * 100, 1) if original_time > 0 else 0.0

    return OptimizeResult(
        best_space          = best_space,
        original_evac_time  = original_time,
        best_evac_time      = best_time,
        improvement_seconds = improvement,
        improvement_pct     = improvement_pct,
        iterations_run      = iterations,
        suggestion          = _generate_suggestion(original_time, best_time, best_space),
        history             = [round(h, 2) for h in history],
    )
