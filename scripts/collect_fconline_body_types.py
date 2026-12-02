#!/usr/bin/env python3
"""Collect a small, verifiable FC Online body-type mapping for FC Mobile players.

The FC Online ``spid`` is card/season-specific and is not the FC Mobile ``pid``.
This collector therefore matches people by Korean name, then verifies the official
birth date and physical measurements before emitting a proposed mapping. It never
writes to MariaDB.

Official metadata and PlayerAbility HTML are cached under ``data/fconline`` so a
rerun does not repeat successful upstream requests.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import html
import http.cookiejar
import json
import random
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable


META_BASE_URL = "https://open.api.nexon.com/static/fconline/meta"
PLAYER_INFO_URL = "https://fconline.nexon.com/DataCenter/PlayerInfo"
PLAYER_ABILITY_URL = "https://fconline.nexon.com/datacenter/PlayerAbility"
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151 Safari/537.36"
)

# A deliberately mixed trial: current players, icons and two Korean players whose
# expected unique/non-unique distinction is useful for checking the source.
DEFAULT_SAMPLE_NAMES = (
    "손흥민",
    "루드 굴리트",
    "호나우두",
    "차범근",
    "차두리",
    "해리 케인",
    "우스만 뎀벨레",
    "킬리안 음바페",
    "데클런 라이스",
    "E. 홀란",
    "페드리",
    "리오넬 메시",
    "크리스티아누 호날두",
    "펠레",
    "요한 크루이프",
    "호나우지뉴",
    "리오 퍼디난드",
    "파벨 네드베드",
    "스티븐 제라드",
    "D. 드로그바",
)


class CollectionError(RuntimeError):
    """Raised when an official response cannot be collected or parsed safely."""


@dataclass(frozen=True)
class Options:
    cards_path: Path
    output_dir: Path
    names: tuple[str, ...]
    limit: int
    delay_seconds: float
    timeout_seconds: float
    retries: int
    candidate_limit: int
    all_profiles: bool
    workers: int
    requests_per_second: float
    progress_every: int


@dataclass(frozen=True)
class MobileProfile:
    pid: int
    name: str
    birth_date: str | None
    height_cm: int | None
    weight_kg: int | None
    team_name: str | None
    league_name: str | None
    max_ovr: int

    @property
    def is_icon(self) -> bool:
        labels = {self.team_name or "", self.league_name or ""}
        return bool(labels & {"아이콘", "HEROES"})


@dataclass(frozen=True)
class OnlineCandidate:
    spid: int
    base_player_id: int
    season_id: int
    season_name: str


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def atomic_write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    with temporary.open("w", encoding="utf-8") as output:
        json.dump(value, output, ensure_ascii=False, indent=2)
        output.write("\n")
    temporary.replace(path)


def atomic_write_bytes(path: Path, value: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_bytes(value)
    temporary.replace(path)


def read_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as source:
        return json.load(source)


class OfficialClient:
    def __init__(self, options: Options, rate_limiter: "RateLimiter | None" = None) -> None:
        self.options = options
        self.cookies = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.cookies)
        )
        self.last_request_at = 0.0
        self.rate_limiter = rate_limiter

    def metadata(self, filename: str) -> Any:
        cache_path = self.options.output_dir / "meta" / filename
        if cache_path.exists():
            return read_json(cache_path)
        raw = self._request(f"{META_BASE_URL}/{filename}")
        parsed = json.loads(raw.decode("utf-8"))
        atomic_write_bytes(cache_path, raw)
        return parsed

    def player_ability(self, candidate: OnlineCandidate) -> dict[str, Any]:
        cache_path = self.options.output_dir / "raw" / f"{candidate.spid}.html"
        if cache_path.exists():
            raw = cache_path.read_bytes()
            source = "cache"
        else:
            form = urllib.parse.urlencode(
                {
                    "spid": candidate.spid,
                    "n1Strong": 1,
                    "n1Grow": 0,
                    "n4TeamColorId": 0,
                    "n4TeamColorLv": 0,
                    "n4TeamColorId_Enhance": 0,
                    "n4TeamColorLv_Enhance": 0,
                    "n4TeamColorId_Feature": 0,
                    "n1Change": 0,
                    "strPlayerImg": "",
                }
            ).encode("utf-8")
            raw = self._request(
                PLAYER_ABILITY_URL,
                data=form,
                headers={
                    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                    "Origin": "https://fconline.nexon.com",
                    "Referer": f"{PLAYER_INFO_URL}?spid={candidate.spid}",
                    "X-Requested-With": "XMLHttpRequest",
                },
            )
            parse_player_ability(raw)
            atomic_write_bytes(cache_path, raw)
            source = "network"
        parsed = parse_player_ability(raw)
        parsed["source"] = source
        return parsed

    def _request(
        self,
        url: str,
        *,
        data: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> bytes:
        last_error: Exception | None = None
        for attempt in range(self.options.retries + 1):
            try:
                if self.rate_limiter is not None:
                    self.rate_limiter.wait()
                wait = self.options.delay_seconds - (time.monotonic() - self.last_request_at)
                if wait > 0:
                    time.sleep(wait)
                request_headers = {
                    "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
                    "User-Agent": USER_AGENT,
                }
                request_headers.update(headers or {})
                request = urllib.request.Request(
                    url,
                    data=data,
                    headers=request_headers,
                    method="POST" if data is not None else "GET",
                )
                with self.opener.open(
                    request, timeout=self.options.timeout_seconds
                ) as response:
                    result = response.read()
                self.last_request_at = time.monotonic()
                return result
            except (urllib.error.URLError, TimeoutError, OSError) as error:
                last_error = error
                if attempt >= self.options.retries:
                    break
                time.sleep(min(10.0, (2**attempt) + random.uniform(0.1, 0.5)))
        raise CollectionError(f"official request failed: {url}: {last_error}")


class RateLimiter:
    """Share a fixed request rate across all collector workers."""

    def __init__(self, requests_per_second: float) -> None:
        self.interval = 1.0 / requests_per_second
        self.lock = threading.Lock()
        self.next_request_at = 0.0

    def wait(self) -> None:
        with self.lock:
            now = time.monotonic()
            scheduled = max(now, self.next_request_at)
            self.next_request_at = scheduled + self.interval
        remaining = scheduled - now
        if remaining > 0:
            time.sleep(remaining)


def extract_span(document: str, class_name: str) -> str | None:
    pattern = rf'class=["\'][^"\']*\b{re.escape(class_name)}\b[^"\']*["\'][^>]*>(.*?)</span>'
    match = re.search(pattern, document, flags=re.IGNORECASE | re.DOTALL)
    if not match:
        return None
    value = re.sub(r"<[^>]+>", "", match.group(1))
    return html.unescape(value).strip()


def parse_player_ability(raw: bytes) -> dict[str, Any]:
    document = raw.decode("utf-8", errors="replace")
    physical = extract_span(document, "physical")
    birth = extract_span(document, "birth")
    height = extract_span(document, "height")
    weight = extract_span(document, "weight")
    if not physical or not birth:
        raise CollectionError("PlayerAbility response lacked physical or birth data")
    normalized_physical = re.sub(r"\s+", "", physical)
    build = normalized_physical.replace("(고유)", "")
    return {
        "bodyTypeRaw": physical,
        "bodyBuild": build,
        "isUniqueBody": "고유" in normalized_physical,
        "birthDate": birth.replace(".", "-"),
        "heightCm": parse_number(height),
        "weightKg": parse_number(weight),
    }


def parse_number(value: str | None) -> int | None:
    if value is None:
        return None
    match = re.search(r"\d+", value)
    return int(match.group()) if match else None


def load_mobile_profiles(cards_path: Path) -> list[MobileProfile]:
    rows = read_json(cards_path)
    if not isinstance(rows, list):
        raise CollectionError("FC Mobile cards snapshot root must be a list")
    by_pid: dict[int, MobileProfile] = {}
    for row in rows:
        player = row.get("player") if isinstance(row, dict) else None
        if not isinstance(player, dict) or player.get("pid") is None:
            continue
        pid = int(player["pid"])
        ovr = int(player.get("ovr") or 0)
        birth = normalize_date(str(player.get("bday") or ""))
        profile = MobileProfile(
            pid=pid,
            name=str(player.get("playerKor") or "").strip(),
            birth_date=birth,
            height_cm=optional_int(player.get("height")),
            weight_kg=optional_int(player.get("weight")),
            team_name=optional_text(player.get("team")),
            league_name=optional_text(player.get("league")),
            max_ovr=ovr,
        )
        current = by_pid.get(pid)
        if current is None or profile.max_ovr > current.max_ovr:
            by_pid[pid] = profile
    return list(by_pid.values())


def optional_int(value: Any) -> int | None:
    try:
        return int(value) if value not in (None, "") else None
    except (TypeError, ValueError):
        return None


def optional_text(value: Any) -> str | None:
    text = str(value).strip() if value is not None else ""
    return text or None


def normalize_date(value: str) -> str | None:
    numbers = [int(part) for part in re.findall(r"\d+", value)]
    if len(numbers) != 3:
        return None
    year, month, day = numbers
    return f"{year:04d}-{month:02d}-{day:02d}"


def select_profiles(
    profiles: Iterable[MobileProfile], names: tuple[str, ...], limit: int
) -> list[MobileProfile]:
    by_name: dict[str, list[MobileProfile]] = {}
    for profile in profiles:
        by_name.setdefault(profile.name, []).append(profile)
    selected: list[MobileProfile] = []
    for name in names:
        matches = sorted(by_name.get(name, ()), key=lambda item: (-item.max_ovr, item.pid))
        if not matches:
            print(f"sample name not found in FC Mobile snapshot: {name}", file=sys.stderr)
            continue
        selected.append(matches[0])
        if len(selected) >= limit:
            break
    return selected


def select_all_profiles(profiles: Iterable[MobileProfile]) -> list[MobileProfile]:
    return sorted(profiles, key=lambda item: (-item.max_ovr, item.pid))


def group_candidates(
    profile: MobileProfile,
    spids_by_name: dict[str, list[dict[str, Any]]],
    spids_by_base_id: dict[int, list[dict[str, Any]]],
    spids_by_last_token: dict[str, list[dict[str, Any]]],
    seasons: dict[int, str],
) -> list[OnlineCandidate]:
    best_by_base_id: dict[int, OnlineCandidate] = {}
    rows = spids_by_name.get(profile.name, ())
    if not rows:
        rows = spids_by_base_id.get(profile.pid, ())
    if not rows:
        token = fallback_last_token(profile.name)
        rows = spids_by_last_token.get(token, ()) if token else ()
    for item in rows:
        spid = int(item["id"])
        season_id = spid // 1_000_000
        candidate = OnlineCandidate(
            spid=spid,
            base_player_id=spid % 1_000_000,
            season_id=season_id,
            season_name=seasons.get(season_id, "unknown"),
        )
        current = best_by_base_id.get(candidate.base_player_id)
        if current is None or candidate_rank(profile, candidate) < candidate_rank(
            profile, current
        ):
            best_by_base_id[candidate.base_player_id] = candidate
    return sorted(
        best_by_base_id.values(), key=lambda candidate: candidate_rank(profile, candidate)
    )


def fallback_last_token(name: str) -> str | None:
    # FC Mobile may abbreviate a given name (``E. 홀란``) or localize it
    # differently (``뱅상 콤파니`` vs FC Online's ``빈센트 콤파니``).
    # The surname only discovers candidates; exact birth date remains mandatory.
    parts = name.split()
    if len(parts) < 2:
        return None
    token = parts[-1].strip()
    return token or None


def candidate_rank(profile: MobileProfile, candidate: OnlineCandidate) -> tuple[int, int, int]:
    if profile.is_icon:
        preferred = (101, 100, 202, 201, 272)
    else:
        preferred = (300, 517, 515, 513, 511, 508, 506, 500)
    try:
        season_rank = preferred.index(candidate.season_id)
    except ValueError:
        season_rank = len(preferred) + 1
    same_numeric_pid = 0 if candidate.base_player_id == profile.pid else 1
    return (same_numeric_pid, season_rank, -candidate.season_id)


def match_profile(
    client: OfficialClient,
    profile: MobileProfile,
    candidates: list[OnlineCandidate],
    candidate_limit: int,
) -> dict[str, Any]:
    attempted: list[dict[str, Any]] = []
    for candidate in candidates[:candidate_limit]:
        try:
            ability = client.player_ability(candidate)
        except CollectionError as error:
            attempted.append({"spid": candidate.spid, "error": str(error)})
            continue
        birth_matches = bool(
            profile.birth_date and ability["birthDate"] == profile.birth_date
        )
        height_delta = absolute_delta(profile.height_cm, ability["heightCm"])
        weight_delta = absolute_delta(profile.weight_kg, ability["weightKg"])
        attempt = {
            "spid": candidate.spid,
            "seasonId": candidate.season_id,
            "seasonName": candidate.season_name,
            "birthDate": ability["birthDate"],
            "heightCm": ability["heightCm"],
            "weightKg": ability["weightKg"],
            "birthMatches": birth_matches,
            "heightDelta": height_delta,
            "weightDelta": weight_delta,
            "source": ability["source"],
        }
        attempted.append(attempt)
        # Date is the hard identity check. A small height discrepancy is tolerated
        # because FC Mobile and FC Online occasionally use adjacent measurements.
        if birth_matches:
            return {
                "status": "matched",
                "mobile": mobile_dict(profile),
                "online": {
                    "spid": candidate.spid,
                    "basePlayerId": candidate.base_player_id,
                    "seasonId": candidate.season_id,
                    "seasonName": candidate.season_name,
                    **{key: value for key, value in ability.items() if key != "source"},
                },
                "verification": {
                    "birthDateExact": True,
                    "heightDelta": height_delta,
                    "weightDelta": weight_delta,
                },
                "attempted": attempted,
            }
    return {
        "status": "unmatched",
        "mobile": mobile_dict(profile),
        "reason": "no candidate passed exact birth-date verification",
        "attempted": attempted,
    }


def absolute_delta(left: int | None, right: int | None) -> int | None:
    return abs(left - right) if left is not None and right is not None else None


def mobile_dict(profile: MobileProfile) -> dict[str, Any]:
    return {
        "pid": profile.pid,
        "name": profile.name,
        "birthDate": profile.birth_date,
        "heightCm": profile.height_cm,
        "weightKg": profile.weight_kg,
        "teamName": profile.team_name,
        "leagueName": profile.league_name,
        "maxOvr": profile.max_ovr,
    }


def sql_quote(value: str) -> str:
    return "'" + value.replace("\\", "\\\\").replace("'", "''") + "'"


def write_update_sql(path: Path, results: Iterable[dict[str, Any]]) -> int:
    matched = [result for result in results if result["status"] == "matched"]
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    with temporary.open("w", encoding="utf-8") as output:
        output.write("START TRANSACTION;\n")
        for result in matched:
            mobile = result["mobile"]
            online = result["online"]
            output.write(
                "UPDATE player_profiles SET "
                f"body_type_raw={sql_quote(online['bodyTypeRaw'])}, "
                f"body_build={sql_quote(online['bodyBuild'])}, "
                f"is_unique_body={1 if online['isUniqueBody'] else 0}, "
                "body_type_source='FC_ONLINE_PLAYER_ABILITY', "
                f"body_type_source_spid={int(online['spid'])}, "
                "body_type_checked_at=UTC_TIMESTAMP() "
                f"WHERE pid={int(mobile['pid'])};\n"
            )
        output.write("COMMIT;\n")
    temporary.replace(path)
    return len(matched)


def build_options() -> Options:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--cards",
        type=Path,
        default=Path("data/fcmobile/snapshots/20260813-official/cards.json"),
    )
    parser.add_argument(
        "--output-dir", type=Path, default=Path("data/fconline/body-types")
    )
    parser.add_argument(
        "--names",
        help="comma-separated Korean player names; defaults to the 20-player trial",
    )
    parser.add_argument("--limit", type=int, default=20)
    parser.add_argument("--delay", type=float, default=0.6)
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--retries", type=int, default=2)
    parser.add_argument(
        "--candidate-limit",
        type=int,
        default=3,
        help="maximum distinct same-name people to inspect",
    )
    parser.add_argument(
        "--all",
        action="store_true",
        dest="all_profiles",
        help="collect every distinct FC Mobile pid in the snapshot",
    )
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--requests-per-second", type=float, default=12.0)
    parser.add_argument("--progress-every", type=int, default=100)
    args = parser.parse_args()
    names = (
        tuple(name.strip() for name in args.names.split(",") if name.strip())
        if args.names
        else DEFAULT_SAMPLE_NAMES
    )
    if (
        args.limit < 1
        or args.candidate_limit < 1
        or args.workers < 1
        or args.requests_per_second <= 0
        or args.progress_every < 1
    ):
        parser.error("limits, workers, request rate and progress interval must be positive")
    return Options(
        cards_path=args.cards,
        output_dir=args.output_dir,
        names=names,
        limit=args.limit,
        delay_seconds=max(0.0, args.delay),
        timeout_seconds=args.timeout,
        retries=max(0, args.retries),
        candidate_limit=args.candidate_limit,
        all_profiles=args.all_profiles,
        workers=args.workers,
        requests_per_second=args.requests_per_second,
        progress_every=args.progress_every,
    )


def main() -> int:
    options = build_options()
    metadata_client = OfficialClient(options)
    mobile_profiles = load_mobile_profiles(options.cards_path)
    profiles = (
        select_all_profiles(mobile_profiles)
        if options.all_profiles
        else select_profiles(mobile_profiles, options.names, options.limit)
    )
    if not options.all_profiles and len(profiles) != options.limit:
        raise CollectionError(
            f"selected {len(profiles)} profiles, expected exactly {options.limit}"
        )

    spid_rows = metadata_client.metadata("spid.json")
    season_rows = metadata_client.metadata("seasonid.json")
    seasons = {
        int(item["seasonId"]): str(item["className"])
        for item in season_rows
        if isinstance(item, dict) and item.get("seasonId") is not None
    }
    spids_by_name: dict[str, list[dict[str, Any]]] = {}
    spids_by_base_id: dict[int, list[dict[str, Any]]] = {}
    spids_by_last_token: dict[str, list[dict[str, Any]]] = {}
    for item in spid_rows:
        if not isinstance(item, dict) or not item.get("name"):
            continue
        name = str(item["name"])
        spids_by_name.setdefault(name, []).append(item)
        spids_by_base_id.setdefault(int(item["id"]) % 1_000_000, []).append(item)
        spids_by_last_token.setdefault(name.split()[-1], []).append(item)

    rate_limiter = RateLimiter(options.requests_per_second)
    thread_local = threading.local()

    def collect(profile: MobileProfile) -> dict[str, Any]:
        client = getattr(thread_local, "client", None)
        if client is None:
            client = OfficialClient(options, rate_limiter)
            thread_local.client = client
        candidates = group_candidates(
            profile, spids_by_name, spids_by_base_id, spids_by_last_token, seasons
        )
        return match_profile(client, profile, candidates, options.candidate_limit)

    results: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=options.workers) as executor:
        for index, result in enumerate(executor.map(collect, profiles), start=1):
            results.append(result)
            if not options.all_profiles or index % options.progress_every == 0:
                profile = profiles[index - 1]
                body_type = result.get("online", {}).get("bodyTypeRaw", "-")
                matched_so_far = sum(item["status"] == "matched" for item in results)
                print(
                    f"[{index}/{len(profiles)}] {profile.name}: "
                    f"{result['status']} {body_type} (matched {matched_so_far})",
                    flush=True,
                )

    matched = sum(result["status"] == "matched" for result in results)
    payload = {
        "source": "official FC Online PlayerAbility",
        "generatedAt": utc_now(),
        "databaseMutated": False,
        "selection": {
            "requested": len(profiles),
            "matched": matched,
            "unmatched": len(results) - matched,
        },
        "results": results,
    }
    result_path = options.output_dir / (
        "all-results.json" if options.all_profiles else "sample-results.json"
    )
    atomic_write_json(result_path, payload)
    sql_path = options.output_dir / (
        "all-updates.sql" if options.all_profiles else "sample-updates.sql"
    )
    sql_count = write_update_sql(sql_path, results)
    print(f"saved {result_path} ({matched}/{len(results)} matched)")
    print(f"saved {sql_path} ({sql_count} updates; not applied)")
    return 0 if matched == len(results) else 2


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (CollectionError, json.JSONDecodeError, OSError) as error:
        print(f"error: {error}", file=sys.stderr)
        raise SystemExit(1)
