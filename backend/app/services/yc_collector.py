import asyncio
from typing import Any, Dict, List, Optional
import httpx
from app.routers.leads import extract_domain

YC_ALL_COMPANIES_URL = "https://yc-oss.github.io/api/companies/all.json"
GOUV_SEARCH_URL = "https://recherche-entreprises.api.gouv.fr/search"

PREFERRED_ROLES = ("président", "directeur général", "gérant", "ceo", "fondateur")


def _pick_top_dirigeant(dirigeants: List[Dict[str, Any]]) -> Optional[Dict[str, str]]:
    physical = [d for d in dirigeants if d.get("type_dirigeant") == "personne physique" and d.get("nom")]
    if not physical:
        return None

    def score(d: Dict[str, Any]) -> int:
        q = (d.get("qualite") or "").lower()
        for idx, kw in enumerate(PREFERRED_ROLES):
            if kw in q:
                return idx
        return len(PREFERRED_ROLES)

    best = min(physical, key=score)
    prenoms = (best.get("prenoms") or "").strip().title()
    nom = (best.get("nom") or "").strip().title()
    full_name = f"{prenoms} {nom}".strip()
    if not full_name:
        return None
    return {
        "full_name": full_name,
        "first_name": prenoms.split(" ")[0] if prenoms else "",
        "last_name": nom,
        "role": best.get("qualite") or "Dirigeant",
        "role_category": "ceo",
    }


async def _fetch_gouv_info(client: httpx.AsyncClient, company_name: str) -> Dict[str, Any]:
    try:
        resp = await client.get(
            GOUV_SEARCH_URL,
            params={"q": company_name, "per_page": 1},
            timeout=10.0,
        )
        if resp.status_code != 200:
            return {}
        data = resp.json()
        results = data.get("results") or []
        if not results:
            return {}
        top = results[0]
        dirigeant = _pick_top_dirigeant(top.get("dirigeants") or [])
        siege = top.get("siege") or {}
        return {
            "siren": top.get("siren"),
            "city": siege.get("libelle_commune"),
            "dirigeant": dirigeant,
        }
    except Exception:
        return {}


async def collect_yc_france(limit: int = 25, enrich_gouv: bool = True) -> List[Dict[str, Any]]:
    async with httpx.AsyncClient(headers={"User-Agent": "ColdReachCRM/0.1"}) as client:
        resp = await client.get(YC_ALL_COMPANIES_URL, timeout=20.0)
        resp.raise_for_status()
        all_companies = resp.json()

        france_active = [
            c
            for c in all_companies
            if c.get("status") == "Active"
            and (
                "france" in (c.get("all_locations") or "").lower()
                or "paris" in (c.get("all_locations") or "").lower()
            )
        ]
        france_active.sort(key=lambda c: c.get("launched_at") or 0, reverse=True)
        selected = france_active[:limit]

        leads: List[Dict[str, Any]] = []
        for comp in selected:
            name = (comp.get("name") or "").strip()
            website = comp.get("website")
            domain = extract_domain(website)
            gouv = await _fetch_gouv_info(client, name) if enrich_gouv and name else {}
            if enrich_gouv:
                await asyncio.sleep(0.18)

            dirigeant = gouv.get("dirigeant")
            leads.append(
                {
                    "company": {
                        "name": name,
                        "domain": domain,
                        "website": website,
                        "description": comp.get("one_liner") or comp.get("long_description"),
                        "country": "France",
                        "city": gouv.get("city") or "Paris",
                        "industry": comp.get("industry") or comp.get("subindustry"),
                        "english_friendly": True,
                        "source": "yc_france",
                        "source_url": comp.get("url"),
                        "siren": gouv.get("siren"),
                        "batch_or_stage": comp.get("batch"),
                        "team_size": comp.get("team_size"),
                    },
                    "contact": dirigeant
                    or {
                        "full_name": f"{name} Founder/CEO",
                        "first_name": "",
                        "last_name": "",
                        "role": "CEO / Founder (TBD)",
                        "role_category": "ceo",
                    },
                    "contact_source": "api_gouv" if dirigeant else "yc_placeholder",
                }
            )
        return leads
