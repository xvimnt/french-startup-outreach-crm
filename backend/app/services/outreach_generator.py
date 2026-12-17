import json
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

CV_PATH = Path(__file__).resolve().parents[2] / "data" / "cv_profile.json"


def load_cv_profile() -> Dict[str, Any]:
    with CV_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def _pick_relevant_metric(company: Dict[str, Any], cv: Dict[str, Any]) -> str:
    text = f"{company.get('industry') or ''} {company.get('description') or ''}".lower()
    metrics = {m["tag"]: m["summary"] for m in cv.get("key_metrics", [])}

    if any(k in text for k in ("design", "ui", "ux", "health", "medical", "visual", "consumer")):
        return metrics.get("ui_ux_ai", "")
    if any(k in text for k in ("agent", "copilot", "search", "document", "workflow", "automation")):
        return metrics.get("llm_agents", "")
    if any(k in text for k in ("infra", "api", "cloud", "data", "security", "monitoring", "devops", "platform")):
        return metrics.get("backend_perf", "")
    return metrics.get("ai_pipeline", "")


def _build_hook(company: Dict[str, Any]) -> str:
    name = company.get("name") or "your team"
    desc = (company.get("description") or "").strip()
    if desc:
        first_sentence = desc.split(".")[0].strip()
        if len(first_sentence) > 110:
            first_sentence = first_sentence[:107].rstrip() + "..."
        return f"I've been following {name} — especially your focus on {first_sentence[0].lower() + first_sentence[1:] if len(first_sentence) > 1 else first_sentence}."
    industry = company.get("industry") or "AI & software"
    return f"I've been following what {name} is building in {industry} from Paris."


def generate_cold_message(
    company: Dict[str, Any],
    contact: Dict[str, Any],
    cv: Optional[Dict[str, Any]] = None,
) -> Tuple[str, str]:
    cv = cv or load_cv_profile()
    company_name = company.get("name") or "your startup"
    full_name = (contact.get("full_name") or "").strip()
    first_name = (contact.get("first_name") or "").strip()
    if not first_name and full_name and "Founder/CEO" not in full_name:
        first_name = full_name.split(" ")[0].title()
    greeting = f"Hi {first_name}," if first_name else f"Hi {company_name} team,"

    role_cat = contact.get("role_category") or "other"
    hook = _build_hook(company)
    metric = _pick_relevant_metric(company, cv)

    if role_cat == "ceo":
        subject = f"Shipping AI + UI/UX faster at {company_name}"
        body = (
            f"{greeting}\n\n"
            f"{hook}\n\n"
            f"I'm Javier, a Paris-based Full-Stack & AI Engineer (6 yrs prod exp, EN/FR/ES C1) available from April 2027 (with Master's alternance option). "
            f"Recently, I {metric[0].lower() + metric[1:] if metric else 'shipped LLM systems in production with FastAPI and Next.js.'}\n\n"
            f"For a lean team like {company_name}, I can own both LLM pipelines and UI/UX end-to-end so you ship faster without hiring two profiles.\n\n"
            f"Open to a 15-min call in January to see if I can help?\n\n"
            f"Best,\nJavier Monterroso\nhttps://xvimnt.ai.studio | https://linkedin.com/in/xvimnt"
        )
    elif role_cat in ("talent_tech", "external_recruiter"):
        subject = f"Sr. Full-Stack & AI Engineer (6y exp · EN/FR/ES · April 2027) — {company_name}"
        body = (
            f"{greeting}\n\n"
            f"{hook}\n\n"
            f"Quick summary of my profile for {company_name}'s tech roadmap:\n"
            f"- 6+ years in production (Python/FastAPI, Next.js, OpenAI/LangChain, UI/UX)\n"
            f"- Recent impact: {metric}\n"
            f"- Fluent in English, French (C1), and Spanish · Based in Paris, available April 2027 (changement de statut / Master's alternance eligible)\n\n"
            f"Could we schedule a brief 15-min call in January?\n\n"
            f"Best,\nJavier Monterroso\nhttps://xvimnt.ai.studio | https://linkedin.com/in/xvimnt"
        )
    else:
        subject = f"6y Full-Stack & AI Engineer (-40% LLM latency) — {company_name}"
        body = (
            f"{greeting}\n\n"
            f"{hook}\n\n"
            f"I'm a Paris-based Senior Full-Stack & AI Engineer (6 yrs prod exp, Python/FastAPI, Next.js, LLMs, EN/FR/ES C1) available from April 2027. "
            f"Most recently, I {metric[0].lower() + metric[1:] if metric else 'built production conversational AI and FastAPI backends.'}\n\n"
            f"I'd love to bring that production velocity directly to {company_name}'s engineering team.\n\n"
            f"Would you be open to a quick 15-min technical chat in January?\n\n"
            f"Best,\nJavier Monterroso\nhttps://xvimnt.ai.studio | https://linkedin.com/in/xvimnt"
        )

    return subject, body
