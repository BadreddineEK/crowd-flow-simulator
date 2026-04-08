import numpy as np
from typing import List, Tuple, Optional
import heapq
from .models import SpaceConfig, Wall, Exit


def build_wall_segments(space: SpaceConfig) -> List[Tuple[np.ndarray, np.ndarray]]:
    """Full boundary + interior walls (no exit gaps). Used as fallback."""
    w, h = space.width, space.height
    segs = [
        Wall(x1=0, y1=0, x2=w, y2=0),
        Wall(x1=w, y1=0, x2=w, y2=h),
        Wall(x1=w, y1=h, x2=0, y2=h),
        Wall(x1=0, y1=h, x2=0, y2=0),
    ]
    result = []
    for wall in segs + space.walls:
        result.append((np.array([wall.x1, wall.y1]), np.array([wall.x2, wall.y2])))
    return result


def build_wall_segments_with_gaps(space: SpaceConfig) -> List[Tuple[np.ndarray, np.ndarray]]:
    """
    Boundary walls with gaps where exits are placed, plus interior walls.
    Exits cut holes in the 4 boundary sides so agents can physically pass through.
    """
    w, h = space.width, space.height
    segs = []

    # Group exits by which wall they sit on
    by_wall = {'top': [], 'bottom': [], 'left': [], 'right': []}
    for ex in space.exits:
        # exits sent from frontend are already absolute {x, y, width, label}
        # detect which wall by checking coordinates
        if abs(ex.y - 0) < 0.5:
            by_wall['top'].append(ex)
        elif abs(ex.y - h) < 0.5:
            by_wall['bottom'].append(ex)
        elif abs(ex.x - 0) < 0.5:
            by_wall['left'].append(ex)
        elif abs(ex.x - w) < 0.5:
            by_wall['right'].append(ex)
        # exits not on any wall are ignored for gap purposes

    def segments_with_gaps(length, exits_on_wall, axis):
        """Return list of (start, end) floats along the axis, skipping exit gaps."""
        gaps = []
        for ex in exits_on_wall:
            center = ex.x if axis == 'x' else ex.y
            half   = ex.width / 2
            gaps.append((center - half, center + half))
        gaps.sort()
        result = []
        pos = 0.0
        for gap_start, gap_end in gaps:
            if gap_start > pos:
                result.append((pos, min(gap_start, length)))
            pos = max(pos, gap_end)
        if pos < length:
            result.append((pos, length))
        return result

    # Top wall  (y=0,  x varies)
    for a, b in segments_with_gaps(w, by_wall['top'], 'x'):
        segs.append((np.array([a, 0.0]), np.array([b, 0.0])))
    # Bottom wall (y=h, x varies)
    for a, b in segments_with_gaps(w, by_wall['bottom'], 'x'):
        segs.append((np.array([a, h]), np.array([b, h])))
    # Left wall  (x=0, y varies)
    for a, b in segments_with_gaps(h, by_wall['left'], 'y'):
        segs.append((np.array([0.0, a]), np.array([0.0, b])))
    # Right wall (x=w, y varies)
    for a, b in segments_with_gaps(h, by_wall['right'], 'y'):
        segs.append((np.array([w, a]), np.array([w, b])))

    # Interior walls (no gaps)
    for wall in space.walls:
        segs.append((np.array([wall.x1, wall.y1]), np.array([wall.x2, wall.y2])))

    return segs


def nearest_point_on_segment(p: np.ndarray, a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Nearest point on segment AB to point P (scalar version, kept for compat)."""
    ab    = b - a
    ab_sq = np.dot(ab, ab)
    if ab_sq < 1e-10:
        return a.copy()
    t = np.clip(np.dot(p - a, ab) / ab_sq, 0.0, 1.0)
    return a + t * ab


def nearest_points_on_segments(pos: np.ndarray,
                                starts: np.ndarray,
                                ends: np.ndarray) -> np.ndarray:
    """
    Vectorised nearest-point computation.
    pos:    (n, 2)
    starts: (m, 2)
    ends:   (m, 2)
    returns: (n, m, 2)
    """
    ab    = ends - starts                                       # (m,2)
    ab_sq = np.einsum('mi,mi->m', ab, ab)                      # (m,)
    ab_sq = np.where(ab_sq < 1e-10, 1e-10, ab_sq)

    pa = pos[:, np.newaxis, :] - starts[np.newaxis, :, :]      # (n,m,2)
    t  = np.einsum('nmi,mi->nm', pa, ab) / ab_sq               # (n,m)
    t  = np.clip(t, 0.0, 1.0)

    return starts[np.newaxis, :, :] + t[:, :, np.newaxis] * ab[np.newaxis, :, :]


def exits_to_targets(exits: List[Exit]) -> np.ndarray:
    """Center of each exit as a target position."""
    targets = [[ex.x, ex.y] for ex in exits]
    return np.array(targets) if targets else np.array([[0.0, 0.0]])


# ── Floor Field (BFS potential field) ─────────────────────────────────────────

FLOOR_FIELD_RES = 40   # grid cells per dimension


def _build_cost_grid(space: SpaceConfig) -> np.ndarray:
    """
    Returns a (rows, cols) grid of traversal cost multipliers.
    Normal = 1.0.  SpeedZone with factor 0.5 → cost 2.0 (takes twice as long).
    """
    rows = cols = FLOOR_FIELD_RES
    cost = np.ones((rows, cols), dtype=float)
    W, H = space.width, space.height
    for sz in getattr(space, 'speed_zones', []):
        c0 = max(0, int(sz.x / W * cols))
        c1 = min(cols, int((sz.x + sz.width) / W * cols) + 1)
        r0 = max(0, int(sz.y / H * rows))
        r1 = min(rows, int((sz.y + sz.height) / H * rows) + 1)
        factor = max(0.05, sz.speed_factor)
        cost[r0:r1, c0:c1] = 1.0 / factor   # slower zone → higher BFS cost
    return cost


def build_floor_fields(space: SpaceConfig) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Build a potential field (distance map) from each exit to every cell,
    using BFS on a discrete grid that respects interior walls.

    Returns:
        field   (num_exits, rows, cols)  — distance in meters to nearest exit
        cell_w  float  — cell width in meters
        cell_h  float  — cell height in meters
    """
    W, H = space.width, space.height
    rows = FLOOR_FIELD_RES
    cols = FLOOR_FIELD_RES
    cell_w = W / cols
    cell_h = H / rows

    # ── Build obstacle grid (True = blocked) ──────────────────────────────────
    # Each cell is sampled at its centre; mark blocked if inside an interior wall segment
    obstacle = np.zeros((rows, cols), dtype=bool)

    # Rasterise interior walls onto the grid (Bresenham-style)
    for wall in space.walls:
        # Convert world coords to grid coords
        gx1 = int(np.clip(wall.x1 / W * cols, 0, cols - 1))
        gy1 = int(np.clip(wall.y1 / H * rows, 0, rows - 1))
        gx2 = int(np.clip(wall.x2 / W * cols, 0, cols - 1))
        gy2 = int(np.clip(wall.y2 / H * rows, 0, rows - 1))
        # Thick line — mark all cells near the wall segment
        steps = max(abs(gx2 - gx1), abs(gy2 - gy1), 1) * 2
        for s in range(steps + 1):
            t = s / steps
            gx = int(round(gx1 + t * (gx2 - gx1)))
            gy = int(round(gy1 + t * (gy2 - gy1)))
            for dy in range(-1, 2):
                for dx in range(-1, 2):
                    r, c = gy + dy, gx + dx
                    if 0 <= r < rows and 0 <= c < cols:
                        obstacle[r, c] = True

    # ── Exit goal cells ───────────────────────────────────────────────────────
    # For each exit, collect the goal cells on the boundary
    num_exits = len(space.exits)
    if num_exits == 0:
        dummy = np.zeros((1, rows, cols))
        return dummy, cell_w, cell_h

    fields = np.full((num_exits, rows, cols), np.inf)

    for ei, ex in enumerate(space.exits):
        # Seed cells = grid cells within exit width of exit centre
        seeds = []
        half = ex.width / 2
        # Determine which boundary: compare to space dims
        on_top    = abs(ex.y - 0) < 0.5
        on_bottom = abs(ex.y - H) < 0.5
        on_left   = abs(ex.x - 0) < 0.5
        on_right  = abs(ex.x - W) < 0.5

        if on_top or on_bottom:
            row_seed = 0 if on_top else rows - 1
            c_lo = max(0, int((ex.x - half) / W * cols))
            c_hi = min(cols - 1, int((ex.x + half) / W * cols))
            for c in range(c_lo, c_hi + 1):
                seeds.append((row_seed, c))
        elif on_left or on_right:
            col_seed = 0 if on_left else cols - 1
            r_lo = max(0, int((ex.y - half) / H * rows))
            r_hi = min(rows - 1, int((ex.y + half) / H * rows))
            for r in range(r_lo, r_hi + 1):
                seeds.append((r, col_seed))
        else:
            # Floating exit: find nearest cell
            gc = int(np.clip(ex.x / W * cols, 0, cols - 1))
            gr = int(np.clip(ex.y / H * rows, 0, rows - 1))
            seeds.append((gr, gc))

        if not seeds:
            continue

        # Dijkstra from seed cells (supports variable cost via speed_zones)
        cost_grid = _build_cost_grid(space)
        dist = np.full((rows, cols), np.inf)
        heap = []
        for (r, c) in seeds:
            if not obstacle[r, c]:
                dist[r, c] = 0.0
                heapq.heappush(heap, (0.0, r, c))

        # 8-connected Dijkstra
        neighbours = [(-1,0),(1,0),(0,-1),(0,1),(-1,-1),(-1,1),(1,-1),(1,1)]
        base_costs = [cell_h, cell_h, cell_w, cell_w,
                      np.hypot(cell_w, cell_h),
                      np.hypot(cell_w, cell_h),
                      np.hypot(cell_w, cell_h),
                      np.hypot(cell_w, cell_h)]

        while heap:
            d, r, c = heapq.heappop(heap)
            if d > dist[r, c]:
                continue
            for (dr, dc), base in zip(neighbours, base_costs):
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < cols and not obstacle[nr, nc]:
                    nd = d + base * cost_grid[nr, nc]
                    if nd < dist[nr, nc]:
                        dist[nr, nc] = nd
                        heapq.heappush(heap, (nd, nr, nc))

        fields[ei] = dist

    return fields, cell_w, cell_h


def floor_field_gradient(pos: np.ndarray,
                          fields: np.ndarray,
                          cell_w: float, cell_h: float,
                          exit_idx: np.ndarray,
                          W: float, H: float) -> np.ndarray:
    """
    Given agent positions (n,2) and their assigned exit index (n,),
    return the gradient direction from the floor field — pointing toward
    decreasing potential (i.e. toward the exit), shape (n,2).
    Falls back to direct vector if field value is inf.
    """
    rows, cols = fields.shape[1], fields.shape[2]
    n = len(pos)
    directions = np.zeros((n, 2))

    # Grid indices for each agent
    gc = np.clip((pos[:, 0] / W * cols).astype(int), 0, cols - 1)
    gr = np.clip((pos[:, 1] / H * rows).astype(int), 0, rows - 1)

    for i in range(n):
        ei = exit_idx[i]
        r, c = gr[i], gc[i]
        field = fields[ei]

        cur = field[r, c]
        if np.isinf(cur):
            # No path found — use straight-line fallback
            continue

        # Sample 8 neighbours, pick direction of steepest descent
        best_dr, best_dc, best_val = 0, 0, cur
        for (dr, dc) in [(-1,0),(1,0),(0,-1),(0,1),(-1,-1),(-1,1),(1,-1),(1,1)]:
            nr, nc = r + dr, c + dc
            if 0 <= nr < rows and 0 <= nc < cols:
                v = field[nr, nc]
                if v < best_val:
                    best_val = v
                    best_dr, best_dc = dr, dc

        if best_dr == 0 and best_dc == 0:
            continue  # already at minimum (at exit)

        dx = best_dc * cell_w
        dy = best_dr * cell_h
        norm = np.hypot(dx, dy)
        if norm > 1e-6:
            directions[i] = [dx / norm, dy / norm]

    return directions


def get_speed_zone_factors(pos: np.ndarray, space: SpaceConfig) -> np.ndarray:
    """
    For each agent position (n,2), return the speed factor from any speed zone.
    If an agent is in multiple zones, the minimum factor applies.
    Returns (n,) array of factors (1.0 = normal, 0.5 = half speed, etc.)
    """
    n = len(pos)
    factors = np.ones(n)
    for sz in getattr(space, 'speed_zones', []):
        in_zone = (
            (pos[:, 0] >= sz.x) & (pos[:, 0] <= sz.x + sz.width) &
            (pos[:, 1] >= sz.y) & (pos[:, 1] <= sz.y + sz.height)
        )
        factors[in_zone] = np.minimum(factors[in_zone], sz.speed_factor)
    return factors

