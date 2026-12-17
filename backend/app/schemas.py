from typing import Literal, Optional
from pydantic import BaseModel, Field

EmailStatus = Literal["missing", "guessed", "verified", "bounced"]
OutreachStatus = Literal["pending", "drafted", "sent", "replied", "interview", "rejected", "archived"]
OutreachChannel = Literal["email", "linkedin"]
RoleCategory = Literal["cto", "eng_manager", "ceo", "talent_tech", "external_recruiter", "other"]


class LeadCreate(BaseModel):
    company_name: str = Field(min_length=1)
    website: Optional[str] = None
    domain: Optional[str] = None
    description: Optional[str] = None
    city: Optional[str] = None
    industry: Optional[str] = None
    english_friendly: bool = True
    source: str = "manual"
    source_url: Optional[str] = None
    batch_or_stage: Optional[str] = None
    team_size: Optional[int] = None
    contact_name: str = Field(min_length=1)
    contact_role: Optional[str] = "CTO"
    role_category: RoleCategory = "cto"
    email: Optional[str] = None
    email_status: EmailStatus = "missing"
    linkedin_url: Optional[str] = None


class ContactUpdate(BaseModel):
    full_name: Optional[str] = None
    role: Optional[str] = None
    role_category: Optional[RoleCategory] = None
    email: Optional[str] = None
    email_status: Optional[EmailStatus] = None
    linkedin_url: Optional[str] = None


class OutreachUpdate(BaseModel):
    status: Optional[OutreachStatus] = None
    subject: Optional[str] = None
    body: Optional[str] = None
    channel: Optional[OutreachChannel] = None
    notes: Optional[str] = None


class CollectorRunRequest(BaseModel):
    limit: int = Field(default=25, ge=1, le=200)
    enrich_gouv: bool = True
    dry_run: bool = False
