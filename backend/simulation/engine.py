import numpy as np
from typing import List
from .models import SimulationRequest, SimulationResult, Bottleneck
from .space import build_wall_segments, nearest_point_on_segment, exits_to_targets
from .metrics import compute_density_grid, detect_bottlenecks


# --- Social Force Model constants ---
TAU = 0.5          # Relaxation time (seconds)
V0 = 1.3           # Desired walking speed (m/s)
A_PED = 2000.0     # Pedestrian repulsion strength
B_PED = 0.08       # Pedestrian repulsion range
A_WALL = 2000.0    # Wall repulsion strength
B_WALL = 0.08      # Wall repulsion range
RADIUS = 0.25      # Agent radius (meters)


def _driving_force(pos: np.ndarray, vel: np.ndarray, target: np.ndarray) -> np.ndarray:
    """Force driving agent towards its target exit."""
    direction = target - pos
    norm = np.linalg.norm(direction)
    if norm < 1e-6:
        return np.zeros(2)
    desired_vel = V0 * direction / norm
    return (desired_vel - vel) / TAU


def _pedestrian_repulsion(pos_i: np.ndarray, positions: np.ndarray, idx: int) -> np.ndarray:
    """Repulsion force from all other pedestrians."""
    force = np.zeros(2)
    for j, pos_j in enumerate(positions):
        if j == idx:
            continue
        diff = pos_i - pos_j
        dist = np.linalg.norm(diff)
        if dist < 1e-6:
            continue
        overlap = 2 * RADIUS - dist
        magnitude = A_PED * np.exp(-dist / B_PED)
        if overlap > 0:
            magnitude += 1e5 * overlap  # hard-core repulsion on contact
        force += magnitude * (diff / dist)
    return force


def _wall_repulsion(pos: np.ndarray, wall_segments) -> np.ndarray:
    """Repulsion force from all walls."""
    force = np.zeros(2)
    for (a, b) in wall_segments:
        nearest = nearest_point_on_segment(pos, a, b)
        diff = pos - nearest
        dist = np.linalg.norm(diff)
        if dist < 1e-6 or dist > 2.0:
            continue
        magnitude = A_WALL * np.exp(-dist / B_WALL)
        force += magnitude * (diff / dist)
    return force


def _assign_targets(positions: np.ndarray, exits_pos: np.ndarray) -> np.ndarray:
    """Assign each agent to its nearest exit."""
    targets = []
    for pos in positions:
        dists = np.linalg.norm(exits_pos - pos, axis=1)
        targets.append(exits_pos[np.argmin(dists)])
    return np.array(targets)


def run_simulation(request: SimulationRequest) -> SimulationResult:
    space = request.space
    crowd = request.crowd
    sim = request.simulation

    rng = np.random.default_rng(42)
    n = crowd.num_agents
    sa = crowd.spawn_area

    # Initialize agent positions (random in spawn area)
    positions = np.column_stack([
        rng.uniform(sa.x, sa.x + sa.width, n),
        rng.uniform(sa.y, sa.y + sa.height, n)
    ])
    velocities = np.zeros((n, 2))

    wall_segments = build_wall_segments(space)
    exits_pos = exits_to_targets(space.exits)

    active = np.ones(n, dtype=bool)  # agents still in simulation
    evacuation_times = np.full(n, np.nan)

    # Density tracking over time
    all_density_grids = []
    step = 0

    for step in range(sim.max_steps):
        if not active.any():
            break

        active_pos = positions[active]
        active_vel = velocities[active]
        active_idx = np.where(active)[0]

        targets = _assign_targets(active_pos, exits_pos)

        # Compute forces for each active agent
        new_velocities = np.zeros_like(active_vel)
        for k, (i, pos, vel, target) in enumerate(zip(active_idx, active_pos, active_vel, targets)):
            f = np.zeros(2)
            f += _driving_force(pos, vel, target)
            f += _pedestrian_repulsion(pos, active_pos, k)
            f += _wall_repulsion(pos, wall_segments)

            # Clamp to max speed
            new_vel = vel + f * sim.dt
            speed = np.linalg.norm(new_vel)
            if speed > 2 * V0:
                new_vel = new_vel / speed * 2 * V0
            new_velocities[k] = new_vel

        # Update positions
        new_positions = active_pos + new_velocities * sim.dt
        positions[active] = new_positions
        velocities[active] = new_velocities

        # Check evacuation (agent reached within 1m of any exit)
        for k, i in enumerate(active_idx):
            pos = positions[i]
            for exit_pos in exits_pos:
                if np.linalg.norm(pos - exit_pos) < 1.0:
                    active[i] = False
                    evacuation_times[i] = step * sim.dt
                    break

        # Sample density grid every 10 steps
        if step % 10 == 0 and active.any():
            grid = compute_density_grid(positions[active], space.width, space.height)
            all_density_grids.append(grid)

    # --- Metrics ---
    final_density = (
        compute_density_grid(positions[active], space.width, space.height)
        if active.any()
        else np.zeros((20, 20))
    )

    max_density = float(np.max(final_density))
    mean_density = float(np.mean(final_density[final_density > 0])) if final_density.any() else 0.0

    valid_times = evacuation_times[~np.isnan(evacuation_times)]
    evac_time = float(np.max(valid_times)) if len(valid_times) > 0 else None

    bottlenecks = detect_bottlenecks(all_density_grids, space)

    return SimulationResult(
        evacuation_time_seconds=evac_time,
        max_density=round(max_density, 2),
        mean_density=round(mean_density, 2),
        bottlenecks=bottlenecks,
        density_grid=final_density.tolist(),
        agents_evacuated=int(np.sum(~active)),
        total_agents=n,
        steps_completed=step + 1,
    )
