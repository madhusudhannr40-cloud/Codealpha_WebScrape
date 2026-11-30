from typing import Any, Dict, List, Optional
import pandas as pd


def build_custom_dataset(
    records: List[Dict[str, Any]],
    selected_columns: Optional[List[str]] = None,
    rename_map: Optional[Dict[str, str]] = None,
    filters: Optional[List[Dict[str, str]]] = None,
    sort_by: Optional[str] = None,
    sort_desc: bool = False,
    search_query: Optional[str] = None,
) -> List[Dict[str, Any]]:
    if not records:
        return []

    df = pd.DataFrame(records)

    if filters:
        for f in filters:
            col = f.get("field")
            op = f.get("operator", "contains")
            val = f.get("value", "")
            if col not in df.columns:
                continue
            series_str = df[col].fillna("").astype(str)
            if op == "contains":
                df = df[series_str.str.contains(val, case=False, na=False)]
            elif op == "equals":
                df = df[series_str.str.lower() == val.lower()]
            elif op == "not_empty":
                df = df[series_str.str.strip() != ""]

    if search_query:
        mask = df.apply(
            lambda row: row.astype(str).str.contains(search_query, case=False, na=False).any(),
            axis=1,
        )
        df = df[mask]

    if sort_by and sort_by in df.columns:
        df = df.sort_values(by=sort_by, ascending=not sort_desc, na_position="last")

    if selected_columns:
        valid_cols = [c for c in selected_columns if c in df.columns]
        if valid_cols:
            df = df[valid_cols]

    if rename_map:
        df = df.rename(columns=rename_map)

    return df.where(pd.notnull(df), None).to_dict(orient="records")
