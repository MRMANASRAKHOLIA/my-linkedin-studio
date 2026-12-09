# Backup & Disaster Recovery — My LinkedIn Studio

_Last verified: 2026-12-08 · Owner: Manas Rakholia · Database: Supabase (Postgres 15+, project ref in Vercel env `NEXT_PUBLIC_SUPABASE_URL`)_

Every claim below is marked with how it was verified. Nothing is listed as
"functional" without evidence.

---

## 1. What exists (verified)

### 1.1 WAL archiving — ACTIVE (verified via SQL)

```
archive_mode    = on  (source: configuration file)
wal_level       = logical
max_wal_senders = 5
pg_stat_archiver: 256+ WAL segments archived, 0 failed,
                  last_archived_time = current (checked 2026-12-08)
```

Supabase ships WAL continuously as part of its physical backup / PITR
pipeline. **What this does NOT prove:** that a PITR restore can be *initiated
from this account's plan* — the restore UI and retention window depend on the
project's plan (free tier officially has **no** automated dashboard backups;
Supabase docs recommend CLI dumps for free-tier projects). Restoring from the
WAL pipeline is therefore **UNVERIFIED — check Dashboard → Database →
Backups for a "Point-in-time recovery" entry; if absent, rely on §1.2.**

### 1.2 Logical dump — VERIFIED RESTORABLE (restore drill)

| Step | Result |
|---|---|
| Tool | `pg_dump` / `pg_restore` 17.6 (custom format `-Fc`) |
| Dump size | 548 KB (full database: `public` + `auth` + `storage` + `realtime` schemas) |
| Drill environment | isolated database `restore_drill_20261207` on the same cluster (never touches production) |
| Restore errors | 3 — ALL on Supabase-managed internals: `vault.secrets` (permission denied) and 2× `realtime.list_changes` `SET log_min_messages` (permission denied). **Zero errors on application data.** |
| Row-count validation | **All 16 `public` tables byte-identical** source vs drill (back-to-back dump→restore→compare) |
| `auth.users` | identical count source vs drill |
| RLS | 16/16 `public` tables still have RLS enabled in the restored copy |
| Referential spot-checks | `scheduled_posts→post_drafts` 7/7 resolvable, `published_posts→post_drafts` 5/5 resolvable |

**A retained backup exists:** `backups/my-linkedin-studio/backup-20261208-101604.dump`
(548 KB, taken 2026-12-08). Copy it off-machine (external drive / cloud) —
a backup on one laptop is not a backup.

---

## 2. RPO / RTO (measured, not estimated)

| Metric | Value | Basis |
|---|---|---|
| **RPO — logical backup path** | ≤ time since last retained dump. Current cadence: **manual / before-migration** (last: 2026-12-08). Recommend weekly + always before a migration. | measured |
| **RPO — WAL pipeline** | minutes (WAL archived continuously) | verified archiving active; restore path unverified (§1.1) |
| **RTO — dump → restore → validate** | **~2.5 minutes** observed: `pg_dump` 51 s + `pg_restore` 93 s + validation 1 s (13–16 MB database, same-region connection) | measured 2026-12-08 |
| **Backup frequency** | On-demand (manual). No automated scheduled dump exists yet — see §5. | actual |
| **Retention** | App-side: `app_events` 30 days (self-pruning in cron). Local dumps: keep the newest N per your off-site policy (recommend ≥4 weekly). Supabase dashboard backups: N/A on free tier (unverified for this project — §1.1). | actual |

---

## 3. Recovery procedure (step-by-step)

1. **Take production traffic into account** — announce/quiet window if possible.
2. Pick a dump: `backups/my-linkedin-studio/backup-*.dump` (or re-dump now:
   `pg_dump --no-owner --no-privileges -Fc -f backup-<date>.dump` with the
   connection string from the team password manager).
3. Create an isolated target: `createdb restore_target_<date>` (do **not**
   drop/overwrite production).
4. `pg_restore --no-owner --no-privileges --dbname=restore_target_<date> backup-<date>.dump`
5. Validate (as in the drill):
   - row counts for all 16 `public` tables match the source snapshot;
   - `select count(*) from auth.users;` matches;
   - RLS: every `public` table has `relrowsecurity = true`;
   - `select count(*) from rate_limits;` sanity check.
6. Only after validation: promote by rotating schemas (restore into a fresh
   cluster/schema and repoint `NEXT_PUBLIC_SUPABASE_URL`), or restore over
   production **only with explicit owner authorization** (destructive).
7. Post-recovery: run the Playwright suite (`npx playwright test`) and check
   `/api/admin/health` for critical alerts.

Expected restore errors (safe to ignore, do not retry-loop):
`permission denied for table secrets`, `permission denied to set parameter
"log_min_messages"` — Supabase-managed objects, not application data.

---

## 4. Migration safety & rollback

- Migrations live in `migrations/001…009_*.sql`, applied manually in order
  via `psql -f`. They are **forward-only** with `create table if not exists` /
  idempotent guards where possible.
- **Before applying a migration:** take a dump (§3 step 2) — this is the
  rollback point.
- **Rollback procedure:** write the inverse SQL (e.g. `drop table if exists
  app_events;` for 009) in a new numbered file — never edit an applied
  migration. For data-changing migrations, restore the pre-migration dump
  into an isolated DB first to confirm the inverse is safe.
- Post-migration validation: the Playwright suite + row-count spot checks.
- Destructive SQL against production requires explicit owner authorization
  (project rule).

---

## 5. Known limitations / open items

| # | Item | Status |
|---|---|---|
| 1 | Automated scheduled dumps (e.g. weekly `pg_dump` → off-site) | **Recommended, not implemented** — requires a scheduled job with dump storage (would need a durable bucket + cron; approval needed for scope) |
| 2 | PITR restore UI availability on this plan | **Unverified** — needs a look at Dashboard → Database → Backups (or Supabase support) |
| 3 | Backup file off-site copy | Local retained copy exists; off-site copy is the owner's action item |
| 4 | `vault.secrets` / realtime function not restorable via CLI | Known Supabase-managed limitation; no application dependency on them |
| 5 | GoTrue (auth) config lives outside the DB dump (Site URL, SMTP) | Not covered by DB restore — re-check Auth settings after a full-cluster recovery |
