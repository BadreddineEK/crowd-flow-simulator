import numpy as np
from .models import (SimulationRequest, SimulationResult, ExitStats,
                     AgentTypeConfig)
from .space import (build_wall_segments_with_gaps, exits_to_targets,
                    build_floor_fields, floor_field_gradient,
                    get_speed_zone_factors)
from .metrics import compute_density_grid, detect_bottlenecks

# ── Default physical constants ─────────────────────────────────────────────────
DEFAULT_TAU    = 0.5
DEFAULT_V0     = 1.3
A_PED          = 2000.0
B_PED          = 0.08
A_WALL         = 2000.0
B_WALL         = 0.08
DEFAULT_RADIUS = 0.25
NEIGHBOR_R     = 3.0
MAX_SPEED_MULT = 2.0
MAX_ANIM_FRAMES = 120

# ── Agent type presets ─────────────────────────────────────────────────────────
AGENT_PRESETS = {
    "normal": {"v0": 1.3,  "tau": 0.5,  "radius": 0.25},
    "panic":  {"v0": 2.2,  "tau": 0.2,  "radius": 0.25},
    "slow":   {"v0": 0.6,  "tau": 1.2,  "radius": 0.30},
}

# Group cohesion amplitude
A_GROUP = 500.0


# ── Force kernels ──────────────────────────────────────────────────────────────

def _driving_forces(pos, vel, directions, v0_arr, tau_arr):
    desired = v0_arr[:, np.newaxis] * directions
    return (desired - vel) / tau_arr[:, np.newaxis]


def _pedestrian_forces(pos, radii):
    n = len(pos)
    if n <= 1:
        return np.zeros_like(pos)
    diff = pos[:, np.newaxis, :] - pos[np.newaxis, :, :]
    dist = np.linalg.norm(diff, axis=2)
    np.fill_diagonal(dist, 1e6)
    mask = dist < NEIGHBOR_R
    safe_dist = np.where(dist < 1e-6, 1e-6, dist)
    unit = diff / safe_dist[:, :, np.newaxis]
    magnitude = A_PED * np.exp(-dist / B_PED)
    sum_radii = radii[:, np.newaxis] + radii[np.newaxis, :]
    overlap = sum_radii - dist
    magnitude += np.where(overlap > 0, 1e5 * overlap, 0.0)
    magnitude = np.where(mask, magnitude, 0.0)
    return np.einsum('ij,ijk->ik', magnitude, unit)


def _wall_forces(pos, wall_starts, wall_ends):
    n = len(pos)
    m = len(wall_starts)
    if m == 0:
        return np.zeros_like(pos)
    ab    = wall_ends - wall_starts
    ab_sq = np.einsum('mi,mi->m', ab, ab)
    ab_sq = np.where(ab_sq < 1e-10, 1e-10, ab_sq)
    pa = pos[:, np.newaxis, :] - wall_starts[np.newaxis, :, :]
    t  = np.einsum('nmi,mi->nm', pa, ab) / ab_sq
    t  = np.clip(t, 0.0, 1.0)
    nearest = wall_starts[np.newaxis, :, :] + t[:, :, np.newaxis] * ab[np.newaxis, :, :]
    diff    = pos[:, np.newaxis, :] - nearest
    dist    = np.linalg.norm(diff, axis=2)
    close     = (dist > 1e-6) & (dist < 2.0)
    safe_dist = np.where(dist < 1e-6, 1e-6, dist)
    unit      = diff / safe_dist[:, :, np.newaxis]
    magnitude = A_WALL * np.exp(-dist / B_WALL)
    magnitude = np.where(close, magnitude, 0.0)
    return np.einsum('nm,nmi->ni', magnitude, unit)


def _group_forces(pos, group_ids):
    """
    Cohesion force: each agent is attracted to its group's centroid.
    group_ids: (n,) int array, -1 = no group.
    """
    n = len(pos)
    f = np.zeros_like(pos)
    unique_groups = np.unique(group_ids[group_ids >= 0])
    for gid in unique_groups:
        mask = group_ids == gid
        members = pos[mask]
        centroid = members.mean(axis=0)
        diff = centroid - pos[mask]
        dist = np.linalg.norm(diff, axis=1, keepdims=True)
        dist = np.where(dist < 1e-6, 1e-6, dist)
        # Only attract if separated by > 0.5m, strength proportional to distance
        strength = A_GROUP * np.where(dist > 0.5, dist / 5.0, 0.0)
        f[mask] = strength * diff / dist
    return f


# ── Agent initialisation ───────────────────────────────────────────────────────

def _init_agent_types(crowd_cfg, n, rng):
    type_ids = np.array(["normal"] * n, dtype=object)
    v0_arr   = np.full(n, AGENT_PRESETS["normal"]["v0"])
    tau_arr  = np.full(n, AGENT_PRESETS["normal"]["tau"])
    r_arr    = np.full(n, AGENT_PRESETS["normal"]["radius"])

    idx = 0
    for at in crowd_cfg.agent_types:
        preset = AGENT_PRESETS.get(at.type_id, AGENT_PRESETS["normal"])
        count  = min(at.count, n - idx)
        if count <= 0:
            continue
        type_ids[idx:idx+count] = at.type_id
        v0_arr[idx:idx+count]   = at.v0     if at.v0     is not None else preset["v0"]
        tau_arr[idx:idx+count]  = at.tau    if at.tau    is not None else preset["tau"]
        r_arr[idx:idx+count]    = at.radius if at.radius is not None else preset["radius"]
        idx += count

    perm = rng.permutation(n)
    return type_ids[perm], v0_arr[perm], tau_arr[perm], r_arr[perm]


def _init_groups(crowd_cfg, n, rng):
    """
    Returns group_ids (n,) int array: -1=no group, >=0=group index.
    """
    group_ids = np.full(n, -1, dtype=int)
    agent_idx = rng.permutation(n).tolist()
    gid = 0
    for gc in crowd_cfg.groups:
        for _ in range(gc.count):
            members = [agent_idx.pop() for _ in range(min(gc.size, len(agent_idx)))]
            if not members:
                break
            for m in members:
                group_ids[m] = gid
            gid += 1
    return group_ids


# ── Main simulation ────────────────────────────────────────────────────────────

def run_simulation(request: SimulationRequest) -> SimulationResult:
    space = request.space
    crowd = request.crowd
    sim   = request.simulation
    mode  = crowd.mode

    rng = np.random.default_rng(42)
    n   = crowd.num_agents
    sa  = crowd.spawn_area

    positions  = np.column_stack([
        rng.uniform(sa.x, sa.x + sa.width,  n),
        rng.uniform(sa.y, sa.y + sa.height, n),
    ])
    velocities = np.zeros((n, 2))

    # Per-agent properties
    type_ids, v0_arr, tau_arr, radius_arr = _init_agent_types(crowd, n, rng)
    max_speed_arr = v0_arr * MAX_SPEED_MULT
    group_ids     = _init_groups(crowd, n, rng)

    # Geometry
    segs        = build_wall_segments_with_gaps(space)
    wall_starts = np.array([s for s, _ in segs], dtype=float) if segs else np.zeros((0, 2))
    wall_ends   = np.array([e for _, e in segs], dtype=float) if segs else np.zeros((0, 2))

    exits_pos = exits_to_targets(space.exits)
    num_exits = len(space.exits)

    # Floor field (Dijkstra with speed zones)
    floor_fields, ff_cell_w, ff_cell_h = build_floor_fields(space)
    W, H = space.width, space.height

    # Tracking
    active           = np.ones(n, dtype=bool)
    evacuation_times = np.full(n, np.nan)
    exit_used        = np.full(n, -1, dtype=int)

    # Normal flow mode: all exits are used for leaving; agents re-enter via spawn area
    # (no "entry exits" — we simply respawn in the spawn zone to avoid crowding one point)
    exit_exit_ids  = list(range(num_exits))
    entry_exit_ids = []  # kept for compatibility, unused

    anim_sample_rate = max(1, sim.max_steps // MAX_ANIM_FRAMES)
    animation_frames = []
    all_density_grids = []
    exit_counts = np.zeros(num_exits, dtype=int)
    exit_times  = [[] for _ in range(num_exits)]

    # Trace map: 40x40 grid counting agent-steps per cell
    TRACE_RES = 40
    trace_grid = np.zeros((TRACE_RES, TRACE_RES), dtype=np.float32)

    # Evacuation curve: record (t, n_active) every 5 steps
    evac_curve = []

    # ── Panic state ────────────────────────────────────────────────────────────
    panic_contagion = crowd.panic_contagion
    panic_radius    = crowd.panic_radius
    # Agents initially in panic type already have high v0
    is_panicking = (type_ids == "panic")

    step = 0

    for step in range(sim.max_steps):
        t_now = step * sim.dt

        # ── Dynamic door state ────────────────────────────────────────────
        open_exits = []
        for gi in exit_exit_ids:
            ex = space.exits[gi]
            is_open = True
            if ex.open_at  is not None and t_now < ex.open_at:
                is_open = False
            if ex.close_at is not None and t_now >= ex.close_at:
                is_open = False
            open_exits.append(is_open)

        # Filter to currently-open exit indices
        open_exit_global = [exit_exit_ids[li] for li, op in enumerate(open_exits) if op]
        if not open_exit_global:
            open_exit_global = exit_exit_ids  # fallback: all open

        exits_pos_open = exits_pos[open_exit_global]

        if mode == "evacuation" and not active.any():
            break

        active_idx = np.where(active)[0]
        if len(active_idx) == 0:
            break

        active_pos = positions[active_idx]
        active_vel = velocities[active_idx]

        # ── Panic contagion ───────────────────────────────────────────────
        if panic_contagion > 0 and is_panicking[active_idx].any():
            panicking_pos = active_pos[is_panicking[active_idx]]
            non_panic_mask = ~is_panicking[active_idx]
            if non_panic_mask.any() and len(panicking_pos) > 0:
                non_panic_pos = active_pos[non_panic_mask]
                # Distance from each non-panicking to nearest panicking agent
                diff_p = non_panic_pos[:, np.newaxis, :] - panicking_pos[np.newaxis, :, :]
                min_dist = np.min(np.linalg.norm(diff_p, axis=2), axis=1)
                in_range = min_dist < panic_radius
                # Probabilistic contagion per step
                prob = panic_contagion * sim.dt * in_range.astype(float)
                catches = rng.random(len(prob)) < prob
                # Map back to global agent indices
                non_panic_global = active_idx[non_panic_mask]
                newly_panicking = non_panic_global[catches]
                if len(newly_panicking) > 0:
                    is_panicking[newly_panicking] = True
                    type_ids[newly_panicking]      = "panic"
                    v0_arr[newly_panicking]         = AGENT_PRESETS["panic"]["v0"]
                    tau_arr[newly_panicking]        = AGENT_PRESETS["panic"]["tau"]
                    max_speed_arr[newly_panicking]  = AGENT_PRESETS["panic"]["v0"] * MAX_SPEED_MULT

        # ── Per-agent v0 modified by speed zones ──────────────────────────
        zone_factors = get_speed_zone_factors(active_pos, space)
        eff_v0  = v0_arr[active_idx] * zone_factors
        eff_tau = tau_arr[active_idx]
        active_r = radius_arr[active_idx]

        # ── Assign nearest OPEN exit ──────────────────────────────────────
        diff = active_pos[:, np.newaxis, :] - exits_pos_open[np.newaxis, :, :]
        dist_exits = np.linalg.norm(diff, axis=2)
        local_idx  = np.argmin(dist_exits, axis=1)
        global_exit_idx = np.array([open_exit_global[i] for i in local_idx])

        # ── Floor field gradient ──────────────────────────────────────────
        directions = floor_field_gradient(
            active_pos, floor_fields, ff_cell_w, ff_cell_h,
            global_exit_idx, W, H
        )
        zero_mask = np.linalg.norm(directions, axis=1) < 1e-6
        if zero_mask.any():
            targets_fb = exits_pos_open[local_idx[zero_mask]]
            d_fb = targets_fb - active_pos[zero_mask]
            norm_fb = np.linalg.norm(d_fb, axis=1, keepdims=True)
            norm_fb = np.where(norm_fb < 1e-6, 1e-6, norm_fb)
            directions[zero_mask] = d_fb / norm_fb

        # ── Forces ────────────────────────────────────────────────────────
        f  = _driving_forces(active_pos, active_vel, directions, eff_v0, eff_tau)
        f += _pedestrian_forces(active_pos, active_r)
        f += _wall_forces(active_pos, wall_starts, wall_ends)

        # Group cohesion (only active agents)
        active_groups = group_ids[active_idx]
        if (active_groups >= 0).any():
            f += _group_forces(active_pos, active_groups)

        # Integrate
        new_vel  = active_vel + f * sim.dt
        speeds_a = np.linalg.norm(new_vel, axis=1, keepdims=True)
        cap      = max_speed_arr[active_idx, np.newaxis]
        new_vel  = np.where(speeds_a > cap, new_vel / speeds_a * cap, new_vel)

        positions[active_idx]  = active_pos + new_vel * sim.dt
        velocities[active_idx] = new_vel

        # ── Trace map accumulation (every step, all active agents) ────────────
        if active.any():
            ap = positions[active]
            cols_t = np.clip((ap[:, 0] / W * TRACE_RES).astype(int), 0, TRACE_RES - 1)
            rows_t = np.clip((ap[:, 1] / H * TRACE_RES).astype(int), 0, TRACE_RES - 1)
            np.add.at(trace_grid, (rows_t, cols_t), 1)

        # ── Evacuation check ──────────────────────────────────────────────
        for li, gi in enumerate(open_exit_global):
            ep = exits_pos[gi]
            d  = np.linalg.norm(positions[active_idx] - ep, axis=1)
            reached = active_idx[d < 1.0]
            if len(reached) == 0:
                continue
            for ag in reached:
                evacuation_times[ag] = t_now
                exit_used[ag]        = gi
                exit_counts[gi]     += 1
                exit_times[gi].append(t_now)
            if mode == "evacuation":
                active[reached] = False
            elif mode == "normal":
                # Respawn in the spawn area at a random position (not at an exit)
                for ag in reached:
                    new_x = rng.uniform(sa.x + 0.5, sa.x + sa.width  - 0.5)
                    new_y = rng.uniform(sa.y + 0.5, sa.y + sa.height - 0.5)
                    positions[ag]  = np.array([new_x, new_y])
                    velocities[ag] = np.zeros(2)

        # ── Density + evac curve ──────────────────────────────────────────
        # Record every 5 steps (not just when active.any() — we need the 0 point too)
        if step % 5 == 0:
            n_still_active = int(active.sum())
            grid = compute_density_grid(positions[active], W, H) if n_still_active > 0 else np.zeros((20, 20))
            all_density_grids.append(grid)
            evac_curve.append([round(t_now, 2), n_still_active])

        # ── Animation frame ───────────────────────────────────────────────
        if step % anim_sample_rate == 0:
            spds = np.linalg.norm(velocities, axis=1)
            all_open = [
                (space.exits[gi].open_at is None or t_now >= space.exits[gi].open_at) and
                (space.exits[gi].close_at is None or t_now < space.exits[gi].close_at)
                for gi in range(num_exits)
            ]
            animation_frames.append({
                "step":        step,
                "t":           round(t_now, 2),
                "positions":   positions.tolist(),
                "active":      active.tolist(),
                "speeds":      spds.tolist(),
                "agent_types": type_ids.tolist(),
                "open_exits":  all_open,
            })

    # ── Final metrics ──────────────────────────────────────────────────────────
    if active.any():
        final_density = compute_density_grid(positions[active], W, H)
    else:
        final_density = np.zeros((20, 20))

    max_density  = float(np.max(final_density))
    mean_density = (float(np.mean(final_density[final_density > 0]))
                    if final_density.any() else 0.0)

    valid_times = evacuation_times[~np.isnan(evacuation_times)]
    # evac_time is meaningful only in evacuation mode (time for last agent to leave)
    # In normal mode it would just be the last passage time, which is not useful
    evac_time = float(np.max(valid_times)) if (mode == "evacuation" and len(valid_times) > 0) else None

    bottlenecks = detect_bottlenecks(all_density_grids, space)

    density_frames = []
    if all_density_grids:
        ds_rate = max(1, len(all_density_grids) // MAX_ANIM_FRAMES)
        density_frames = [g.tolist() for i, g in enumerate(all_density_grids)
                          if i % ds_rate == 0]
        # Hard cap to avoid sending too much data
        if len(density_frames) > MAX_ANIM_FRAMES:
            density_frames = density_frames[:MAX_ANIM_FRAMES]

    total_evac   = int(np.sum(exit_used >= 0))
    sim_duration = (step + 1) * sim.dt if step > 0 else 1.0
    exit_stats   = []
    for gi, ex in enumerate(space.exits):
        cnt  = int(exit_counts[gi])
        avg  = float(np.mean(exit_times[gi])) if exit_times[gi] else 0.0
        flow = cnt / sim_duration
        util = (cnt / total_evac * 100) if total_evac > 0 else 0.0
        exit_stats.append(ExitStats(
            label=ex.label, agents_count=cnt,
            flow_rate=round(flow, 3), avg_time=round(avg, 1),
            utilization_pct=round(util, 1),
        ))

    # Ensure the curve always ends at the true final state (no duplicate t)
    final_t = round((step + 1) * sim.dt, 2)
    if not evac_curve or evac_curve[-1][0] < final_t:
        evac_curve.append([final_t, int(active.sum())])

    # Normalise trace grid to [0, 1]
    trace_max = float(trace_grid.max())
    trace_norm = (trace_grid / trace_max).tolist() if trace_max > 0 else trace_grid.tolist()

    return SimulationResult(
        evacuation_time_seconds = evac_time,
        max_density             = round(max_density, 2),
        mean_density            = round(mean_density, 2),
        bottlenecks             = bottlenecks,
        density_grid            = final_density.tolist(),
        density_frames          = density_frames,
        animation_frames        = animation_frames,
        agents_evacuated        = int(np.sum(~active)) if mode == "evacuation" else total_evac,
        total_agents            = n,
        steps_completed         = step + 1,
        exit_stats              = exit_stats,
        simulation_mode         = mode,
        evac_curve              = evac_curve,
        trace_grid              = trace_norm,
    )
