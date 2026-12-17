import asyncio
import html
import json
import re
from typing import Any, Dict, List
import httpx


def _classify_role(title: str) -> str:
    t = (title or "").lower()
    if any(k in t for k in ("cto", "chief technology", "tech lead", "vp engineering", "head of engineering")):
        return "cto"
    if any(k in t for k in ("engineering manager", "em ")):
        return "eng_manager"
    if any(k in t for k in ("ceo", "chief executive", "founder", "co-founder", "président")):
        return "ceo"
    if any(k in t for k in ("talent", "recruit", "people", "hr")):
        return "talent_tech"
    return "other"


async def fetch_yc_founders(client: httpx.AsyncClient, yc_url: str) -> List[Dict[str, Any]]:
    try:
        resp = await client.get(yc_url, timeout=15.0, follow_redirects=True)
        if resp.status_code != 200:
            return []
        raw = resp.text
        m = re.search(r'data-page="([^"]+)"', raw)
        if not m:
            return []
        data = json.loads(html.unescape(m.group(1)))
        founders = data.get("props", {}).get("company", {}).get("founders") or []
        results: List[Dict[str, Any]] = []
        for f in founders:
            if not f.get("is_active", True):
                continue
            full_name = (f.get("full_name") or "").strip()
            if not full_name:
                continue
            title = (f.get("title") or "Founder").strip()
            linkedin = (f.get("linkedin_url") or "").strip() or None
            parts = full_name.split(" ", 1)
            results.append(
                {
                    "full_name": full_name,
                    "first_name": parts[0],
                    "last_name": parts[1] if len(parts) > 1 else None,
                    "role": title,
                    "role_category": _classify_role(title),
                    "linkedin_url": linkedin,
                }
            )
        return results
    except Exception:
        return []


async def enrich_companies_with_yc_founders(sb: Any, limit: int = 50) -> Dict[str, int]:
    comp_res = (
        sb.table("companies")
        .select("id,name,industry,description,size_bucket,source_url")
        .not_.is_("source_url", "null")
        .limit(limit)
        .execute()
    )
    companies = comp_res.data or []
    updated_contacts = 0
    added_contacts = 0

    async with httpx.AsyncClient(headers={"User-Agent": "ColdReachCRM/0.1"}) as client:
        for comp in companies:
            yc_url = comp.get("source_url")
            if not yc_url or "ycombinator.com/companies/" not in yc_url:
                continue
            founders = await fetch_yc_founders(client, yc_url)
            await asyncio.sleep(0.15)
            if not founders:
                continue

            existing_res = (
                sb.table("contacts")
                .select("id,full_name,linkedin_url,source")
                .eq("company_id", comp["id"])
                .execute()
            )
            existing = existing_res.data or []

            for ex in existing:
                if ex.get("source") == "yc_placeholder":
                    sb.table("contacts").delete().eq("id", ex["id"]).execute()

            existing_by_name = {
                (ex.get("full_name") or "").lower(): ex
                for ex in existing
                if ex.get("source") != "yc_placeholder"
            }

            for founder in founders:
                fname_lower = founder["full_name"].lower()
                matched = existing_by_name.get(fname_lower)
                if not matched:
                    for k, v in existing_by_name.items():
                        if founder["first_name"].lower() in k and (
                            not founder["last_name"] or founder["last_name"].lower() in k
                        ):
                            matched = v
                            break

                if matched:
                    updates: Dict[str, Any] = {}
                    if founder["linkedin_url"] and not matched.get("linkedin_url"):
                        updates["linkedin_url"] = founder["linkedin_url"]
                    if founder["role_category"] == "cto":
                        updates["role"] = founder["role"]
                        updates["role_category"] = "cto"
                    if updates:
                        sb.table("contacts").update(updates).eq("id", matched["id"]).execute()
                        updated_contacts += 1
                else:
                    c_res = (
                        sb.table("contacts")
                        .insert(
                            {
                                "company_id": comp["id"],
                                "full_name": founder["full_name"],
                                "first_name": founder["first_name"],
                                "last_name": founder["last_name"],
                                "role": founder["role"],
                                "role_category": founder["role_category"],
                                "linkedin_url": founder["linkedin_url"],
                                "email_status": "missing",
                                "source": "yc_founders",
                            }
                        )
                        .execute()
                    )
                    contact_id = c_res.data[0]["id"]
                    sb.table("outreach_logs").insert(
                        {
                            "contact_id": contact_id,
                            "company_id": comp["id"],
                            "status": "pending",
                        }
                    ).execute()
                    added_contacts += 1

    return {
        "companies_checked": len(companies),
        "updated_contacts": updated_contacts,
        "added_contacts": added_contacts,
    }
