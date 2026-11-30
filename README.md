# WebScrape — Intelligent Data Extraction & Dataset Generator

A full-stack web scraping, structured HTML extraction, data cleaning, custom dataset generation, and analytics platform.

## Features

- **11-Page Responsive Dashboard**: Overview KPIs, Project Setup, URL Manager, Data Extraction Workbench, Data Preview, Data Cleaning Studio, Custom Dataset Generator, Export Center, Scraping History, Analytics & Reports, and Settings / Profile (Light & Dark modes).
- **Dual Extraction Engines**:
  - **HTML Parser** (`cheerio` in runtime / `BeautifulSoup4` + `Requests` in Python backend) for targeted page lists.
  - **Recursive Crawler** (same-domain BFS crawler / `Scrapy` spider in Python backend) with depth & page caps.
- **Security & Ethical Compliance**:
  - Strict SSRF validation blocking `localhost`, RFC1918 private IPs, link-local cloud metadata (`169.254.169.254`), non-HTTP(S) schemes, and DNS-rebinding targets.
  - Automatic `robots.txt` parsing and disallow enforcement.
  - Polite request rate limiting and configurable timeouts.
- **Data Cleaning & Custom Dataset Generator**:
  - Deduplication, missing-value imputation (default value or column mode) or row dropping, whitespace/HTML cleanup, URL/email validation, case normalization.
  - Multi-project dataset merging, column selection & renaming, multi-rule filtering, sorting, and live search.
- **Real File Exports**:
  - Download datasets in **CSV** (UTF-8 BOM), **Excel (.xlsx)** (`xlsx` / `OpenPyXL`), and **JSON**.

---

## Quick Start (Full-Stack Web App — Port 3000)

The live web application runs on Node.js + Express + SQLite + React + Vite:

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. Data is persisted automatically in `data/webscrape.db`.

---

## Python Backend Setup (`python_backend/`)

A complete modular Python backend (FastAPI + BeautifulSoup4 + Requests + Scrapy + Pandas + OpenPyXL + SQLAlchemy) is also included in `python_backend/`.

### 1. Create a Virtual Environment & Install Dependencies

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Configure Database (SQLite Default or PostgreSQL)

By default, SQLAlchemy connects to `sqlite:///./data/webscrape_python.db`.
To switch to PostgreSQL, export `DATABASE_URL`:

```bash
export DATABASE_URL="postgresql+psycopg2://user:password@localhost:5432/webscrape_db"
```

### 3. Run the FastAPI Backend

```bash
uvicorn python_backend.app:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Sample Public Dataset

Test datasets are included in `python_backend/sample_dataset.csv` and `python_backend/sample_dataset.json`, and downloadable directly from `/api/sample-dataset/csv`, `/api/sample-dataset/xlsx`, and `/api/sample-dataset/json`.
