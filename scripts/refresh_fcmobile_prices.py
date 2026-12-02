#!/usr/bin/env python3
"""Refresh every tradeable FC Mobile card price from the official listing.

The unfiltered PlayerSearchList response contains all 16 enhancement prices, so
this uses one request per ten cards instead of one PlayerClass request per pid.
Raw pages are resumable and the verified result is staged into MariaDB in one
transaction. Cookies and verification tokens are never persisted.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from collect_fcmobile import (
    CollectorOptions,
    SquadMakerClient,
    all_page_path,
    atomic_write_json,
    collect_all,
)

MINIMUM_OVR = 130


@dataclass(frozen=True)
class PriceRow:
    cid: int
    level: int
    price: int
    observed_at: str


def sql_rows(output_dir: Path, page_count: int):
    for page in range(1, page_count + 1):
        path = all_page_path(output_dir, page)
        observed_at = datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).strftime(
            "%Y-%m-%d %H:%M:%S"
        )
        with path.open(encoding="utf-8") as source:
            response = json.load(source)
        players = response.get("ResultData", {}).get("PlayerList", [])
        for player in players:
            if int(player.get("noTrade") or 0) != 0:
                continue
            if int(player.get("ovr") or 0) < MINIMUM_OVR:
                continue
            cid = int(player["cid"])
            for level in range(16):
                yield PriceRow(cid, level, int(player.get(f"n8Price{level}") or 0), observed_at)


def write_import_sql(path: Path, rows, batch_size: int = 5_000) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    count = 0
    batch: list[PriceRow] = []
    with path.open("w", encoding="utf-8") as output:
        output.write("SET NAMES utf8mb4;\nSTART TRANSACTION;\n")
        output.write(
            "CREATE TEMPORARY TABLE price_refresh_stage ("
            "cid BIGINT NOT NULL, enhancement_level TINYINT NOT NULL, "
            "price BIGINT NOT NULL, observed_at DATETIME NOT NULL, "
            "PRIMARY KEY (cid, enhancement_level)) ENGINE=InnoDB;\n"
        )

        def flush() -> None:
            nonlocal count
            if not batch:
                return
            output.write(
                "INSERT INTO price_refresh_stage "
                "(cid, enhancement_level, price, observed_at) VALUES\n"
            )
            output.write(",\n".join(
                f"({row.cid},{row.level},{row.price},'{row.observed_at}')" for row in batch
            ))
            output.write(";\n")
            count += len(batch)
            batch.clear()

        for row in rows:
            batch.append(row)
            if len(batch) >= batch_size:
                flush()
        flush()

        output.write("""
INSERT INTO card_price_history (cid, enhancement_level, price, observed_at)
SELECT stage.cid, stage.enhancement_level, stage.price, stage.observed_at
  FROM price_refresh_stage stage
  JOIN players player ON player.cid = stage.cid
  JOIN card_prices_current current_price
    ON current_price.cid = stage.cid
   AND current_price.enhancement_level = stage.enhancement_level
 WHERE player.is_active = TRUE
   AND player.is_tradeable = TRUE
   AND player.overall_rating >= 130
   AND current_price.price <> stage.price
   AND current_price.observed_at <= stage.observed_at;

INSERT INTO card_prices_current (
    cid, enhancement_level, price, observed_at, changed_at
)
SELECT stage.cid, stage.enhancement_level, stage.price,
       stage.observed_at, stage.observed_at
  FROM price_refresh_stage stage
  JOIN players player ON player.cid = stage.cid
 WHERE player.is_active = TRUE
   AND player.is_tradeable = TRUE
   AND player.overall_rating >= 130
ON DUPLICATE KEY UPDATE
    changed_at = IF(
        card_prices_current.observed_at <= VALUES(observed_at)
        AND card_prices_current.price <> VALUES(price),
        VALUES(changed_at), card_prices_current.changed_at),
    price = IF(
        card_prices_current.observed_at <= VALUES(observed_at),
        VALUES(price), card_prices_current.price),
    observed_at = GREATEST(card_prices_current.observed_at, VALUES(observed_at));

UPDATE players player
JOIN (
    SELECT stage.cid,
           MAX(stage.observed_at) AS observed_at,
           JSON_OBJECTAGG(CONCAT('n8Price', stage.enhancement_level), stage.price) AS prices
      FROM price_refresh_stage stage
      JOIN players active_player ON active_player.cid = stage.cid
     WHERE active_player.is_active = TRUE
       AND active_player.is_tradeable = TRUE
       AND active_player.overall_rating >= 130
     GROUP BY stage.cid
) refreshed ON refreshed.cid = player.cid
   SET player.prices_data = refreshed.prices,
       player.price_checked_at = refreshed.observed_at
 WHERE player.price_checked_at IS NULL
    OR player.price_checked_at <= refreshed.observed_at;

SELECT COUNT(DISTINCT stage.cid) AS refreshed_cards,
       COUNT(*) AS refreshed_price_levels
  FROM price_refresh_stage stage
  JOIN players player ON player.cid = stage.cid
 WHERE player.is_active = TRUE
   AND player.is_tradeable = TRUE
   AND player.overall_rating >= 130;
COMMIT;
""")
    return count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=1, choices=(1, 2, 4))
    parser.add_argument("--delay-seconds", type=float, default=0.3)
    parser.add_argument("--timeout-seconds", type=float, default=15)
    parser.add_argument("--retries", type=int, default=4)
    args = parser.parse_args()

    scope_path = args.output_dir / "scope.json"
    expected_scope = {"tradeableOnly": True, "minimumOverallRating": MINIMUM_OVR}
    if scope_path.exists():
        with scope_path.open(encoding="utf-8") as source:
            if json.load(source) != expected_scope:
                raise RuntimeError("output directory belongs to a different collection scope")
    elif (args.output_dir / "raw" / "all").exists():
        raise RuntimeError(
            "output directory contains legacy unfiltered pages; use a new output directory"
        )

    options = CollectorOptions(
        output_dir=args.output_dir,
        delay_seconds=max(0.05, args.delay_seconds),
        timeout_seconds=args.timeout_seconds,
        retries=args.retries,
        requested_classes=frozenset(),
        max_pages=None,
        workers=args.workers,
        tradeable_only=True,
        minimum_overall_rating=MINIMUM_OVR,
    )
    options.output_dir.mkdir(parents=True, exist_ok=True)
    atomic_write_json(scope_path, expected_scope)
    client = SquadMakerClient(options.timeout_seconds, options.retries)
    print("initializing anonymous SquadMaker session", flush=True)
    init_response = client.initialize()
    atomic_write_json(options.output_dir / "raw" / "init.json", init_response)

    summary, _ = collect_all(client, options)
    if not summary["complete"]:
        raise RuntimeError(f"full listing was incomplete: {summary}")
    atomic_write_json(options.output_dir / "price-refresh-manifest.json", summary)
    print(
        f"verified {summary['uniqueCidCount']:,} cards across "
        f"{summary['pagesCollected']:,} pages",
        flush=True,
    )

    sql_path = options.output_dir / "prices-refresh.sql"
    row_count = write_import_sql(
        sql_path, sql_rows(options.output_dir, summary["pagesCollected"])
    )
    print(f"staged {row_count:,} tradeable price rows", flush=True)
    with sql_path.open("rb") as sql_input:
        subprocess.run(
            [
                "docker", "compose", "exec", "-T", "mariadb", "mariadb",
                "-ufimobook", "-pfimobook-local", "fimobook",
            ],
            stdin=sql_input,
            check=True,
        )
    print("price refresh import complete", flush=True)


if __name__ == "__main__":
    main()
