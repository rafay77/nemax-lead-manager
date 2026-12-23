# Nemax lead manager

Internal sales CRM: rep call queue, leads, board, clients, contracts, invoices, admin dashboard.
Next.js 16 on Vercel + Supabase (free plan). Database schema: `supabase/001_schema.sql`.

Env vars (Vercel > Settings > Environment Variables): see `.env.example`.
Backups: admin > Settings > Download full backup. The free database keeps none.

## Designed PK contract and invoice
`src/lib/pkdocs/templates.js` and `public/pkdocs/` are copied from `/mnt/project-files/sales-collateral/pk/client-docs/` (project files).
When the wording changes there, copy `templates.js` and `assets/*` here again. Starter, Growth and Max clients get the designed contract; Custom plans use the plain-text template in Settings.
