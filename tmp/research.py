"""One optional Olostep search before a rehearsal."""

import json
from http.client import HTTPException, HTTPSConnection
from urllib.parse import urlsplit


def _text(value, limit):
    return " ".join(value.split())[:limit] if isinstance(value, str) else ""


def _sources(result):
    # Olostep returns result.links even with zero_data_retention enabled.
    links = result.get("links") if isinstance(result, dict) else None
    if not isinstance(links, list):
        raise RuntimeError("Olostep returned an unexpected response. You can continue without research.")
    sources, seen = [], set()
    for link in links:
        if not isinstance(link, dict):
            continue
        url = link.get("url")
        if not isinstance(url, str) or len(url) > 2048 or "\\" in url or any(c.isspace() or not c.isprintable() for c in url):
            continue
        try:
            parts = urlsplit(url)
            if parts.scheme not in ("http", "https") or not parts.hostname or parts.username is not None:
                continue
            if parts.port == 0:
                continue
        except ValueError:
            continue
        description = _text(link.get("description"), 270)
        canonical = parts._replace(fragment="").geturl().rstrip("/")
        if not description or canonical in seen:
            continue
        seen.add(canonical)
        sources.append({"url": url, "title": _text(link.get("title"), 100), "description": description})
        if len(sources) == 3:
            break
    return sources


def search(query, api_key):
    query = query.strip() if isinstance(query, str) else ""
    if not query or len(query) > 240 or not query.isprintable():
        raise ValueError("Enter a public topic of up to 240 characters.")
    if not api_key or len(api_key) > 1024 or not all("!" <= c <= "~" for c in api_key):
        raise ValueError("Enter a valid Olostep API key.")
    # A fixed HTTPS connection never follows redirects with the credential.
    conn = HTTPSConnection("api.olostep.com", timeout=12)
    try:
        conn.request("POST", "/v1/searches",
                     json.dumps({"query": query, "limit": 3, "zero_data_retention": True}),
                     {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status in (401, 403):
            raise RuntimeError("Olostep rejected the API key. Check your key and try again.")
        if response.status == 402:
            raise RuntimeError("Olostep credits are unavailable. Check your balance.")
        if response.status == 429:
            raise RuntimeError("Olostep is busy. Try again later.")
        if not 200 <= response.status < 300:
            raise RuntimeError("Olostep could not complete this search.")
        limit = 512 * 1024
        raw = response.read(limit + 1)
        if len(raw) > limit:
            raise RuntimeError("The search response is too large. Try a narrower topic.")
        data = json.loads(raw)
    except (OSError, HTTPException, ValueError, RecursionError):
        raise RuntimeError("Could not read the search results. Check your connection or continue without research.") from None
    finally:
        conn.close()
    if not isinstance(data, dict):
        raise RuntimeError("Olostep returned an invalid response.")
    sources = _sources(data.get("result"))
    credits = data.get("credits_consumed", data["result"].get("credits_consumed"))
    return {"sources": sources, "credits": credits if type(credits) is int and credits >= 0 else None}
