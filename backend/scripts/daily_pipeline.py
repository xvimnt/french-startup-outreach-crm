import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402


def main() -> None:
    client = TestClient(app)
    collect_res = client.post(
        "/api/collectors/yc-france",
        json={"limit": 50, "enrich_gouv": True, "dry_run": False},
    )
    collect_res.raise_for_status()
    collect_data = collect_res.json()

    yc_li_res = client.post("/api/collectors/enrich-yc-linkedin?limit=100")
    yc_li_res.raise_for_status()
    yc_li_data = yc_li_res.json()

    draft_res = client.post("/api/outreach/generate-drafts")
    draft_res.raise_for_status()
    draft_data = draft_res.json()

    stats_res = client.get("/api/stats")
    stats_res.raise_for_status()
    stats = stats_res.json()

    print(
        f"Daily Pipeline Complete | "
        f"New companies: {collect_data['inserted_companies']} | "
        f"New contacts: {collect_data['inserted_contacts']} | "
        f"YC LinkedIn updated/added: {yc_li_data['updated_contacts']}/{yc_li_data['added_contacts']} | "
        f"New drafts: {draft_data['generated']} | "
        f"Totals -> companies={stats['total_companies']}, drafted={stats['drafted']}, sent={stats['sent']}"
    )


if __name__ == "__main__":
    main()
