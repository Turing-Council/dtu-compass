import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response, status

from dtuca.catalogue.snapshot import SnapshotHolder


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    holder = SnapshotHolder.from_env() if os.environ.get("DATABASE_URL") else None
    app.state.snapshots = holder
    if holder:
        await holder.start()  # loads in the background; /readyz is 503 until it has
    yield
    if holder:
        await holder.stop()


app = FastAPI(title="DTU Compass", lifespan=lifespan)
app.state.snapshots = None


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/readyz")
async def readyz(request: Request, response: Response) -> dict[str, object]:
    holder: SnapshotHolder | None = request.app.state.snapshots
    snap = holder.snapshot if holder else None
    if snap is None:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {"ready": False, "release_id": None}
    return {
        "ready": True,
        "release_id": snap.release_id,
        "data_as_of": snap.data_as_of.model_dump(mode="json"),
    }
