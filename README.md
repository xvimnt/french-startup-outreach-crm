# Cold Reach CRM · France Startups

Mini-CRM con **FastAPI + Supabase + Next.js** para recopilar startups en Francia (foco en inglés / tech / AI), enriquecer dirigentes desde la API pública francesa (`recherche-entreprises.api.gouv.fr`), extraer LinkedIn de fundadores desde Y Combinator, enriquecer emails con Hunter.io y generar borradores personalizados desde tu CV.

## 1. Base de datos (Supabase)

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/dashboard).
2. Ejecuta el SQL de `supabase/migrations/001_initial_schema.sql` en el **SQL Editor** de Supabase.
3. Copia `backend/.env.example` a `backend/.env` y rellena `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y opcionalmente `HUNTER_API_KEY`.

## 2. Backend (FastAPI)

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

## 3. Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```
