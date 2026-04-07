# 🕌 Crowd Flow Simulator

> A web-based tool to model and simulate human crowd dynamics in enclosed spaces (mosque, event hall, venue). Detect bottlenecks, measure density risk, and estimate evacuation time — accessible to non-technical users.

---

## 🎯 What it does

- **Draw your space** : walls, doors, obstacles, entry/exit points
- **Configure your crowd** : number of people, entry rate, behavior (normal / emergency)
- **Run the simulation** : powered by the Social Force Model (SFM)
- **Get results** : density heatmap, bottleneck detection, evacuation time, capacity report

---

## 🏗️ Project Structure

```
crowd-flow-simulator/
├── backend/                  # Python FastAPI simulation engine
│   ├── main.py               # API entry point
│   ├── simulation/
│   │   ├── engine.py         # Social Force Model core
│   │   ├── space.py          # Space / geometry parser
│   │   ├── metrics.py        # Density, flow, bottleneck analysis
│   │   └── models.py         # Pydantic data models
│   └── requirements.txt
├── frontend/                 # React app (space editor + viz)
│   ├── src/
│   │   ├── App.jsx
│   │   ├── components/
│   │   │   ├── SpaceEditor.jsx   # Canvas-based space drawing
│   │   │   ├── SimControls.jsx   # Simulation parameters
│   │   │   └── ResultsPanel.jsx  # Heatmap + metrics display
│   │   └── api/
│   │       └── client.js         # Backend API calls
│   ├── package.json
│   └── vite.config.js
├── docker-compose.yml
└── README.md
```

---

## ⚙️ Installation

### Prerequisites
- Python 3.10+
- Node.js 18+
- (Optional) Docker & Docker Compose

---

### Option A — Docker (recommended)

```bash
git clone https://github.com/BadreddineEK/crowd-flow-simulator.git
cd crowd-flow-simulator
docker-compose up --build
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:8000
- API docs: http://localhost:8000/docs

---

### Option B — Manual

**Backend**

```bash
cd backend
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

**Frontend**

```bash
cd frontend
npm install
npm run dev
```

---

## 🧪 API Usage

### Run a simulation

```http
POST /api/simulate
Content-Type: application/json
```

```json
{
  "space": {
    "width": 20,
    "height": 30,
    "walls": [
      {"x1": 0, "y1": 0, "x2": 20, "y2": 0},
      {"x1": 0, "y1": 30, "x2": 20, "y2": 30}
    ],
    "exits": [
      {"x": 10, "y": 30, "width": 2, "label": "Main exit"}
    ]
  },
  "crowd": {
    "num_agents": 200,
    "spawn_area": {"x": 2, "y": 2, "width": 16, "height": 10},
    "mode": "evacuation"
  },
  "simulation": {
    "dt": 0.1,
    "max_steps": 1000
  }
}
```

### Response

```json
{
  "evacuation_time_seconds": 94.3,
  "max_density": 5.2,
  "bottlenecks": [
    {"location": "Main exit", "severity": "high", "peak_density": 5.2}
  ],
  "density_grid": [[...]],
  "trajectories": [...]
}
```

---

## 📐 The Algorithm — Social Force Model

Each pedestrian is modeled as an agent subject to three forces:

- **Driving force** → attraction towards the exit (desired velocity)
- **Repulsion from other agents** → personal space preservation  
- **Repulsion from walls/obstacles** → boundary avoidance

The resulting equation for agent `i`:

```
F_i = F_drive + Σ F_repulsion(agents) + Σ F_repulsion(walls)
```

This is integrated with a simple Euler step at each timestep `dt`.

Reference: Helbing & Molnár (1995) — *Social Force Model for Pedestrian Dynamics*

---

## 🗺️ Roadmap

### MVP (current)
- [x] Social Force Model engine (Python)
- [x] FastAPI REST endpoint
- [x] Basic space definition via JSON
- [x] Density grid + bottleneck detection
- [x] Evacuation time calculation
- [ ] React frontend space editor
- [ ] Animated heatmap visualization

### Phase 2
- [ ] Canvas-based drag-and-drop space editor
- [ ] SVG/DXF floor plan import
- [ ] Predefined templates (mosque, event hall, market)
- [ ] PDF report export

### Phase 3
- [ ] Multi-exit optimization suggestions
- [ ] Real-time simulation streaming (WebSocket)
- [ ] User accounts + saved spaces
- [ ] SaaS pricing tiers

---

## 🤝 Contributing

PRs welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) (coming soon).

---

## 📄 License

MIT — free to use, modify, and distribute.
