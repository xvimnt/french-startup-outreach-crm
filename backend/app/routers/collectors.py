from typing import Optional
from fastapi import APIRouter, Query
from app.db import get_supabase
from app.schemas import CollectorRunRequest
from app.services.hunter_enricher import find_email_with_hunter
from app.services.yc_collector import collect_yc_france
from app.services.yc_linkedin import enrich_companies_with_yc_founders

router = APIRouter(prefix="/api/collectors", tags=["collectors"])


@router.post("/yc-france")
async def run_yc_france_collector(payload: CollectorRunRequest):
    items = await collect_yc_france(limit=payload.limit, enrich_gouv=payload.enrich_gouv)
    if payload.dry_run:
        return {"dry_run": True, "collected": len(items), "items": items}

    sb = get_supabase()
    inserted_companies = 0
    inserted_contacts = 0
    skipped_existing = 0

    for item in items:
        comp = item["company"]
        contact = item["contact"]
        domain = comp.get("domain")

        company_id = None
        if domain:
            existing = sb.table("companies").select("id").eq("domain", domain).limit(1).execute()
            if existing.data:
                company_id = existing.data[0]["id"]

        if not company_id:
            comp_res = sb.table("companies").insert(comp).execute()
            company_id = comp_res.data[0]["id"]
            inserted_companies += 1
        else:
            skipped_existing += 1

        existing_contact = (
            sb.table("contacts")
            .select("id")
            .eq("company_id", company_id)
            .eq("full_name", contact["full_name"])
            .limit(1)
            .execute()
        )
        if not existing_contact.data:
            contact_res = (
                sb.table("contacts")
                .insert(
                    {
                        "company_id": company_id,
                        "full_name": contact["full_name"],
                        "first_name": contact.get("first_name") or None,
                        "last_name": contact.get("last_name") or None,
                        "role": contact.get("role"),
                        "role_category": contact.get("role_category", "other"),
                        "email_status": "missing",
                        "source": item["contact_source"],
                    }
                )
                .execute()
            )
            contact_id = contact_res.data[0]["id"]
            sb.table("outreach_logs").insert(
                {
                    "contact_id": contact_id,
                    "company_id": company_id,
                    "status": "pending",
                }
            ).execute()
            inserted_contacts += 1

    return {
        "dry_run": False,
        "collected": len(items),
        "inserted_companies": inserted_companies,
        "inserted_contacts": inserted_contacts,
        "skipped_existing_companies": skipped_existing,
    }


@router.post("/enrich-yc-linkedin")
async def run_yc_linkedin_enrichment(limit: int = Query(default=100, ge=1, le=200)):
    sb = get_supabase()
    return await enrich_companies_with_yc_founders(sb, limit=limit)


@router.post("/enrich-hunter")
async def run_hunter_enrichment(
    contact_id: Optional[str] = Query(default=None),
    limit: int = Query(default=5, ge=1, le=25),
):
    sb = get_supabase()
    query = sb.table("contacts").select(
        "id,full_name,first_name,last_name,email,email_status,companies(domain)"
    )
    if contact_id:
        query = query.eq("id", contact_id).limit(1)
    else:
        query = query.eq("email_status", "missing").limit(limit)

    rows = (query.execute()).data or []
    found = 0
    checked = 0
    results = []

    for row in rows:
        domain = (row.get("companies") or {}).get("domain")
        first = (row.get("first_name") or "").strip()
        last = (row.get("last_name") or "").strip()
        if not first or not last:
            parts = (row.get("full_name") or "").strip().split(" ", 1)
            first = parts[0] if parts else ""
            last = parts[1] if len(parts) > 1 else ""
        if not domain or not first or not last:
            continue

        checked += 1
        hit = await find_email_with_hunter(domain=domain, first_name=first, last_name=last)
        if hit:
            sb.table("contacts").update(
                {
                    "email": hit["email"],
                    "email_status": hit["email_status"],
                }
            ).eq("id", row["id"]).execute()
            found += 1
            results.append({"contact_id": row["id"], **hit})

    return {"checked": checked, "found": found, "results": results}
