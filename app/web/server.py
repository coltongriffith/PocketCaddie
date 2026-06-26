"""FastAPI app: the simple operator page + the run API.

Routes
    GET  /                          the operator page
    GET  /api/companies             names for the autocomplete
    POST /api/runs                  start a run -> {run_id}
    GET  /api/runs/{id}             snapshot (events + result)  [poll fallback]
    GET  /api/runs/{id}/events      live progress (SSE)
    POST /api/runs/{id}/close       close a left-open browser
    GET  /outputs/{id}/{file}       serve a run artifact (screenshot, etc.)
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from ..config import load_settings
from ..data_loader import CompanyStore
from ..logging_setup import configure_root
from ..orchestrator import STAGES, _new_run_id, run_map_job
from ..run_store import RunStore

settings = load_settings()
configure_root(settings.log_level)
log = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))

app = FastAPI(title="explorationmaps.com map bot")
app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")

store = RunStore()


class RunRequest(BaseModel):
    company: str
    dry_run: bool = False


@app.get("/", response_class=HTMLResponse)
def index(request: Request):
    return templates.TemplateResponse(
        "index.html",
        {"request": request, "stages": STAGES, "base_url": settings.base_url},
    )


@app.get("/api/companies")
def api_companies():
    try:
        company_store = CompanyStore.from_file(settings.companies_file)
        return {"companies": company_store.list_names()}
    except FileNotFoundError as exc:
        return JSONResponse({"companies": [], "error": str(exc)}, status_code=200)


@app.post("/api/runs")
def api_start_run(req: RunRequest):
    company = req.company.strip()
    if not company:
        raise HTTPException(status_code=400, detail="company is required")

    run_id = _new_run_id(company)
    store.create(run_id, company)

    def worker_with_result():
        result = run_map_job(
            company,
            settings,
            progress_cb=store.add_event,
            dry_run=req.dry_run,
            run_id=run_id,
            session_sink=lambda s: store.set_session(run_id, s),
        )
        store.finish(run_id, result)

    threading.Thread(target=worker_with_result, daemon=True).start()
    return {"run_id": run_id}


@app.get("/api/runs/{run_id}")
def api_run_snapshot(run_id: str):
    record = store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail="unknown run")
    return {
        "run_id": run_id,
        "done": record.done,
        "events": [e.to_dict() for e in record.events],
        "result": record.result.to_dict() if record.result else None,
    }


@app.get("/api/runs/{run_id}/events")
async def api_run_events(run_id: str):
    if store.get(run_id) is None:
        raise HTTPException(status_code=404, detail="unknown run")

    async def event_gen():
        sent = 0
        while True:
            record = store.get(run_id)
            if record is None:
                yield {"event": "error", "data": json.dumps({"message": "unknown run"})}
                return
            while sent < len(record.events):
                event = record.events[sent]
                sent += 1
                yield {"event": "progress", "data": json.dumps(event.to_dict())}
            if record.done:
                result = record.result.to_dict() if record.result else {}
                yield {"event": "result", "data": json.dumps(result)}
                return
            await asyncio.sleep(0.25)

    return EventSourceResponse(event_gen())


@app.post("/api/runs/{run_id}/close")
def api_close_browser(run_id: str):
    closed = store.close_session(run_id)
    return {"closed": closed}


@app.get("/outputs/{run_id}/{filename}")
def api_output_file(run_id: str, filename: str):
    base = settings.outputs_dir.resolve()
    target = (base / run_id / filename).resolve()
    # Path-traversal guard: target must stay inside the outputs dir.
    if base not in target.parents or not target.is_file():
        raise HTTPException(status_code=404, detail="not found")
    return FileResponse(str(target))
