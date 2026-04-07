from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from simulation.models import SimulationRequest, SimulationResult
from simulation.engine import run_simulation

app = FastAPI(
    title="Crowd Flow Simulator API",
    description="Social Force Model based crowd simulation engine",
    version="0.1.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"status": "ok", "message": "Crowd Flow Simulator API v0.1.0"}


@app.post("/api/simulate", response_model=SimulationResult)
def simulate(request: SimulationRequest):
    result = run_simulation(request)
    return result


@app.get("/api/health")
def health():
    return {"status": "healthy"}
