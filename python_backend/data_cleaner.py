import re
from typing import Any, Dict, List
import pandas as pd


def clean_dataframe(
    records: List[Dict[str, Any]],
    trim_whitespace: bool = True,
    strip_html: bool = True,
    remove_duplicates: bool = True,
    missing_strategy: str = "fill_default",
    fill_value: str = "N/A",
) -> Dict[str, Any]:
    if not records:
        return {"before_count": 0, "after_count": 0, "records": [], "duplicates_removed": 0}

    df = pd.DataFrame(records)
    before_count = len(df)

    for col in df.select_dtypes(include=["object"]).columns:
        if strip_html:
            df[col] = df[col].apply(
                lambda x: re.sub(r"<[^>]*>", " ", x) if isinstance(x, str) else x
            )
        if trim_whitespace:
            df[col] = df[col].apply(
                lambda x: " ".join(x.split()).strip() if isinstance(x, str) else x
            )
        df[col] = df[col].replace("", pd.NA)

    duplicates_removed = 0
    if remove_duplicates:
        after_dedup = df.drop_duplicates()
        duplicates_removed = len(df) - len(after_dedup)
        df = after_dedup

    if missing_strategy == "drop_rows":
        df = df.dropna()
    elif missing_strategy == "fill_default":
        df = df.fillna(fill_value)
    elif missing_strategy == "fill_mode":
        for col in df.columns:
            mode_series = df[col].mode()
            fallback = mode_series.iloc[0] if not mode_series.empty else fill_value
            df[col] = df[col].fillna(fallback)

    cleaned_records = df.where(pd.notnull(df), None).to_dict(orient="records")
    return {
        "before_count": before_count,
        "after_count": len(cleaned_records),
        "duplicates_removed": duplicates_removed,
        "records": cleaned_records,
    }
