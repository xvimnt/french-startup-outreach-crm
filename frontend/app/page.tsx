"use client";

import { useCallback, useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

type EmailStatus = "missing" | "guessed" | "verified" | "bounced";
type RoleCategory =
  | "cto"
  | "eng_manager"
  | "ceo"
  | "talent_tech"
  | "external_recruiter"
  | "other";
type OutreachStatus =
  | "pending"
  | "drafted"
  | "sent"
  | "replied"
  | "interview"
  | "rejected"
  | "archived";

interface Lead {
  contact_id: string;
  full_name: string;
  role: string | null;
  role_category: RoleCategory;
  email: string | null;
  email_status: EmailStatus;
  linkedin_url: string | null;
  company: {
    id: string;
    name: string;
    domain: string | null;
    website: string | null;
    description: string | null;
    city: string | null;
    industry: string | null;
    source: string;
    batch_or_stage: string | null;
    team_size: number | null;
    size_bucket: "unknown" | "small" | "medium" | "scaleup";
    siren: string | null;
  };
  outreach: {
    id: string;
    status: OutreachStatus;
    subject: string | null;
    body: string | null;
    channel: "email" | "linkedin";
    notes: string | null;
    sent_at: string | null;
    replied_at: string | null;
  };
}

interface Stats {
  total_companies: number;
  total_contacts: number;
  emails_found: number;
  pending: number;
  drafted: number;
  sent: number;
  replied: number;
  interview: number;
}

const OUTREACH_STATUSES: { value: OutreachStatus; label: string }[] = [
  { value: "pending", label: "Pendiente" },
  { value: "drafted", label: "Borrador" },
  { value: "sent", label: "Enviado" },
  { value: "replied", label: "Respondió" },
  { value: "interview", label: "Entrevista" },
  { value: "rejected", label: "Descartado" },
  { value: "archived", label: "Archivado" },
];

const ROLE_CATEGORIES: { value: RoleCategory; label: string; badge: string }[] = [
  { value: "cto", label: "CTO", badge: "bg-indigo-100 text-indigo-800" },
  { value: "eng_manager", label: "VP Eng / EM", badge: "bg-violet-100 text-violet-800" },
  { value: "ceo", label: "CEO / Founder", badge: "bg-sky-100 text-sky-800" },
  { value: "talent_tech", label: "Talent Tech", badge: "bg-teal-100 text-teal-800" },
  { value: "external_recruiter", label: "Cabinet Tech", badge: "bg-orange-100 text-orange-800" },
  { value: "other", label: "Otro", badge: "bg-slate-100 text-slate-700" },
];

const EMAIL_BADGE: Record<EmailStatus, string> = {
  missing: "bg-slate-100 text-slate-600",
  guessed: "bg-amber-100 text-amber-800",
  verified: "bg-emerald-100 text-emerald-800",
  bounced: "bg-rose-100 text-rose-800",
};

const SIZE_STRATEGY: Record<string, { label: string; hint: string }> = {
  small: { label: "<25", hint: "Prioriza CEO + CTO" },
  medium: { label: "25–50", hint: "Prioriza CTO" },
  scaleup: { label: "50+", hint: "VP Eng / EM + Talent Tech" },
  unknown: { label: "Size ?", hint: "CTO / Founder" },
};

function buildTemplate(roleCat: RoleCategory, companyName: string, contactName: string): { subject: string; body: string } {
  const firstName = contactName.split(" ")[0] || "there";
  if (roleCat === "ceo") {
    return {
      subject: `Shipping AI + UI/UX faster at ${companyName}`,
      body: `Hi ${firstName},\n\nI've been following what you're building at ${companyName} and love the product direction.\n\nI'm a Full-Stack & AI Engineer with 6 years of production experience (Python/FastAPI, LLM integrations, and UI/UX) speaking EN/FR/ES, available starting April. At an early-stage team, I can own both the AI backend and user-facing product end-to-end so you ship faster without hiring two separate profiles.\n\nWould you be open to a quick 15-min chat in January?\n\nBest,\nJavier`,
    };
  }
  if (roleCat === "talent_tech" || roleCat === "external_recruiter") {
    return {
      subject: `AI & Full-Stack Engineer (6y exp · Available April · Passeport Talent) — ${companyName}`,
      body: `Hi ${firstName},\n\nI'm reaching out regarding engineering roles at ${companyName}:\n- 6 years of production software & UI/UX experience (Python/FastAPI, Next.js, LLM integration)\n- Fluent in English, French, and Spanish\n- Available starting April in France, eligible for changement de statut / Passeport Talent\n\nHappy to share my CV or jump on a quick call if you have matching openings.\n\nBest,\nJavier`,
    };
  }
  return {
    subject: `AI & Full-Stack Engineer (6y prod exp) — ${companyName}`,
    body: `Hi ${firstName},\n\nI came across ${companyName} and really liked how you're approaching [specific product/architecture detail].\n\nI'm an AI & Full-Stack Engineer with 6 years of production experience (Python/FastAPI, Next.js, LLM workflows, and UI/UX) based in France and available from April. I'd love to contribute directly to your engineering velocity without needing hand-holding.\n\nOpen to a brief technical chat in January?\n\nBest,\nJavier`,
  };
}

export default function DashboardPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [supabaseReady, setSupabaseReady] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [collecting, setCollecting] = useState<boolean>(false);
  const [generatingDrafts, setGeneratingDrafts] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const [query, setQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [roleFilter, setRoleFilter] = useState<string>("");

  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [draftRoleCat, setDraftRoleCat] = useState<RoleCategory>("cto");
  const [draftChannel, setDraftChannel] = useState<"email" | "linkedin">("email");
  const [draftEmail, setDraftEmail] = useState<string>("");
  const [draftEmailStatus, setDraftEmailStatus] = useState<EmailStatus>("missing");
  const [draftSubject, setDraftSubject] = useState<string>("");
  const [draftBody, setDraftBody] = useState<string>("");
  const [draftNotes, setDraftNotes] = useState<string>("");
  const [savingModal, setSavingModal] = useState<boolean>(false);
  const [hunterLoading, setHunterLoading] = useState<boolean>(false);

  const [addingForCompany, setAddingForCompany] = useState<Lead["company"] | null>(null);
  const [newContactName, setNewContactName] = useState<string>("");
  const [newContactRole, setNewContactRole] = useState<string>("CTO");
  const [newRoleCat, setNewRoleCat] = useState<RoleCategory>("cto");
  const [newEmail, setNewEmail] = useState<string>("");
  const [newLinkedIn, setNewLinkedIn] = useState<string>("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const healthRes = await fetch(`${API_URL}/health`);
      if (!healthRes.ok) throw new Error("Backend no disponible");
      const health = await healthRes.json();
      setSupabaseReady(Boolean(health.supabase_configured));
      if (!health.supabase_configured) {
        setLoading(false);
        return;
      }

      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (roleFilter) params.set("role_category", roleFilter);
      if (query.trim()) params.set("q", query.trim());

      const [statsRes, leadsRes] = await Promise.all([
        fetch(`${API_URL}/api/stats`),
        fetch(`${API_URL}/api/leads?${params.toString()}`),
      ]);

      if (!statsRes.ok || !leadsRes.ok) {
        const detail = await leadsRes.text();
        throw new Error(detail || "Error cargando datos");
      }

      setStats(await statsRes.json());
      const leadsData = await leadsRes.json();
      setLeads(leadsData.leads || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de conexión con FastAPI");
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter, roleFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCollectYC = async () => {
    setCollecting(true);
    setBannerMsg(null);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/collectors/yc-france`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 25, enrich_gouv: true, dry_run: false }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setBannerMsg(
        `Importación lista: ${data.inserted_companies} startups nuevas, ${data.inserted_contacts} contactos añadidos (${data.skipped_existing_companies} ya existían).`
      );
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error ejecutando recolector");
    } finally {
      setCollecting(false);
    }
  };

  const handleGenerateDrafts = async () => {
    setGeneratingDrafts(true);
    setBannerMsg(null);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/outreach/generate-drafts`, {
        method: "POST",
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setBannerMsg(
        `Borradores generados desde tu CV: ${data.generated} mensajes listos para revisar.`
      );
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error generando borradores");
    } finally {
      setGeneratingDrafts(false);
    }
  };

  const handleStatusChange = async (outreachId: string, newStatus: OutreachStatus) => {
    try {
      const res = await fetch(`${API_URL}/api/outreach/${outreachId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error(await res.text());
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error actualizando estado");
    }
  };

  const openModal = (lead: Lead) => {
    setEditingLead(lead);
    setDraftRoleCat(lead.role_category || "other");
    setDraftChannel(lead.outreach.channel || "email");
    setDraftEmail(lead.email || "");
    setDraftEmailStatus(lead.email_status || "missing");
    setDraftSubject(
      lead.outreach.subject ||
        buildTemplate(lead.role_category || "other", lead.company.name, lead.full_name).subject
    );
    setDraftBody(lead.outreach.body || "");
    setDraftNotes(lead.outreach.notes || "");
  };

  const applyTemplate = () => {
    if (!editingLead) return;
    const tpl = buildTemplate(draftRoleCat, editingLead.company.name, editingLead.full_name);
    setDraftSubject(tpl.subject);
    setDraftBody(tpl.body);
  };

  const saveModal = async () => {
    if (!editingLead) return;
    setSavingModal(true);
    try {
      await fetch(`${API_URL}/api/contacts/${editingLead.contact_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role_category: draftRoleCat,
          email: draftEmail.trim() || null,
          email_status: draftEmail.trim() ? draftEmailStatus : "missing",
        }),
      });

      await fetch(`${API_URL}/api/outreach/${editingLead.outreach.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: draftChannel,
          subject: draftSubject,
          body: draftBody,
          notes: draftNotes,
          status:
            draftBody.trim() && editingLead.outreach.status === "pending"
              ? "drafted"
              : editingLead.outreach.status,
        }),
      });

      setEditingLead(null);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error guardando cambios");
    } finally {
      setSavingModal(false);
    }
  };

  const handleHunterFindOne = async () => {
    if (!editingLead) return;
    setHunterLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_URL}/api/collectors/enrich-hunter?contact_id=${editingLead.contact_id}`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      if (data.results && data.results.length > 0) {
        const hit = data.results[0];
        setDraftEmail(hit.email);
        setDraftEmailStatus(hit.email_status);
        await fetchData();
      } else {
        setError("Hunter.io no encontró un email para este contacto/dominio.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error consultando Hunter.io");
    } finally {
      setHunterLoading(false);
    }
  };

  const saveSecondContact = async () => {
    if (!addingForCompany || !newContactName.trim()) return;
    setSavingModal(true);
    try {
      const res = await fetch(`${API_URL}/api/leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_name: addingForCompany.name,
          website: addingForCompany.website,
          domain: addingForCompany.domain,
          contact_name: newContactName.trim(),
          contact_role: newContactRole.trim() || "CTO",
          role_category: newRoleCat,
          email: newEmail.trim() || null,
          linkedin_url: newLinkedIn.trim() || null,
          source: "double_touch",
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      setAddingForCompany(null);
      setNewContactName("");
      setNewEmail("");
      setNewLinkedIn("");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error añadiendo contacto");
    } finally {
      setSavingModal(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              Cold Reach CRM · France Startups
            </h1>
            <p className="text-sm text-slate-500">
              Estrategia por tamaño + Doble Toque (CTO/EM · CEO · Talent Tech · 3 idiomas)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleGenerateDrafts}
              disabled={generatingDrafts || !supabaseReady}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {generatingDrafts ? "Generando..." : "Generar borradores (CV)"}
            </button>
            <button
              onClick={handleCollectYC}
              disabled={collecting || !supabaseReady}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {collecting ? "Importando YC Francia..." : "+ Importar YC Francia (25)"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        {!supabaseReady && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <strong>Falta la clave de Supabase:</strong> Añade{" "}
            <code className="rounded bg-amber-100 px-1">SUPABASE_SERVICE_ROLE_KEY</code> en{" "}
            <code className="rounded bg-amber-100 px-1">backend/.env</code> (el proyecto y la URL ya están configurados).
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}

        {bannerMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            {bannerMsg}
          </div>
        )}

        {stats && (
          <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Startups" value={stats.total_companies} />
            <StatCard label="Emails listos" value={stats.emails_found} />
            <StatCard label="Pendientes" value={stats.pending} />
            <StatCard label="Borradores" value={stats.drafted} />
            <StatCard label="Enviados" value={stats.sent} />
            <StatCard
              label="Respuestas / Entrev."
              value={stats.replied + stats.interview}
            />
          </section>
        )}

        <section className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar startup, contacto, dominio o sector..."
            className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          >
            <option value="">Todos los roles</option>
            {ROLE_CATEGORIES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          >
            <option value="">Todos los estados</option>
            {OUTREACH_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            onClick={fetchData}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Refrescar
          </button>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Startup · Tamaño</th>
                  <th className="px-4 py-3">Contacto · Rol</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Cargando leads...
                    </td>
                  </tr>
                ) : leads.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No hay leads todavía. Haz clic en &ldquo;+ Importar YC Francia (25)&rdquo; para empezar.
                    </td>
                  </tr>
                ) : (
                  leads.map((lead) => {
                    const roleMeta =
                      ROLE_CATEGORIES.find((r) => r.value === lead.role_category) ||
                      ROLE_CATEGORIES[5];
                    const sizeMeta =
                      SIZE_STRATEGY[lead.company.size_bucket || "unknown"] ||
                      SIZE_STRATEGY.unknown;

                    return (
                      <tr key={lead.contact_id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-900">
                            <span>{lead.company.name}</span>
                            {lead.company.batch_or_stage && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                                {lead.company.batch_or_stage}
                              </span>
                            )}
                            <span
                              title={sizeMeta.hint}
                              className="rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700"
                            >
                              {lead.company.team_size ? `${lead.company.team_size} pers.` : sizeMeta.label} · {sizeMeta.hint}
                            </span>
                          </div>
                          {lead.company.website && (
                            <a
                              href={lead.company.website}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-blue-600 hover:underline"
                            >
                              {lead.company.domain || lead.company.website}
                            </a>
                          )}
                          {lead.company.description && (
                            <p className="mt-1 line-clamp-2 max-w-xs text-xs text-slate-500">
                              {lead.company.description}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="font-medium text-slate-800">{lead.full_name}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${roleMeta.badge}`}
                            >
                              {roleMeta.label}
                            </span>
                            <span className="text-xs text-slate-500">{lead.role || "—"}</span>
                            {lead.linkedin_url && (
                              <a
                                href={lead.linkedin_url}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-100"
                              >
                                LinkedIn ↗
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="text-xs font-mono text-slate-800">
                            {lead.email || "—"}
                          </div>
                          <span
                            className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              EMAIL_BADGE[lead.email_status]
                            }`}
                          >
                            {lead.email_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <select
                            value={lead.outreach.status}
                            onChange={(e) =>
                              handleStatusChange(
                                lead.outreach.id,
                                e.target.value as OutreachStatus
                              )
                            }
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                          >
                            {OUTREACH_STATUSES.map((s) => (
                              <option key={s.value} value={s.value}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          <div className="flex justify-end gap-1.5">
                            <button
                              onClick={() => openModal(lead)}
                              className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              Editar / Email
                            </button>
                            <button
                              onClick={() => setAddingForCompany(lead.company)}
                              title="Añadir CTO, EM o Talent Acquisition para Doble Toque"
                              className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                            >
                              + Doble toque
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {editingLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">
                  {editingLead.company.name} — {editingLead.full_name}
                </h2>
                <p className="mb-4 text-xs text-slate-500">{editingLead.role}</p>
              </div>
              <button
                onClick={applyTemplate}
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
              >
                Plantilla según rol
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Categoría de rol
                  </label>
                  <select
                    value={draftRoleCat}
                    onChange={(e) => setDraftRoleCat(e.target.value as RoleCategory)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {ROLE_CATEGORIES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Canal
                  </label>
                  <select
                    value={draftChannel}
                    onChange={(e) => setDraftChannel(e.target.value as "email" | "linkedin")}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="email">Email</option>
                    <option value="linkedin">LinkedIn</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <div className="mb-1 flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-600">
                      Email del contacto
                    </label>
                    <button
                      type="button"
                      onClick={handleHunterFindOne}
                      disabled={hunterLoading}
                      className="text-xs font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                    >
                      {hunterLoading ? "Buscando..." : "Buscar con Hunter.io"}
                    </button>
                  </div>
                  <input
                    type="email"
                    value={draftEmail}
                    onChange={(e) => setDraftEmail(e.target.value)}
                    placeholder="cto@startup.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Estado email
                  </label>
                  <select
                    value={draftEmailStatus}
                    onChange={(e) => setDraftEmailStatus(e.target.value as EmailStatus)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="missing">missing</option>
                    <option value="guessed">guessed</option>
                    <option value="verified">verified</option>
                    <option value="bounced">bounced</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Asunto (Subject)
                </label>
                <input
                  type="text"
                  value={draftSubject}
                  onChange={(e) => setDraftSubject(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Cuerpo del mensaje
                </label>
                <textarea
                  rows={6}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  placeholder="Pulsa 'Plantilla según rol' arriba para generar un borrador adaptado..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Notas internas
                </label>
                <input
                  type="text"
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  placeholder="Ej. Doble toque: enviado a Talent + CTO el 6 de enero"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setEditingLead(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                onClick={saveModal}
                disabled={savingModal}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {savingModal ? "Guardando..." : "Guardar cambios"}
              </button>
            </div>
          </div>
        </div>
      )}

      {addingForCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold">
              + Contacto en {addingForCompany.name}
            </h2>
            <p className="mb-4 text-xs text-slate-500">
              Añade un CTO, Engineering Manager o Talent Acquisition para coordinar el doble toque.
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Nombre completo</label>
                <input
                  type="text"
                  value={newContactName}
                  onChange={(e) => setNewContactName(e.target.value)}
                  placeholder="Ej. Marie Dupont"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Categoría</label>
                  <select
                    value={newRoleCat}
                    onChange={(e) => setNewRoleCat(e.target.value as RoleCategory)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {ROLE_CATEGORIES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Cargo exacto</label>
                  <input
                    type="text"
                    value={newContactRole}
                    onChange={(e) => setNewContactRole(e.target.value)}
                    placeholder="CTO / Talent Tech"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Email (opcional)</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="marie@startup.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">LinkedIn URL (opcional)</label>
                <input
                  type="url"
                  value={newLinkedIn}
                  onChange={(e) => setNewLinkedIn(e.target.value)}
                  placeholder="https://linkedin.com/in/..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setAddingForCompany(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                onClick={saveSecondContact}
                disabled={savingModal || !newContactName.trim()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {savingModal ? "Añadiendo..." : "Añadir contacto"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-slate-900">{value}</div>
    </div>
  );
}
