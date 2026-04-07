from pydantic import BaseModel, Field
from typing import List, Optional


class Wall(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float


class Exit(BaseModel):
    x: float
    y: float
    width: float = 2.0
    label: str = "Exit"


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


class CrowdConfig(BaseModel):
    num_agents: int = Field(..., ge=1, le=5000)
    spawn_area: SpawnArea
    mode: str = Field("evacuation", description="'evacuation' or 'normal'")


class SimConfig(BaseModel):
    dt: float = Field(0.1, description="Timestep in seconds")
    max_steps: int = Field(1000, description="Max simulation steps")


class SimulationRequest(BaseModel):
    space: SpaceConfig
    crowd: CrowdConfig
    simulation: SimConfig = SimConfig()


class Bottleneck(BaseModel):
    location: str
    severity: str  # "low", "medium", "high", "critical"
    peak_density: float
    x: float
    y: float


class SimulationResult(BaseModel):
    evacuation_time_seconds: Optional[float]
    max_density: float
    mean_density: float
    bottlenecks: List[Bottleneck]
    density_grid: List[List[float]]
    agents_evacuated: int
    total_agents: int
    steps_completed: int
