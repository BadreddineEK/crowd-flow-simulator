from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from simulation.models import SimulationRequest, SimulationResult
from simulation.engine import run_simulation
from simulation.optimizer import optimize_exits, OptimizeRequest, OptimizeResult

app = FastAPI(
    title="Crowd Flow Simulator API",
    description="Social Force Model based crowd simulation engine",
    version="0.2.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"status": "ok", "message": "Crowd Flow Simulator API v0.2.0"}


@app.post("/api/simulate", response_model=SimulationResult)
def simulate(request: SimulationRequest):
    result = run_simulation(request)
    return result


@app.post("/api/optimize", response_model=OptimizeResult)
def optimize(request: OptimizeRequest):
    try:
        return optimize_exits(request)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/health")
def health():
    return {"status": "healthy"}
