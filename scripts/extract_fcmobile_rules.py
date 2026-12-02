#!/usr/bin/env python3
"""Extract official training, position and skill-boost rules from the SquadMaker bundle.

The official frontend ships these tables as JSON literals. Keeping the compact
catalog in the backend resource directory makes player detail calculation
deterministic while this script documents a reproducible refresh path.
"""

from __future__ import annotations

import argparse
import json
import re
import urllib.request
from collections import defaultdict
from pathlib import Path

from collect_fcmobile_assets import USER_AGENT, discover_frontend_sources


STAT_KEYS = {
    "ACC", "AGG", "AGI", "AWR", "BAC", "BAL", "CRO", "CUR", "DRI", "FIN",
    "FRK", "GKD", "GKK", "GKP", "HAN", "HEA", "JMP", "LPA", "LSA", "MRK",
    "PEN", "POS", "REA", "REF", "SHO", "SLT", "SPA", "SPD", "STA", "STR",
    "STT", "VIS", "VOL",
}
ASSET_ROOT = "https://fco.vod.nexoncdn.co.kr/jade_assets/skill"
TRAINING_ICON_ROOT = "https://fco.vod.nexoncdn.co.kr/jade_assets/ui/element/playercard/TrainingIcon"


def fetch(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read().decode("utf-8")


def extract_json_literal(bundle: str, prefix: str, suffix: str) -> list[dict]:
    start = bundle.find(prefix)
    if start < 0:
        raise RuntimeError(f"Official rule prefix not found: {prefix}")
    start += len(prefix)
    end = bundle.find(suffix, start)
    if end < 0:
        raise RuntimeError(f"Official rule suffix not found: {suffix}")
    return json.loads(bundle[start:end + 1])


def skill_catalog(bundle: str) -> list[dict]:
    rows = extract_json_literal(bundle, "Ol=JSON.parse('", "]'),Q0=")
    icons = {
        skill_id: icon
        for skill_id, icon in re.findall(
            r'\{"skillid":(\d+),"icon":"([A-Za-z0-9_]+)"\}', bundle
        )
    }
    grouped: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        grouped[str(row["ID"])].append(row)

    result = []
    for skill_id, levels in sorted(grouped.items(), key=lambda item: int(item[0])):
        levels.sort(key=lambda row: int(row.get("Level", 0)))
        category_name = str(levels[0].get("분류", ""))
        category = "LEGACY" if category_name == "NF 이전" else "ULTIMATE" if category_name == "NF(얼티밋)" else "BASE"
        icon = icons.get(skill_id)
        result.append({
            "category": category,
            "iconUrl": f"{ASSET_ROOT}/{icon}.png" if icon else None,
            "id": skill_id,
            "levels": [
                {
                    "level": int(level.get("Level", 0)),
                    "stats": {
                        key: int(value)
                        for key, value in level.items()
                        if key in STAT_KEYS and int(value or 0) != 0
                    },
                    "unlocksPotentialPosition": bool(level.get("GrowthPotentialPositionSlots")),
                }
                for level in levels
                if int(level.get("Level", 0)) > 0
            ],
            "name": str(levels[0].get("Name", skill_id)),
        })
    return result


def skill_styles(bundle: str) -> dict[str, list[dict]]:
    rows = extract_json_literal(bundle, "bi=JSON.parse('", "]'),go=")
    result: dict[str, list[dict]] = {}
    for row in rows:
        slots = []
        for index in range(1, 7):
            skill_id = row.get(f"SkillID{index}")
            if not skill_id:
                continue
            slot = {"id": str(skill_id)}
            unlock = row.get(f"SkillID{index}_unlock")
            if isinstance(unlock, dict) and unlock.get("id"):
                slot["prerequisite"] = {
                    "id": str(unlock["id"]),
                    "level": int(unlock.get("level", 0)),
                }
            slots.append(slot)
        result[str(row["StyledId"])] = slots
    return result


def attachable_play_styles(bundle: str) -> list[dict]:
    rows = extract_json_literal(bundle, "Q0=JSON.parse('", "]'),dr=")
    return [
        {
            "category": row.get("category"),
            "icon": row.get("icon"),
            "id": row.get("idStr"),
            "name": row.get("korname"),
        }
        for row in rows
        if int(row.get("level", 0)) <= 1 and row.get("gubun") != "고유"
    ]


def training_catalog(bundle: str) -> list[dict]:
    rows = extract_json_literal(bundle, "yS=JSON.parse('", "]')")
    return [
        {
            "iconUrl": f"{TRAINING_ICON_ROOT}/{int(row['Level'])}.png",
            "level": int(row["Level"]),
            "position": str(row["BornPosition"]),
            "stats": {
                key: int(value)
                for key, value in row.items()
                if key in STAT_KEYS and int(value or 0) != 0
            },
        }
        for row in rows
        if 1 <= int(row.get("Level", 0)) <= 10
    ]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("backend/src/main/resources/data/skill-boosts.json"),
    )
    args = parser.parse_args()
    _, bundle_url, _ = discover_frontend_sources()
    bundle = fetch(bundle_url)
    result = {
        "bundleUrl": bundle_url,
        "skills": skill_catalog(bundle),
        "styles": skill_styles(bundle),
        "attachablePlayStyles": attachable_play_styles(bundle),
        "training": training_catalog(bundle),
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(
        f"wrote {len(result['skills'])} skill and "
        f"{len(result['training'])} training definitions to {args.output}"
    )


if __name__ == "__main__":
    main()
