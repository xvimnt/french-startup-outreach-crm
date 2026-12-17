from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlparse
from fastapi import APIRouter, HTTPException, Query
from app.db import get_supabase
from app.schemas import ContactUpdate, LeadCreate, OutreachUpdate
from app.services.outreach_generator import generate_cold_message, load_cv_profile

router = APIRouter(prefix="/api", tags=["leads"])


def extract_domain(url_or_domain: Optional[str]) -> Optional[str]:
    if not url_or_domain:
        return None
    raw = url_or_domain.strip().lower()
    if not raw:
        return None
    if "://" not in raw:
        raw = f"https://{raw}"
    host = urlparse(raw).netloc or ""
    if host.startswith("www."):
        host = host[4:]
    return host or None


@router.get("/stats")
def get_stats():
    sb = get_supabase()
    companies = sb.table("companies").select("id", count="exact").execute()
    contacts = sb.table("contacts").select("id,email_status").execute()
    outreach = sb.table("outreach_logs").select("id,status").execute()

    contact_rows = contacts.data or []
    outreach_rows = outreach.data or []

    status_counts = {
        "pending": 0,
        "drafted": 0,
        "sent": 0,
        "replied": 0,
        "interview": 0,
        "rejected": 0,
        "archived": 0,
    }
    for row in outreach_rows:
        st = row.get("status", "pending")
        if st in status_counts:
            status_counts[st] += 1

    emails_found = sum(1 for c in contact_rows if c.get("email_status") in ("guessed", "verified"))

    return {
        "total_companies": companies.count or 0,
        "total_contacts": len(contact_rows),
        "emails_found": emails_found,
        **status_counts,
    }


@router.get("/leads")
def list_leads(
    status: Optional[str] = Query(default=None),
    email_status: Optional[str] = Query(default=None),
    role_category: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
):
    sb = get_supabase()
    query = (
        sb.table("contacts")
        .select(
            "id,full_name,first_name,last_name,role,role_category,email,email_status,linkedin_url,source,created_at,"
            "companies(id,name,domain,website,description,country,city,industry,english_friendly,source,source_url,siren,batch_or_stage,team_size,size_bucket),"
            "outreach_logs(id,status,subject,body,channel,notes,sent_at,replied_at,updated_at)"
        )
        .order("created_at", desc=True)
    )
    res = query.execute()
    rows = res.data or []

    results = []
    search_lower = q.strip().lower() if q else None
    for row in rows:
        company = row.get("companies") or {}
        outreach_list = row.get("outreach_logs")
        outreach = outreach_list[0] if isinstance(outreach_list, list) and outreach_list else (outreach_list or {})

        if status and outreach.get("status") != status:
            continue
        if email_status and row.get("email_status") != email_status:
            continue
        if role_category and row.get("role_category") != role_category:
            continue
        if source and company.get("source") != source:
            continue
        if search_lower:
            haystack = " ".join(
                str(v or "")
                for v in [
                    row.get("full_name"),
                    row.get("email"),
                    row.get("role"),
                    company.get("name"),
                    company.get("domain"),
                    company.get("industry"),
                    company.get("city"),
                ]
            ).lower()
            if search_lower not in haystack:
                continue

        results.append(
            {
                "contact_id": row["id"],
                "full_name": row["full_name"],
                "role": row.get("role"),
                "role_category": row.get("role_category", "other"),
                "email": row.get("email"),
                "email_status": row.get("email_status", "missing"),
                "linkedin_url": row.get("linkedin_url"),
                "company": company,
                "outreach": outreach,
            }
        )

    return {"leads": results, "count": len(results)}


@router.post("/leads")
def create_lead(payload: LeadCreate):
    sb = get_supabase()
    domain = extract_domain(payload.domain or payload.website)

    company_id: Optional[str] = None
    if domain:
        existing = sb.table("companies").select("id").eq("domain", domain).limit(1).execute()
        if existing.data:
            company_id = existing.data[0]["id"]

    if not company_id:
        comp_res = (
            sb.table("companies")
            .insert(
                {
                    "name": payload.company_name.strip(),
                    "domain": domain,
                    "website": payload.website,
                    "description": payload.description,
                    "city": payload.city,
                    "industry": payload.industry,
                    "english_friendly": payload.english_friendly,
                    "source": payload.source,
                    "source_url": payload.source_url,
                    "batch_or_stage": payload.batch_or_stage,
                    "team_size": payload.team_size,
                }
            )
            .execute()
        )
        company_id = comp_res.data[0]["id"]

    parts = payload.contact_name.strip().split(" ", 1)
    first_name = parts[0]
    last_name = parts[1] if len(parts) > 1 else None

    email_status = payload.email_status
    if payload.email and email_status == "missing":
        email_status = "guessed"

    contact_res = (
        sb.table("contacts")
        .insert(
            {
                "company_id": company_id,
                "full_name": payload.contact_name.strip(),
                "first_name": first_name,
                "last_name": last_name,
                "role": payload.contact_role,
                "role_category": payload.role_category,
                "email": payload.email.strip().lower() if payload.email else None,
                "email_status": email_status,
                "linkedin_url": payload.linkedin_url,
                "source": payload.source,
            }
        )
        .execute()
    )
    contact_id = contact_res.data[0]["id"]

    outreach_res = (
        sb.table("outreach_logs")
        .insert(
            {
                "contact_id": contact_id,
                "company_id": company_id,
                "status": "pending",
            }
        )
        .execute()
    )

    return {
        "company_id": company_id,
        "contact_id": contact_id,
        "outreach_id": outreach_res.data[0]["id"],
    }


@router.patch("/contacts/{contact_id}")
def update_contact(contact_id: str, payload: ContactUpdate):
    sb = get_supabase()
    updates = payload.model_dump(exclude_none=True)
    if "email" in updates:
        updates["email"] = updates["email"].strip().lower() or None
        if updates["email"] and "email_status" not in updates:
            updates["email_status"] = "guessed"
    if not updates:
        raise HTTPException(status_code=400, detail="No fields provided")

    res = sb.table("contacts").update(updates).eq("id", contact_id).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Contact not found")
    return res.data[0]


@router.patch("/outreach/{outreach_id}")
def update_outreach(outreach_id: str, payload: OutreachUpdate):
    sb = get_supabase()
    updates = payload.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields provided")

    now_iso = datetime.now(timezone.utc).isoformat()
    if updates.get("status") == "sent":
        updates["sent_at"] = now_iso
    elif updates.get("status") == "replied":
        updates["replied_at"] = now_iso

    res = sb.table("outreach_logs").update(updates).eq("id", outreach_id).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Outreach log not found")
    return res.data[0]


@router.post("/outreach/generate-drafts")
def generate_pending_drafts(overwrite: bool = False):
    sb = get_supabase()
    cv = load_cv_profile()
    res = (
        sb.table("outreach_logs")
        .select(
            "id,status,body,"
            "contacts(id,full_name,first_name,role,role_category),"
            "companies(id,name,industry,description,size_bucket)"
        )
        .execute()
    )
    rows = res.data or []
    updated = 0
    for row in rows:
        if not overwrite and row.get("status") != "pending" and (row.get("body") or "").strip():
            continue
        contact = row.get("contacts") or {}
        company = row.get("companies") or {}
        subject, body = generate_cold_message(company, contact, cv)
        sb.table("outreach_logs").update(
            {
                "subject": subject,
                "body": body,
                "status": "drafted" if row.get("status") == "pending" else row.get("status"),
            }
        ).eq("id", row["id"]).execute()
        updated += 1

    return {"generated": updated, "total_checked": len(rows)}
