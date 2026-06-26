"""Load and look up companies from the user-maintained data file.

Supports JSON (recommended, supports nested sites) and CSV (flat, one row
per company). Lookup is forgiving: exact name -> alias -> case-insensitive
-> fuzzy "did you mean...?" suggestions. No browser involved; fully testable
offline.
"""

from __future__ import annotations

import csv
import json
import logging
from difflib import get_close_matches
from pathlib import Path
from typing import Optional

from .models import Company, Site

log = logging.getLogger(__name__)


class CompanyNotFoundError(Exception):
    """Raised when a company name can't be matched. Carries suggestions."""

    def __init__(self, query: str, suggestions: Optional[list[str]] = None):
        self.query = query
        self.suggestions = suggestions or []
        msg = f"No company matching {query!r}."
        if self.suggestions:
            msg += " Did you mean: " + ", ".join(self.suggestions) + "?"
        super().__init__(msg)


def _split_list(value: str) -> list[str]:
    """Split a semicolon- or comma-separated cell into a clean list."""
    if not value:
        return []
    sep = ";" if ";" in value else ","
    return [part.strip() for part in value.split(sep) if part.strip()]


def _company_from_dict(raw: dict) -> Optional[Company]:
    name = str(raw.get("name", "")).strip()
    if not name:
        log.warning("Skipping company with no 'name': %r", raw)
        return None

    sites = []
    for s in raw.get("sites", []) or []:
        if not isinstance(s, dict):
            continue
        sites.append(
            Site(
                site_name=str(s.get("site_name", "")).strip(),
                location=str(s.get("location", "")).strip(),
                lat=_to_float(s.get("lat")),
                lon=_to_float(s.get("lon")),
                commodity=str(s.get("commodity", "")).strip(),
            )
        )

    return Company(
        name=name,
        aliases=[str(a).strip() for a in raw.get("aliases", []) or [] if str(a).strip()],
        search_terms=[str(t).strip() for t in raw.get("search_terms", []) or [] if str(t).strip()],
        hq_location=str(raw.get("hq_location", "")).strip(),
        commodities=[str(c).strip() for c in raw.get("commodities", []) or [] if str(c).strip()],
        sites=sites,
        map_notes=str(raw.get("map_notes", "")).strip(),
        extra=raw.get("extra", {}) or {},
    )


def _to_float(value) -> Optional[float]:
    if value in (None, ""):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _load_json(path: Path) -> list[Company]:
    data = json.loads(path.read_text(encoding="utf-8"))
    rows = data.get("companies", data) if isinstance(data, dict) else data
    if not isinstance(rows, list):
        raise ValueError("JSON must contain a 'companies' list (or be a list).")
    companies = []
    for raw in rows:
        if not isinstance(raw, dict):
            continue
        company = _company_from_dict(raw)
        if company:
            companies.append(company)
    return companies


def _load_csv(path: Path) -> list[Company]:
    companies = []
    with path.open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for raw in reader:
            name = (raw.get("name") or "").strip()
            if not name:
                log.warning("Skipping CSV row with no 'name': %r", raw)
                continue
            lat = _to_float(raw.get("primary_lat"))
            lon = _to_float(raw.get("primary_lon"))
            sites = []
            if lat is not None or lon is not None:
                sites.append(Site(site_name=name, location=(raw.get("hq_location") or "").strip(), lat=lat, lon=lon))
            companies.append(
                Company(
                    name=name,
                    aliases=_split_list(raw.get("aliases", "")),
                    search_terms=_split_list(raw.get("search_terms", "")),
                    hq_location=(raw.get("hq_location") or "").strip(),
                    commodities=_split_list(raw.get("commodities", "")),
                    sites=sites,
                    map_notes=(raw.get("notes") or "").strip(),
                )
            )
    return companies


class CompanyStore:
    """An in-memory collection of companies with forgiving lookup."""

    def __init__(self, companies: list[Company]):
        self._companies = companies
        # Lowercased lookup index: every name and alias points to its company.
        self._index: dict[str, Company] = {}
        for c in companies:
            self._index[c.name.lower()] = c
            for alias in c.aliases:
                self._index.setdefault(alias.lower(), c)

    @classmethod
    def from_file(cls, path: Path) -> "CompanyStore":
        path = Path(path)
        if not path.exists():
            raise FileNotFoundError(
                f"Company data file not found: {path}. "
                f"Copy data/companies.example.json to {path} and edit it."
            )
        if path.suffix.lower() == ".csv":
            companies = _load_csv(path)
        else:
            companies = _load_json(path)
        log.info("Loaded %d companies from %s", len(companies), path)
        return cls(companies)

    def __len__(self) -> int:
        return len(self._companies)

    def list_names(self) -> list[str]:
        """All canonical company names, sorted for stable display."""
        return sorted(c.name for c in self._companies)

    def suggestions(self, query: str, n: int = 3) -> list[str]:
        """Fuzzy 'did you mean' candidates (canonical names)."""
        matches = get_close_matches(query.lower(), list(self._index.keys()), n=n, cutoff=0.5)
        # Map matched keys back to canonical names, de-duplicated, order-preserved.
        seen, names = set(), []
        for key in matches:
            name = self._index[key].name
            if name not in seen:
                seen.add(name)
                names.append(name)
        return names

    def find(self, query: str) -> Company:
        """Return the best matching company or raise CompanyNotFoundError."""
        if not query or not query.strip():
            raise CompanyNotFoundError(query, self.list_names()[:5])
        key = query.strip().lower()
        if key in self._index:
            return self._index[key]
        raise CompanyNotFoundError(query, self.suggestions(query))


def load_companies(path: Path) -> CompanyStore:
    """Convenience wrapper around CompanyStore.from_file."""
    return CompanyStore.from_file(path)
