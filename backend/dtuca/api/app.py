from fastapi import FastAPI, Response, status

app = FastAPI(title="DTU Compass")


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/readyz")
async def readyz(response: Response) -> dict[str, bool | str | None]:
    # Not ready until a later phase loads the catalogue snapshot.
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"ready": False, "release_id": None}
