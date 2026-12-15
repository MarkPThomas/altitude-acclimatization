# Sync Design — Altitude App + Spanish App

Both apps: offline-first PWA, IndexedDB is source of truth on device.
Sync is an enhancement, never a requirement in the field.

## Principles
- Every record: `id` (UUIDv4, client-generated), `createdAt`, `updatedAt` (ISO, ms), `deletedAt` (tombstone, nullable), `deviceId`.
- Writes go to IndexedDB first, then an outbox queue (`syncQueue` store).
- On `online` event / app open / manual Sync button: push outbox, pull changes since `lastSyncAt`, merge, clear acked outbox entries.
- Idempotent upserts by `id` — retrying a push is always safe.
- Export/import JSON + CSV works with no backend at all (v1 shipping state).

## Conflict rules
- Altitude log entries: append-mostly. Last-write-wins by `updatedAt` per record; tombstone wins over older edit. No field-level merge needed.
- Spanish progress: per-card state (`ease`, `intervalDays`, `dueAt`, `reps`, `lapses`). LWW by `updatedAt`; worst case a review is replayed. Acceptable.
- Clock skew: server stores `serverReceivedAt`; if client `updatedAt` is >5 min in future, clamp. Single user, low risk.

## Backend options
| Option | Pros | Cons |
|---|---|---|
| **Supabase** (Postgres + REST + auth) | Free tier ample; row-level security per user; plain SQL tables mirror records; JS client or raw fetch | Another account; free project pauses after inactivity (restore is one click) |
| Firebase Firestore | Mature offline SDK | Vendor lock, document model, SDK weight, pricing opacity |
| GitHub repo as store (JSON file via API) | No new service; versioned | Token on phone, merge conflicts, rate limits, poor for frequent small writes. Good for backup/export, bad as live sync |
| Self-host (small VPS / home server + SQLite + tiny API) | Full control | Uptime, TLS, backups are Mark's problem; unreachable if home network down |
| Google Drive/Sheets via existing connector | Already connected | Not a real sync API from phone PWA; OAuth scope friction |

## Recommendation
**Supabase**, one project, two tables (`altitude_entries`, `spanish_progress`) + `user_id` RLS. Auth: email magic link (no password to type at altitude). PWA uses fetch against PostgREST — no SDK needed, keeps offline bundle small.
Interim v1 (tonight's scaffold): local-only + export/import. Sync module stubbed behind `sync.js` interface so backend choice doesn't block field use.

## Security / privacy
- Altitude entries are health data: private repo, RLS on, no analytics, no third-party CDN in either app.
- Anon key in PWA is fine with RLS; service-role key never ships.
- Tombstones retained 90 days, then hard-deleted server-side.

## PWA vs native
PWA first: installable on Samsung/Android Chrome, offline via service worker, no Play Store, instant updates, same code tests in Node.
Native (Kotlin/Flutter) only if: background sync reliability, Bluetooth pulse-oximeter pairing, or Play Store distribution becomes a goal. Speech recognition in PWA depends on Chrome's implementation — test on Mark's S24; native is fallback for speaking drills.

## Implemented (Dec 14, 2026)
`sync.js`: record envelope (UUID/createdAt/updatedAt/deletedAt/deviceId), LWW merge with tombstone rules, IndexedDB-persisted outbox (deduped, acked on push), `LocalOnlyAdapter` default, config-gated `SupabaseAdapter` (PostgREST fetch, disabled until project + anon key + table supplied; no keys in repo). Export bundle includes tombstones + outbox state; sync status shown in UI (mode + pending count). Backend creation deferred to Mark.
