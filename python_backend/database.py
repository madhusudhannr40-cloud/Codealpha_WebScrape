import os
from datetime import datetime
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./data/webscrape_python.db")

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class ProjectModel(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    base_url = Column(Text, nullable=False)
    engine = Column(String(50), default="beautifulsoup")
    max_depth = Column(Integer, default=1)
    max_pages = Column(Integer, default=5)
    rate_limit_ms = Column(Integer, default=750)
    respect_robots = Column(Boolean, default=True)
    selected_fields = Column(Text, default='["headings","paragraphs","links","tables","images","metadata"]')
    status = Column(String(50), default="idle")
    created_at = Column(DateTime, default=datetime.utcnow)

    urls = relationship("TargetUrlModel", back_populates="project", cascade="all, delete-orphan")
    records = relationship("ExtractedRecordModel", back_populates="project", cascade="all, delete-orphan")


class TargetUrlModel(Base):
    __tablename__ = "target_urls"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    url = Column(Text, nullable=False)
    status = Column(String(50), default="pending")
    http_status = Column(Integer, nullable=True)
    robots_allowed = Column(Boolean, default=True)
    records_count = Column(Integer, default=0)
    error_message = Column(Text, nullable=True)

    project = relationship("ProjectModel", back_populates="urls")


class ScrapeJobModel(Base):
    __tablename__ = "scrape_jobs"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    engine = Column(String(50), nullable=False)
    status = Column(String(50), default="running")
    urls_processed = Column(Integer, default=0)
    urls_failed = Column(Integer, default=0)
    records_collected = Column(Integer, default=0)
    started_at = Column(DateTime, default=datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)


class ExtractedRecordModel(Base):
    __tablename__ = "extracted_records"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    job_id = Column(Integer, ForeignKey("scrape_jobs.id", ondelete="CASCADE"), nullable=False)
    source_url = Column(Text, nullable=False)
    record_type = Column(String(50), nullable=False)
    data_json = Column(Text, nullable=False)
    is_cleaned = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("ProjectModel", back_populates="records")


def init_db():
    os.makedirs("data", exist_ok=True)
    Base.metadata.create_all(bind=engine)
