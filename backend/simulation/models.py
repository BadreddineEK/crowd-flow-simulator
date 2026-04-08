from pydantic import BaseModel, Field
from typing import List, Optional, Any, Dict


class Wall(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float


class Exit(BaseModel):
    x: float
    y: float
    width: float = 2.0
    height: float = 0.1          # thin for horizontal exits; set to width for vertical
    label: str = "Exit"
    orientation: Optional[str] = None   # "horizontal" | "vertical" | None (auto-detect)
    # Dynamic door: closed until open_at seconds, then opens
    open_at: Optional[float] = None    # None = always open
    close_at: Optional[float] = None   # None = never closes


class SpeedZone(BaseModel):
    """A rectangular region that modifies agent speed (e.g. stairs, bottleneck)"""
    x: float
    y: float
    width: float
    height: float
    speed_factor: float = 0.5   # multiplier on v0 (0.3 = stairs, 1.0 = normal)
    label: str = ""


class SpawnArea(BaseModel):
    x: float
    y: float
    width: float
    height: float


class SpaceConfig(BaseModel):
    width: float = Field(..., description="Space width in meters")
    height: float = Field(..., description="Space height in meters")
    walls: List[Wall] = []
    exits: List[Exit] = []
    speed_zones: List[SpeedZone] = []   # variable-speed regions


class AgentTypeConfig(BaseModel):
    """Profile d'un type d'agent (normal, panic, slow/PMR)"""
    type_id: str = "normal"   # "normal" | "panic" | "slow"
    count: int = 0
    v0: Optional[float] = None
    tau: Optional[float] = None
    radius: Optional[float] = None


class GroupConfig(BaseModel):
    """A group of agents that stay together (family, friends)"""
    size: int = Field(3, ge=2, le=10)
    count: int = Field(1, ge=1)               # how many groups of this size
    cohesion: float = Field(500.0, ge=0.0)    # attraction force amplitude
    type_id: str = "normal"


class CrowdConfig(BaseModel):
    num_agents: int = Field(..., ge=1, le=5000)
    spawn_area: SpawnArea
    mode: str = Field("evacuation", description="'evacuation' or 'normal'")
    agent_types: List[AgentTypeConfig] = []
    groups: List[GroupConfig] = []            # family/friend groups
    panic_contagion: float = Field(0.0, ge=0.0, le=1.0)  # 0=no contagion, 1=instant
    panic_radius: float = Field(2.0, ge=0.5, le=10.0)    # contagion range (m)


class SimConfig(BaseModel):
    dt: float = Field(0.1, description="Timestep in seconds")
    max_steps: int = Field(1000, description="Max simulation steps")


class SimulationRequest(BaseModel):
    space: SpaceConfig
    crowd: CrowdConfig
    simulation: SimConfig = SimConfig()


class Bottleneck(BaseModel):
    location: str
    severity: str
    peak_density: float
    x: float
    y: float


class ExitStats(BaseModel):
    label: str
    agents_count: int
    flow_rate: float
    avg_time: float
    utilization_pct: float


class AnimationFrame(BaseModel):
    step: int
    t: float
    positions: List[List[float]]
    active: List[bool]
    speeds: List[float] = []
    agent_types: List[str] = []
    open_exits: List[bool] = []    # which exits are currently open


class SimulationResult(BaseModel):
    evacuation_time_seconds: Optional[float]
    max_density: float
    mean_density: float
    bottlenecks: List[Bottleneck]
    density_grid: List[List[float]]
    density_frames: List[Any] = []
    animation_frames: List[AnimationFrame] = []
    agents_evacuated: int
    total_agents: int
    steps_completed: int
    exit_stats: List[ExitStats] = []
    simulation_mode: str = "evacuation"
    # Evacuation curve: list of (t, agents_remaining) tuples
    evac_curve: List[List[float]] = []
    # Trace map: accumulated passage count per grid cell (TRACE_RES x TRACE_RES)
    # Each cell value = number of agent-steps spent in that cell (normalised 0-1)
    trace_grid: List[List[float]] = []

