import io
import json
from typing import Any, Dict, List
import pandas as pd


def export_to_csv_bytes(rows: List[Dict[str, Any]]) -> bytes:
    df = pd.DataFrame(rows)
    return df.to_csv(index=False).encode("utf-8-sig")


def export_to_excel_bytes(rows: List[Dict[str, Any]], sheet_name: str = "Dataset") -> bytes:
    df = pd.DataFrame(rows)
    buffer = io.BytesIO()
    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        df.to_excel(writer, index=False, sheet_name=sheet_name[:31])
    buffer.seek(0)
    return buffer.getvalue()


def export_to_json_bytes(rows: List[Dict[str, Any]]) -> bytes:
    return json.dumps(rows, indent=2, default=str).encode("utf-8")
