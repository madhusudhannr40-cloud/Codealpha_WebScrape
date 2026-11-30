import json
from typing import List, Optional
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

from .database import (
    ExtractedRecordModel,
    ProjectModel,
    ScrapeJobModel,
    SessionLocal,
    TargetUrlModel,
    init_db,
)
from .data_cleaner import clean_dataframe
from .dataset_generator import build_custom_dataset
from .exporter import export_to_csv_bytes, export_to_excel_bytes, export_to_json_bytes
from .scraper_engine import scrape_url_with_bs4, validate_public_url

app = FastAPI(title="WebScrape Python Backend", version="1.0.0")


@app.on_event("startup")
def on_startup():
    init_db()


class CreateProjectRequest(BaseModel):
    name: str
    description: str = ""
    base_url: str
    engine: str = "beautifulsoup"
    selected_fields: List[str] = ["headings", "paragraphs", "links", "tables", "images", "metadata"]
    respect_robots: bool = True


class ExportRequest(BaseModel):
    project_id: int
    format: str = "csv"
    selected_columns: Optional[List[str]] = None


@app.get("/api/health")
def health():
    return {"ok": True, "backend": "fastapi"}


@app.post("/api/projects")
def create_project(payload: CreateProjectRequest):
    valid, result = validate_public_url(payload.base_url)
    if not valid:
        raise HTTPException(status_code=400, detail=result)

    db = SessionLocal()
    try:
        proj = ProjectModel(
            name=payload.name,
            description=payload.description,
            base_url=result,
            engine=payload.engine,
            respect_robots=payload.respect_robots,
            selected_fields=json.dumps(payload.selected_fields),
        )
        db.add(proj)
        db.commit()
        db.refresh(proj)
        db.add(TargetUrlModel(project_id=proj.id, url=result))
        db.commit()
        return {"id": proj.id, "name": proj.name, "base_url": proj.base_url}
    finally:
        db.close()


@app.post("/api/scrape/{project_id}")
def run_scrape(project_id: int):
    db = SessionLocal()
    try:
        proj = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
        if not proj:
            raise HTTPException(status_code=404, detail="Project not found")

        job = ScrapeJobModel(project_id=proj.id, engine=proj.engine, status="running")
        db.add(job)
        db.commit()
        db.refresh(job)

        fields = json.loads(proj.selected_fields)
        urls = [u.url for u in proj.urls] or [proj.base_url]
        total_records = 0

        for url in urls:
            res = scrape_url_with_bs4(url, fields, respect_robots=proj.respect_robots)
            if res.get("error"):
                job.urls_failed += 1
                continue
            job.urls_processed += 1
            for rec in res["records"]:
                db.add(
                    ExtractedRecordModel(
                        project_id=proj.id,
                        job_id=job.id,
                        source_url=res["url"],
                        record_type=rec["record_type"],
                        data_json=json.dumps(rec["data"]),
                    )
                )
                total_records += 1

        job.records_collected = total_records
        job.status = "completed"
        db.commit()
        return {"job_id": job.id, "records_collected": total_records}
    finally:
        db.close()


@app.post("/api/clean/{project_id}")
def clean_project(project_id: int):
    db = SessionLocal()
    try:
        rows = (
            db.query(ExtractedRecordModel)
            .filter(ExtractedRecordModel.project_id == project_id)
            .all()
        )
        raw_dicts = [json.loads(r.data_json) for r in rows]
        result = clean_dataframe(raw_dicts)
        return {
            "before_count": result["before_count"],
            "after_count": result["after_count"],
            "duplicates_removed": result["duplicates_removed"],
        }
    finally:
        db.close()


@app.post("/api/export")
def export_dataset(payload: ExportRequest):
    db = SessionLocal()
    try:
        rows = (
            db.query(ExtractedRecordModel)
            .filter(ExtractedRecordModel.project_id == payload.project_id)
            .all()
        )
        dicts = [json.loads(r.data_json) for r in rows]
        processed = build_custom_dataset(dicts, selected_columns=payload.selected_columns)
        fmt = payload.format.lower()
        if fmt == "xlsx":
            content = export_to_excel_bytes(processed)
            media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            ext = "xlsx"
        elif fmt == "json":
            content = export_to_json_bytes(processed)
            media_type = "application/json"
            ext = "json"
        else:
            content = export_to_csv_bytes(processed)
            media_type = "text/csv"
            ext = "csv"

        return Response(
            content=content,
            media_type=media_type,
            headers={"Content-Disposition": f'attachment; filename="dataset_{payload.project_id}.{ext}"'},
        )
    finally:
        db.close()
