import ipaddress
import socket
from typing import Any, Dict, List, Tuple
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import requests
from bs4 import BeautifulSoup

DEFAULT_USER_AGENT = "WebScrapeBot/1.0 (+https://webscrape.local/ethical-crawler)"


def validate_public_url(raw_url: str) -> Tuple[bool, str]:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme not in ("http", "https"):
        return False, f"Unsafe URL scheme '{parsed.scheme}'. Only http and https are allowed."
    if not parsed.hostname:
        return False, "Missing hostname in URL."
    if parsed.username or parsed.password:
        return False, "Credentials in URL are not permitted."

    hostname = parsed.hostname.lower()
    if hostname in ("localhost", "127.0.0.1", "::1", "169.254.169.254") or hostname.endswith(".local"):
        return False, f"Blocked internal/local hostname '{hostname}'."

    try:
        infos = socket.getaddrinfo(hostname, None)
        for info in infos:
            ip_str = info[4][0]
            ip_obj = ipaddress.ip_address(ip_str)
            if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved:
                return False, f"Host '{hostname}' resolved to restricted IP {ip_str}."
    except socket.gaierror as exc:
        return False, f"DNS resolution failed for '{hostname}': {exc}"

    return True, parsed.geturl()


def check_robots_txt(url: str, user_agent: str = DEFAULT_USER_AGENT) -> bool:
    parsed = urlparse(url)
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    rp = RobotFileParser()
    try:
        resp = requests.get(robots_url, headers={"User-Agent": user_agent}, timeout=5)
        if resp.status_code == 200:
            rp.parse(resp.text.splitlines())
            return rp.can_fetch(user_agent, url)
    except requests.RequestException:
        return True
    return True


def scrape_url_with_bs4(
    url: str,
    selected_fields: List[str],
    respect_robots: bool = True,
    timeout: int = 12,
    user_agent: str = DEFAULT_USER_AGENT,
) -> Dict[str, Any]:
    valid, result_or_err = validate_public_url(url)
    if not valid:
        return {"url": url, "error": result_or_err, "records": [], "http_status": 0}

    normalized_url = result_or_err
    if respect_robots and not check_robots_txt(normalized_url, user_agent):
        return {
            "url": normalized_url,
            "error": "Blocked by robots.txt",
            "records": [],
            "http_status": 403,
        }

    resp = requests.get(
        normalized_url,
        headers={"User-Agent": user_agent},
        timeout=timeout,
    )
    resp.raise_for_status()

    soup = BeautifulSoup(resp.text, "html.parser")
    records: List[Dict[str, Any]] = []
    fields = set(selected_fields)

    if "metadata" in fields:
        title = soup.title.string.strip() if soup.title and soup.title.string else None
        desc_tag = soup.find("meta", attrs={"name": "description"})
        records.append({
            "record_type": "metadata",
            "data": {
                "source_url": resp.url,
                "title": title,
                "description": desc_tag.get("content", "").strip() if desc_tag else None,
            },
        })

    if "headings" in fields:
        for idx, h in enumerate(soup.find_all(["h1", "h2", "h3", "h4", "h5", "h6"]), start=1):
            text = " ".join(h.get_text().split())
            if text:
                records.append({
                    "record_type": "heading",
                    "data": {
                        "source_url": resp.url,
                        "heading_level": h.name.upper(),
                        "heading_text": text,
                        "position": idx,
                    },
                })

    if "paragraphs" in fields:
        for idx, p in enumerate(soup.find_all("p"), start=1):
            text = " ".join(p.get_text().split())
            if len(text) >= 15:
                records.append({
                    "record_type": "paragraph",
                    "data": {
                        "source_url": resp.url,
                        "paragraph_index": idx,
                        "text_content": text[:1500],
                        "word_count": len(text.split()),
                    },
                })

    if "links" in fields:
        for a in soup.find_all("a", href=True):
            href = urljoin(resp.url, a["href"])
            if href.startswith(("http://", "https://")):
                records.append({
                    "record_type": "link",
                    "data": {
                        "source_url": resp.url,
                        "anchor_text": " ".join(a.get_text().split()) or None,
                        "target_url": href,
                    },
                })

    if "tables" in fields:
        for t_idx, table in enumerate(soup.find_all("table"), start=1):
            headers = [th.get_text(strip=True) for th in table.find_all("th")]
            for r_idx, tr in enumerate(table.find_all("tr"), start=1):
                cells = [td.get_text(" ", strip=True) for td in tr.find_all("td")]
                if not cells:
                    continue
                row_data: Dict[str, Any] = {
                    "source_url": resp.url,
                    "table_index": t_idx,
                    "row_index": r_idx,
                }
                for c_idx, val in enumerate(cells):
                    col_name = headers[c_idx] if c_idx < len(headers) and headers[c_idx] else f"column_{c_idx + 1}"
                    row_data[col_name] = val or None
                records.append({"record_type": "table_row", "data": row_data})

    if "images" in fields:
        for img in soup.find_all("img"):
            src = img.get("src") or img.get("data-src")
            if src:
                records.append({
                    "record_type": "image",
                    "data": {
                        "source_url": resp.url,
                        "image_url": urljoin(resp.url, src),
                        "alt_text": img.get("alt", "").strip() or None,
                    },
                })

    return {"url": resp.url, "http_status": resp.status_code, "records": records}
