#!/usr/bin/env python3
"""Capture the public Prime exchange eligibility table as a reproducible snapshot."""

from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import re
import urllib.request
from pathlib import Path

SOURCE_URL = "https://fcbook.info/prime-exchange"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=SOURCE_URL)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()

    request = urllib.request.Request(args.url, headers={"User-Agent": "Efmobook rule collector/1.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        page = response.read().decode("utf-8")

    match = re.search(
        r'<script[^>]+id=["\']primeExchangeData["\'][^>]*>(.*?)</script>',
        page,
        re.DOTALL,
    )
    if not match:
        raise RuntimeError("primeExchangeData JSON을 찾지 못했습니다.")

    raw_rows = json.loads(html.unescape(match.group(1)))
    rules = {
        (int(row["cid"]), int(row["enhance_level"])): {
            "cid": int(row["cid"]),
            "enhancementLevel": int(row["enhance_level"]),
            "group": str(row["group"]),
            "tokenCount": int(row["token_count"]),
            "playerClass": str(row.get("player_class", "")),
        }
        for row in raw_rows
    }
    payload = {
        "source": args.url,
        "collectedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "rules": sorted(rules.values(), key=lambda row: (row["enhancementLevel"], row["group"], row["cid"])),
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"saved {len(payload['rules'])} unique rules to {args.output}")


if __name__ == "__main__":
    main()
