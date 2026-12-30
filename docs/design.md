# Norn — Technical Design

| | |
|---|---|
| **Status** | In review |
| **Author** | Jonathan Mecham (with Claude) |
| **Reviewers** | Claude (mentor) |
| **Last updated** | 2026-12-04 |
| **Requirements** | [`requirements.md`](requirements.md) v1.0 |
| **Design board** | [Norn — Design Board](https://claude.ai/artifact/5xBtG5huUSCtXFfRGBZjTv) |

This document says **how** Norn is built and **why this way** instead of the alternatives. Design choices cite the requirement IDs they serve. Points still uncertain are marked **(?)**.

---

## 1. Context & scope

Norn is a personal, desktop-first kanban web app: members organize **Quests** into **Sagas** and move them through **Skuld → Verdandi → Urd**, with a backlog, a Today view, and quick capture. It's also a portfolio piece, so engineering quality is a first-class requirement (G6). This design covers **requirements v1.0** and every Must and Should in it. Could items are covered where they shape the design (bulk moves, the progress bar).

**This doc decides** the architecture, data model, API, ordering algorithm, security model, testing strategy, and deployment. **It leaves to other places:** visual styling (the design board), exact copy, and the step-by-step operations procedures (`docs/runbook.md`, written during M5).

## 2. Design goals & constraints

In priority order. When two conflict, the higher one wins:

1. **Correct under concurrency.** No lost or silently reverted changes (NFR-DATA-01/02, FR-BOARD-07). → §7, §6.4
2. **Secure and isolated.** One member can never see another's data (NFR-SEC-*). → §5.5, §8
3. **Testable at every layer.** Every Must requirement is provable by an automated test (QR-TEST-*). → §10.3, §12
4. **Simple to operate solo.** One server, one image, documented procedures, nothing to babysit (C3, Operator persona). → §3, §13
5. **Cheap to run.** At most about US$10/month (C4). → §3.2, §13
6. **Fast and fluid on desktop.** Instant moves and keyboard-first use (NFR-PERF-*, FR-KEYS-*). → §7.8, §9

**Deliberately not optimized for:** horizontal scaling, high availability beyond 99% (NFR-REL-04), real-time collaboration, offline use, multiple regions, or a microservice split. With 1–3 real members (A5), each of those would add cost and moving parts while solving no problem Norn has. The modular structure (§3.1) keeps the door open if that ever changes.

## 3. Architecture overview

### 3.1 Shape: a modular monolith

Norn is **one ASP.NET Core API** (`Norn.Api`), **one React single-page app** (SPA), and **one PostgreSQL server**, all running in Docker Compose on a single Hostinger VPS (A1, A2).

Inside the API, code is organized by **feature module**, not by technical layer:

| Module | Owns | Requirements |
|---|---|---|
| `Accounts` | registration, login, sessions, profile, Operator reset | FR-AUTH-* |
| `Sagas` | Saga CRUD, keys, archive | FR-SAGA-* |
| `Quests` | Quest CRUD, Tasks, Links, Relations, Quest Log | FR-QUEST-* |
| `Board` | moves, ordering, backlog ordering, bulk moves | FR-BOARD-*, FR-BACKLOG-*, NFR-DATA-* |
| `Today` | Today groups, time-zone logic | FR-TODAY-* |
| `Demo` | sandbox creation, seeding, expiry | QR-DEMO-* |
| `Shared` | member scoping, clock, error format, persistence | NFR-SEC-01 |

Modules talk to each other only through small public interfaces, never by reaching into each other's tables. **Why not microservices?** With one developer and 1–3 users (C3, A5), separate services would add network calls, distributed transactions, and several more things to deploy, while solving no problem Norn has. A modular monolith keeps the boundaries clean, so a module *could* be split out later, but it ships and runs as one process. **Why not a single blob of code?** Feature modules keep each requirement area in one place, which helps testing (QR-TEST-08) and keeps the code easy to explain in an interview.

### 3.2 Deployment view

```mermaid
flowchart LR
  subgraph Client
    SPA["React SPA<br/>(in the browser)"]
  end
  subgraph VPS["Hostinger VPS · docker compose"]
    Caddy["Caddy<br/>TLS · serves SPA files · reverse proxy"]
    API["norn-api<br/>(production config)"]
    DemoAPI["norn-api<br/>(demo config)"]
    PG[("PostgreSQL 17<br/>databases: norn, norn_demo")]
    Backup["backup job<br/>(nightly pg_dump)"]
  end
  Store[("Off-server object storage<br/>encrypted backups")]
  SPA -- "HTTPS nornboard.tech" --> Caddy
  SPA -- "HTTPS demo.nornboard.tech" --> Caddy
  Caddy -- "/api/* (prod host)" --> API
  Caddy -- "/api/* (demo host)" --> DemoAPI
  API --> PG
  DemoAPI --> PG
  Backup -- "prod database only" --> PG
  Backup --> Store
```

- **Caddy** terminates HTTPS (it obtains and renews certificates automatically), serves the built SPA as static files, and forwards `/api/*` to the right API container based on the hostname.
- **Production and demo run the same API image** with different configuration. Each has **its own database and its own database user**, so the demo can never read production data (QR-DEMO-04). Production and demo share one PostgreSQL *server* to fit the budget (C4). **(?)** If the demo ever gets heavy traffic, it moves to its own server.
- **Background work** (expiring demo sandboxes, QR-DEMO-03) runs as a hosted service *inside* the API process. That means no extra job system to run or monitor.
- **Backups** run in a small separate container, so a broken API deploy can't stop them (§13).

### 3.3 Same origin for the SPA and the API

The SPA and the API are served from the **same hostname** (`nornboard.tech` and `nornboard.tech/api`). This choice:
- **Removes CORS entirely.** The browser never makes a cross-origin call.
- Lets the session cookie be `SameSite=Strict`, `Secure`, and `HttpOnly`, so page scripts can't read it and other sites can't send it (NFR-SEC-03). CSRF protection is still added as defense in depth (§8).
- Means a single Caddy config routes everything, with nothing extra to deploy.

**Rejected:** hosting the SPA on a separate static host or CDN. It's cheap, but it would force CORS, cross-site cookies, and a token-based auth design, all for performance Norn doesn't need.

### 3.4 One request, end to end: "drag JOB-17 into Verdandi"

```mermaid
sequenceDiagram
  participant U as Member
  participant SPA as SPA (browser)
  participant C as Caddy
  participant A as norn-api
  participant DB as PostgreSQL
  U->>SPA: drops JOB-17 below JOB-11 in Verdandi
  SPA->>SPA: reorders the card on screen at once (NFR-PERF-03)
  SPA->>C: POST /api/v1/quests/{id}/move<br/>cookie + CSRF header + If-Match: "<version>"
  C->>A: forwards (same origin)
  A->>A: authenticate session, check CSRF token
  A->>DB: BEGIN · lock rows · compute new rank · UPDATE · COMMIT
  alt success
    A-->>SPA: 200 + Quest with new version (ETag)
    SPA->>SPA: keep the move, store new version
  else stale view (409/412) or network error
    A-->>SPA: 409 or 412 Problem Details
    SPA->>SPA: undo the move, refetch board, show notice (FR-BOARD-07, NFR-DATA-03)
  end
```

§7 explains what happens inside that transaction.

## 4. Technology choices

The stack is fixed (C1), but the choices *inside* it aren't. Choices that are hard to reverse get an ADR (§16).

| Area | Choice | Alternatives considered | Why this one |
|---|---|---|---|
| Runtime | .NET 10 (LTS), C# | .NET 9 | Long-term support release, includes `Guid.CreateVersion7` and `TimeProvider` |
| API style | **Minimal APIs**, one route group per feature module | MVC controllers | Less ceremony, fits feature modules (§3.1), first-class OpenAPI support |
| Data access | **EF Core + Npgsql**, with raw SQL for the locking queries in §7 | Dapper; raw ADO.NET | Migrations, global query filters (§5.5), and `xmin` concurrency tokens built in. Raw SQL only where `FOR UPDATE` needs precise control |
| Migrations | EF Core migrations, run by the API image's **`migrate` command** once per deploy | Running migrations at app startup | Startup migrations race when containers restart, and hide failures |
| Database | **PostgreSQL 17** | SQL Server, SQLite | Free, excellent concurrency behavior, partial and expression indexes (§5.2) |
| Auth | **ASP.NET Core Identity + cookie sessions** | JWT access/refresh tokens; Auth0 | Same-origin SPA (§3.3), so cookies are simpler and safer. No tokens stored in JavaScript |
| Frontend build | **Vite** + React + TypeScript (`strict`) | Next.js | No server rendering needed, so Next.js would add a server for no benefit |
| Routing | **React Router** (SPA mode) | TanStack Router | Widely known and good enough. Router choice is low-risk |
| Server state | **TanStack Query v5** | Redux Toolkit Query; SWR | Optimistic updates, rollback, and **mutation scopes** for queuing moves (§7.8) |
| UI state | URL search params + React state/context | Redux; Zustand | Filters must live in the URL anyway (FR-FILTER-03). What's left is small |
| Accessible UI primitives | **Radix UI** (unstyled): menus, dialogs, tooltips | Hand-rolled; MUI | Correct keyboard and screen-reader behavior for free, fully restylable to the design board |
| Styling | **CSS Modules + CSS custom properties** (design tokens) | Tailwind; CSS-in-JS | The chamfered frames and runes are custom CSS anyway. Tokens map 1:1 to the design board |
| Drag and drop | **dnd-kit** (C1) | react-beautiful-dnd (unmaintained) | Keyboard sensor and accessibility announcements built in |
| Markdown | react-markdown (raw HTML off) + DOMPurify | marked + sanitize | Safe by default (§8.6) |
| API contract | `Microsoft.AspNetCore.OpenApi` → **openapi-typescript** | NSwag; hand-written types; `openapi-fetch` | Built into ASP.NET Core; types only, so nothing is added to the app (§6.6) |
| Reverse proxy / TLS | **Caddy** | nginx + certbot; Traefik | Automatic HTTPS with a ten-line config |
| Background jobs | `BackgroundService` inside the API | Hangfire; Quartz; cron container | One small periodic job doesn't justify a job framework (§11.4) |
| Backend tests | **xUnit v3**, Shouldly, **Testcontainers**, **FsCheck** | NUnit; FluentAssertions (now commercially licensed) | Standard, free, and FsCheck adds property-based testing for §7 |
| Frontend tests | **Vitest**, React Testing Library, **MSW** | Jest | Native to Vite. MSW mocks the API at the network level |
| E2E & accessibility | **Playwright** (C1) + `@axe-core/playwright` | Cypress | Multi-browser (Chromium + WebKit), multiple tabs for FR-BOARD-07 |
| Backups | `pg_dump` + **restic** → S3-compatible storage | Hosting-provider snapshots only | Encrypted, deduplicated, retention built in, provider-independent (§13.6) |
| Monitoring | Built-in JSON logs + a free external uptime monitor | Grafana stack | Enough for one server. A full observability stack would cost more than the app |

## 5. Data model

### 5.1 Diagram

```mermaid
erDiagram
  MEMBER ||--o{ SAGA : owns
  SAGA ||--o{ QUEST : contains
  QUEST ||--o{ TASK : "has checklist"
  QUEST ||--o{ QUEST_LINK : "has links"
  QUEST ||--o{ QUEST_RELATION : "from"
  QUEST ||--o{ QUEST_RELATION : "to"

  MEMBER {
    uuid id PK
    text email UK
    text password_hash
    text display_name
    text time_zone "IANA, e.g. America/Denver"
    bool must_change_password
    bool is_demo
    timestamptz demo_expires_at "null unless demo"
  }
  SAGA {
    uuid id PK
    uuid member_id FK
    varchar key "JOB · unique per member"
    varchar name
    varchar color
    int next_quest_number
    timestamptz archived_at "null = active"
  }
  QUEST {
    uuid id PK
    uuid saga_id FK
    uuid member_id FK
    int number "JOB-13 → 13"
    varchar title
    text description
    quest_status status
    text rank "fractional key, §7"
    priority priority
    date due_date
    timestamptz completed_at
    timestamptz archived_at
    xid xmin "row version, §6"
  }
  TASK {
    uuid id PK
    uuid quest_id FK
    uuid member_id FK
    varchar title
    bool is_done
    text rank
  }
  QUEST_LINK {
    uuid id PK
    uuid quest_id FK
    uuid member_id FK
    varchar url
    varchar label
  }
  QUEST_RELATION {
    uuid id PK
    uuid from_quest_id FK
    uuid to_quest_id FK
    uuid member_id FK
    relation_kind kind "blocks | relates_to"
  }
```

All tables also have `created_at` and `updated_at` (`timestamptz`, UTC). The member table is ASP.NET Core Identity's user table, extended with the columns shown.

### 5.2 Tables, constraints & indexes

**`sagas`**
- `member_id REFERENCES members (id) ON DELETE CASCADE`: deleting a member (FR-AUTH-08, demo expiry in §11.4) removes everything they own.
- `UNIQUE (member_id, key)`: keys are unique per member, including archived Sagas (FR-SAGA-01).
- `CHECK (key ~ '^[A-Z]{2,5}$')`, `CHECK (char_length(name) BETWEEN 1 AND 80)`.
- `UNIQUE (id, member_id)`: exists only so child tables can point at *both* columns (see 5.5).

**`quests`**
- `status` is a PostgreSQL enum: `backlog | skuld | verdandi | urd`. `priority` is an enum: `urgent | high | medium | low`, default `medium`.
- `UNIQUE (saga_id, number)`: Quest IDs never collide (FR-QUEST-01).
- `UNIQUE (saga_id, status, rank) WHERE archived_at IS NULL`: no two live cards share a position (NFR-DATA-02). `rank` uses `COLLATE "C"` so it sorts byte by byte, which the ordering algorithm relies on (§7).
- `CHECK ((status = 'urd') = (completed_at IS NOT NULL))`: a completion date exists exactly when the Quest is done (FR-BOARD-02).
- `CHECK (char_length(title) BETWEEN 1 AND 200)`, `CHECK (char_length(description) <= 10000)`.
- `FOREIGN KEY (saga_id, member_id) REFERENCES sagas (id, member_id) ON DELETE CASCADE`.

| Index | Serves |
|---|---|
| `(saga_id, status, rank) WHERE archived_at IS NULL` (the unique index above) | loading a board or backlog in order: the most frequent query |
| `(member_id, due_date) WHERE archived_at IS NULL AND status <> 'urd'` | Today's Overdue and Due-today groups, across all Sagas (FR-TODAY-01) |
| `(member_id, status) WHERE status = 'verdandi' AND archived_at IS NULL` | Today's In-progress group. *Not built:* one member has few Quests, so it isn't needed yet |
| `(saga_id) WHERE archived_at IS NOT NULL` | the "Archived Quests" list (FR-QUEST-08) |
| trigram index on `title` **(Should; added with FR-FILTER-02)** | text search |

**`tasks`**, **`quest_links`**: each row carries `member_id` and has a composite foreign key `(quest_id, member_id) → quests (id, member_id) ON DELETE CASCADE`. `tasks` has `UNIQUE (quest_id, rank)`. `quest_links` has `CHECK (url ~* '^https?://')`, so `javascript:` URLs are refused even if the app check is bypassed (FR-QUEST-07).

**`quest_log`** (FR-QUEST-13): one row per entry, automatic or note.
- Columns: `id` (UUIDv7, so ids sort by time), `quest_id`, `member_id`, `kind` (`created`, `moved`, `edited`, `task`, `archived`, `restored`, `note`), `data jsonb` (e.g. `{"field": "priority", "from": "medium", "to": "urgent"}`), `body text` (notes only, `CHECK (char_length(body) <= 2000)`), `at`, and `edited_at`.
- `CHECK ((kind = 'note') = (body IS NOT NULL))`: only notes have a body.
- Composite foreign key `(quest_id, member_id) → quests (id, member_id) ON DELETE CASCADE`, like `tasks`.
- Index `(quest_id, id DESC)` for reading newest first, a page at a time.
- **Written in the same transaction as the change it records**, by the endpoint that makes the change, so a move and its entry are saved together or not at all.
- **Merging rapid edits:** before writing an `edited` entry, the endpoint looks for an entry for the same field written in the last 2 minutes. If there is one, it updates that entry's `to` value instead of adding a new one. If the field ends up back at its original value, the entry is removed.
- Writing an entry doesn't change the Quest's version (`xmin`) or `updated_at`, so an open drawer's edits are never invalidated by the log.
- *Built (Dec 2026, M3):*
  - `QuestLogEntry` and `QuestLog` in the Quests module. `data` holds `field`, `from`, `to`, `action`, `taskId` and `title`, as the kind needs. A `CHECK` also makes sure only automatic entries have `data`.
  - **Merging:** an entry merges only with the latest run of entries of its own kind. Something of another kind in between (a Task checked, a note) ends the run. So a Quest committed, worked on and completed within a minute keeps all three steps.
  - **Status changes merge too:** Skuld → Verdandi → Urd in quick succession is one "Completed" entry. A Task checked and then unchecked within 2 minutes leaves no entry.
  - **Not logged yet:** archive and restore wait for FR-QUEST-08. The kinds already exist.
  - **Web:** the log sits under the Quest form in the Quest window, outside the form, so saving the Quest doesn't wipe a note being written. Times show in the member's time zone. Ctrl/⌘+Enter saves a note.

**`quest_relations`**
- `blocks` is stored in one direction: *from* blocks *to*. "Is blocked by" is the same row read from the other end.
- `relates_to` is symmetric, so it's stored once, with `CHECK (kind <> 'relates_to' OR from_quest_id < to_quest_id)` forcing a single canonical direction.
- `CHECK (from_quest_id <> to_quest_id)`: a Quest can't relate to itself.
- `UNIQUE (from_quest_id, to_quest_id, kind)`: no duplicates.
- `UNIQUE INDEX ON (LEAST(from_quest_id, to_quest_id), GREATEST(from_quest_id, to_quest_id)) WHERE kind = 'blocks'`: two Quests can't block each other. The *database* refuses A-blocks-B plus B-blocks-A, so a race between two requests can't sneak it through (FR-QUEST-11).
- Both foreign keys include `member_id`, so a Relation can never connect two members' Quests.

### 5.3 Primary keys: UUIDv7

Every table uses a **UUIDv7** primary key, generated by the API (`Guid.CreateVersion7()` in .NET 9+).

| Option | Pros | Cons |
|---|---|---|
| **UUIDv7 (chosen)** | Not guessable or countable from the URL, so it doesn't reveal how many Quests exist. Time-ordered, so inserts stay fast in B-tree indexes. Can be created before saving. | 16 bytes instead of 8. Reveals the row's creation time, which is harmless here. |
| `bigint` identity | Small and simple | Sequential IDs reveal counts and invite ID-guessing. Isolation would still hold (5.5), but there's no reason to advertise it. |
| UUIDv4 | Not guessable | Random order fragments indexes |

Members never see these IDs. They see Quest IDs like `JOB-13`, which are `saga.key` plus `quest.number`.

### 5.4 Handing out Quest numbers

Creating a Quest takes the next number from its Saga's counter **in the same transaction** as the insert:

```sql
UPDATE sagas
SET    next_quest_number = next_quest_number + 1
WHERE  id = @sagaId AND member_id = @memberId
RETURNING next_quest_number - 1 AS number;
-- then INSERT INTO quests (..., number) VALUES (..., number)
```

- The `UPDATE` **locks that Saga's row**, so two concurrent creates in the same Saga queue up and get 13 and 14, never 13 twice.
- If the insert fails, the transaction rolls back and the counter goes back with it, so no gap is visible. Once a Quest is committed its number is consumed forever, because the counter only goes up. Deleting `JOB-13` doesn't free 13 (FR-QUEST-01).
- **Rejected:** `MAX(number) + 1`, which two requests can race to the same value, and which reuses numbers after a delete. Also rejected: a PostgreSQL `SEQUENCE` per Saga, which means one database object per Saga, all needing management.

### 5.5 Data isolation (NFR-SEC-01), enforced and not just remembered

Isolation is enforced at three levels:
1. **In the schema.** Every member-owned table has a `member_id` column, and every child row's foreign key includes `member_id`. A Quest physically can't belong to a Saga owned by someone else, and a Task can't belong to someone else's Quest.
2. **In one place in the app.** An EF Core **global query filter** on every member-owned entity adds `WHERE member_id = @currentMember` to *every* query automatically. Individual handlers can't forget it. The current member comes from the authenticated session, never from the request body.
3. **In tests.** For every endpoint, an API test signs in as member B and tries member A's resources, and expects exactly the same `404` as for a resource that doesn't exist (QR-TEST-02).

**Considered for later: PostgreSQL row-level security (RLS).** It would add a fourth layer *inside* the database. It's deferred because it complicates connection pooling and migrations, and layers 1–3 already cover the requirement. **(?)** It's worth revisiting as a stretch goal, since it's a strong talking point.

### 5.6 Archive vs delete

- **Archive** sets `archived_at`. The Quest keeps its `status`, so restoring it returns it to the column it was in; it gets a new rank at the top (FR-QUEST-08). Archived Quests are excluded from the board, backlog, Today, and filters by the partial indexes and the queries.
- **Delete** is a real `DELETE`. Cascading foreign keys remove the Quest's Tasks, Links, and Relations, in *both* directions (FR-QUEST-09, FR-QUEST-11). Deleting a Saga cascades to everything in it (FR-SAGA-05).
- **Why not "soft delete everything"?** A `deleted_at` flag would add a filter to every query and keep data members asked to destroy. Archive already gives an "undo-able hide". Delete should mean deleted.

### 5.7 Dates and time

- `due_date` is a PostgreSQL **`date`**: a calendar day with no time and no time zone, which is exactly what a due date is (glossary).
- Every *moment* (`created_at`, `completed_at`, …) is a `timestamptz`, stored in UTC.
- The member's time zone is stored as an IANA name (`America/Denver`), validated on save. "Today" is computed from it (§10).

### 5.8 What the database enforces vs what the app enforces

| Rule | Database | App | Why |
|---|---|---|---|
| Unique keys, Quest numbers, positions | ✓ | ✓ (friendly error) | Races between requests can only be stopped by the database |
| Ownership (`member_id` foreign keys) | ✓ | ✓ (query filter) | Defense in depth for the most important rule |
| Required fields, length limits, `http(s)` links | ✓ | ✓ (field-level messages) | The database is the backstop; the app gives readable errors |
| No mutual blocking, no self-relation | ✓ | ✓ | Same race argument |
| `completed_at` exactly when status is Urd | ✓ | ✓ | It's an invariant: a rule that must always hold |
| Max 50 Tasks / 20 Links / 20 Relations per Quest | | ✓ | Counting rows needs a lock or a trigger. The app checks while holding the Quest's row lock, which is enough |
| Shorthand parsing, Today grouping | | ✓ | Business logic, not data integrity |

### 5.9 The hero's XP (FR-HERO-01)

- **What counts:** Quests in Urd (archived ones included) and Sagas marked completed, counted live. Moving a Quest out of Urd, or restoring a Saga, takes it off straight away.
- **Deleting keeps what was earned.** Deleting a finished Quest, or a Saga with finished Quests in it, first adds them to the member's `hero_progress` row (`retired_quests`, `retired_sagas`), in the same transaction as the delete. Totals = live counts + retired counts.
- **XP and levels** live in one place, `HeroLevels` (API): a Quest is 10 XP, a Saga 50; going from level L to L+1 costs `20 + 5·L` XP, up to level 50. Every fifth level (and level 1) is a new look and rank, 11 in all. The SPA only displays what `GET /hero` returns; its rank list mirrors the API's for the ladder.
- **Two heroes.** Members choose a male or female hero (`hero_progress.character`, default male). They share levels and XP; only the art and two ranks differ (King/Queen at Lv 40, Norse God/Norse Goddess at Lv 50).
- **Why not store the level?** Counting live keeps the hero exactly in step with the board without hooks on every move; only deletes, which destroy the evidence, need recording.

## 6. API design

### 6.1 Conventions

- **REST over JSON**, under `/api/v1`. Properties are `camelCase`. Enum values are lowercase strings (`"verdandi"`, `"high"`).
- **Dates:** due dates are plain calendar dates (`"2026-12-05"`). Moments are UTC ISO 8601 (`"2026-12-04T16:12:00Z"`).
- **IDs:** every resource is addressed by its UUID, because UUIDs never change. Responses also include the human-readable `key` (`"JOB-13"`), and `GET /quests/by-key/{key}` resolves one, so the SPA's URLs can read `/q/JOB-13` (FR-QUEST-02).
- **Partial updates** use `PATCH` with JSON Merge Patch semantics (RFC 7396): a field that's left out stays the same, and a field set to `null` is cleared (e.g. `"dueDate": null` removes the due date).
- **No pagination** for boards and backlogs: a Saga's columns are bounded (NFR-PERF-04), and filtering happens in the browser over the loaded board, which keeps it instant. Search returns at most 50 results.
- **Versioning:** `/v1` in the path. Additive changes (new fields, new endpoints) stay in v1. A breaking change would mean `/v2`, and the contract check (6.6) catches accidental breaks.

### 6.2 Status codes

| Code | When |
|---|---|
| `200` / `201` / `204` | Success. `201` includes a `Location` header |
| `400` | Validation failed: field-level errors (6.3) |
| `401` | Not logged in |
| `403` | CSRF token missing or wrong (§8) |
| `404` | Doesn't exist **or belongs to another member**. The two are deliberately indistinguishable (NFR-SEC-01) |
| `409` | The request conflicts with the current state: a move neighbor has moved away (§7.4 step 3), a Saga key is taken, a duplicate Relation |
| `412` | `If-Match` doesn't match the current version: someone else changed this Quest first (NFR-DATA-01) |
| `428` | `If-Match` is missing on a request that requires it |
| `429` | Rate limited (FR-AUTH-05, QR-DEMO-05) |

**Why 412 *and* 409?** HTTP defines `412 Precondition Failed` as the response when an `If-Match` check fails, and `409 Conflict` for state conflicts. Using both correctly costs nothing and shows you know the spec. The SPA treats both the same way for moves: undo, refetch, notify (§7.8).

### 6.3 Error format

Every error uses **Problem Details** (RFC 9457), which ASP.NET Core produces natively:

```json
{
  "type": "https://norn.app/problems/validation",
  "title": "One or more fields are invalid.",
  "status": 400,
  "errors": { "title": ["Title must be 1–200 characters."] },
  "traceId": "00-4bf92f…-01"
}
```

`errors` maps each field to its messages, so the SPA can show them next to the right inputs. `traceId` lets a log line be matched to a user's report. Error responses never include stack traces or internal details.

### 6.4 Optimistic concurrency with ETags

- Every Quest response includes a `version` field and an `ETag` header, both taken from the row's PostgreSQL **`xmin`** value. `xmin` changes automatically on every update, so there's no version column to maintain. Npgsql's EF Core provider maps it as a concurrency token.
- `PATCH /quests/{id}`, `POST /quests/{id}/move`, and `DELETE /quests/{id}` **require** `If-Match: "<version>"`. If it's missing → `428`. If it's stale → `412`, with the **current** Quest in the response body, so the client can refresh without another request.
- Child resources (Tasks, Links, Relations) don't need their own versions: they're edited by one member, and the Quest's row lock serializes changes to them.
- *Built (Dec 2026, M3):*
  - `version` is a string in JSON (e.g. `"8812"`), and the ETag is the same value in quotes. The board's cards carry it too, since that's where moves start.
  - A `412` body is Problem Details with the current Quest under `quest`. The SPA shows it straight away.
  - For another member's Quest, the answer is `404` before any `428`, so a missing `If-Match` reveals nothing (NFR-SEC-01).
  - The SPA remembers the newest version it has seen of each Quest, from boards, Quest loads, and its own changes. A tab's second move of a card therefore sends the version its first move produced.

### 6.5 Endpoints

| Method | Path | Purpose | Requirements |
|---|---|---|---|
| **Accounts** | | | |
| `GET` | `/auth/csrf` | Issue the CSRF token cookie (§8) | NFR-SEC-03 |
| `POST` | `/auth/register` | Create an account and log in | FR-AUTH-01 |
| `POST` | `/auth/login` | Log in | FR-AUTH-02, 05 |
| `POST` | `/auth/logout` | Log out | FR-AUTH-03 |
| `GET` | `/auth/me` | Current member: name, timezone, preferences, `isDemo`, `demoExpiresAt` | FR-AUTH-04, 06, QR-DEMO-03 |
| `PATCH` | `/auth/me` | Update name, timezone, preferences (progress bar, "Quest complete", hero). Only the fields sent change | FR-AUTH-06, FR-BOARD-08, 09, FR-HERO-01 |
| `POST` | `/auth/change-password` | Change password (required after an Operator reset) | FR-AUTH-09 |
| `DELETE` | `/auth/me` | Delete account (password required) | FR-AUTH-08 *(Could)* |
| **Sagas** | | | |
| `GET` | `/sagas?archived=false` | List Sagas | FR-SAGA-02, 04 |
| `POST` | `/sagas` | Create | FR-SAGA-01 |
| `PATCH` | `/sagas/{id}` | Rename or recolor (the key can't change) | FR-SAGA-03 |
| `POST` | `/sagas/{id}/archive` · `/restore` | Archive or restore | FR-SAGA-04 |
| `DELETE` | `/sagas/{id}` | Delete; the body must contain `confirmName` matching the name (case and surrounding spaces ignored) | FR-SAGA-05 |
| `GET` | `/sagas/overview` | Every Saga, active and completed, with Quest and done counts, for the Manage Sagas page | FR-SAGA-03–05 |
| **Board & backlog** | | | |
| `GET` | `/sagas/{id}/board` | The three columns in order, with card summaries and `dueState` (§10) | FR-BOARD-01 |
| `GET` | `/sagas/{id}/backlog` | Backlog in order | FR-BACKLOG-01 |
| `POST` | `/quests/{id}/move` | Move one card (§7.3) | FR-BOARD-02–04, 07, FR-BACKLOG-02–04 |
| `POST` | `/quests/move-batch` | Move several cards (§7.7) | FR-BOARD-10 *(Could)* |
| `POST` | `/sagas/{id}/urd/archive-all` | Archive everything in Urd | FR-BOARD-05 |
| **Quests** | | | |
| `POST` | `/sagas/{id}/quests` | Create, including from Quick add (6.7) | FR-QUEST-01, FR-QUICK-02 |
| `GET` | `/quests/{id}` · `/quests/by-key/{key}` | Full detail | FR-QUEST-02 |
| `PATCH` | `/quests/{id}` | Edit fields (`If-Match`) | FR-QUEST-02–05 |
| `DELETE` | `/quests/{id}` | Delete (`If-Match`) | FR-QUEST-09 |
| `POST` | `/quests/{id}/archive` · `/restore` | Archive or restore | FR-QUEST-08 |
| `GET` | `/sagas/{id}/archived-quests` | The archived list | FR-QUEST-08 |
| `GET` | `/quests/search?q=&sagaId=` | Text search (one Saga or all) | FR-FILTER-02 |
| **Tasks, Links, Relations** | | | |
| `GET` | `/quests/{id}/tasks` | The Quest's Tasks, in order | FR-QUEST-06 |
| `POST` | `/quests/{id}/tasks` | Add a Task (to the bottom; `400` at 50) | FR-QUEST-06 |
| `PATCH` · `DELETE` | `/tasks/{id}` | Rename, check or uncheck, delete | FR-QUEST-06 |
| `POST` | `/tasks/{id}/move` | Reorder (`aboveId` / `belowId`) | FR-QUEST-06 |
| `GET` | `/quests/{id}/log?before={entryId}` | The Quest Log, newest first, 50 at a time | FR-QUEST-13 |
| `POST` | `/quests/{id}/log` | Add a note (`400` over 2,000 characters or at 200 notes) | FR-QUEST-13 |
| `PATCH` · `DELETE` | `/log/{id}` | Edit or delete a note. Automatic entries can't be changed (`409`) | FR-QUEST-13 |
| `POST` | `/quests/{id}/links` | Add a Link | FR-QUEST-07 |
| `PATCH` · `DELETE` | `/links/{id}` | Edit or remove | FR-QUEST-07 |
| `POST` | `/quests/{id}/relations` | Add a Relation: `{ otherQuestId, kind: "blocks" \| "blocked_by" \| "relates_to" }` | FR-QUEST-11 |
| `DELETE` | `/relations/{id}` | Remove | FR-QUEST-11 |
| **Hero** | | | |
| `GET` | `/hero` | `{ character, level, rank, stage, questsCompleted, sagasCompleted, xp, levelXp, nextLevelXp }` (§5.9) | FR-HERO-01 *(Could)* |
| `PUT` | `/hero/character` | Choose the hero: `{ character: "male" \| "female" }`; returns the hero | FR-HERO-01 *(Could)* |
| **Today** | | | |
| `GET` | `/today` | `{ today, overdue[], dueToday[], inProgress[] }`, each item `{ saga, quest }` with `quest` a board card (§10). `comingUp[]` joins them with FR-TODAY-05 | FR-TODAY-01–03, 05 |
| **Demo** (demo instance only) | | | |
| `POST` | `/demo/sandbox` | Create a sandbox and log in (§11) | QR-DEMO-01, 05 |
| `POST` | `/demo/sandbox/reset` | "Start over" | QR-DEMO-03 |
| **Operations** | | | |
| `GET` | `/health/live` · `/health/ready` | Liveness (the process is up) and readiness (the database is reachable) | NFR-REL-05 |

### 6.6 The contract (QR-TEST-03)

*Built (Dec 2026, M3).*

1. The API **generates its OpenAPI document from its own endpoints** with `Microsoft.AspNetCore.OpenApi` (`Shared/Contract.cs`). The result is committed as `api/openapi.json`. The running app doesn't serve it.
2. The SPA **generates its TypeScript types** from that file with `openapi-typescript` (`web/src/shared/api/schema.ts`). Frontend code never hand-writes a request or response type: `types.ts` only gives the generated ones their app names, and `api()` in `client.ts` takes what to send and what comes back from the path. A wrong path, field or missing `If-Match` doesn't compile.
3. **CI fails if either file differs** from what the code generates. A change to the API that isn't reflected in the committed contract, or a frontend built against an old contract, can't merge.
4. API integration tests **validate real responses against the contract**, so the document can't lie about what the API actually returns. `ContractHandler` sits in every test client, so every response in every test is checked. A field the contract doesn't mention fails too, which a general JSON Schema validator would allow.
5. The same document will power the public API reference page (QR-DOC-02), rendered with Scalar. *Not built yet.*

After changing an endpoint, run `npm run update` in `web/api-types` (`npm install` there first), then commit both files.

**What differs from the first plan, and why:**
- An integration test generates the document, not the build. The build-time generator starts the app, which needs a database connection string, and it would also run inside the Docker build. The tests already start the app properly.
- `api()` stays, instead of `openapi-fetch`. It already handles the CSRF retry and Problem Details, and giving it the generated types took a few lines and no new dependency in the app.
- The generator has its own small folder because it needs TypeScript 5, while the app uses 7.

### 6.7 Where Quick add parsing lives

*Built (Dec 2026, M4):* Quick add with a title, Saga and column (FR-QUICK-01, 02). The shorthand below isn't built yet.

The `!high @tomorrow #JOB` shorthand (FR-QUICK-03) is parsed **in the browser**, which shows the live preview, and the browser sends a normal create request with structured fields. The server never parses shorthand. **Why:** the preview needs the parser in the browser anyway, and having a second copy on the server would mean two implementations that could disagree. The parser is a pure TypeScript function with thorough unit tests (QR-TEST-01). "Tomorrow" is calculated in the member's **saved** timezone, not the device's (§10).

### 6.8 Examples

**Create a Quest**

```http
POST /api/v1/sagas/0193a1c2-…/quests
X-XSRF-TOKEN: …
Content-Type: application/json

{ "title": "Email recruiter", "status": "backlog", "priority": "high", "dueDate": "2026-12-05" }
```
```http
HTTP/1.1 201 Created
Location: /api/v1/quests/0193a1d9-…
ETag: "8812"

{ "id": "0193a1d9-…", "key": "JOB-26", "title": "Email recruiter", "status": "backlog",
  "priority": "high", "dueDate": "2026-12-05", "dueState": "upcoming", "version": "8812", … }
```

**Update with a conflict**: tab 2 edits a title that tab 1 already changed.

```http
PATCH /api/v1/quests/0193a1d9-…
If-Match: "8812"
Content-Type: application/merge-patch+json

{ "title": "Email recruiter about the onsite" }
```
```http
HTTP/1.1 412 Precondition Failed
Content-Type: application/problem+json
ETag: "8830"

{ "type": "https://norn.app/problems/stale-version", "title": "This Quest changed since you loaded it.",
  "status": 412, "current": { "id": "0193a1d9-…", "title": "Email recruiter re: Friday", "version": "8830", … } }
```

**Move**: see §7.3. Success is `200` with the moved Quest and its new `ETag`. A stale view gets `409` or `412` (§7.4).

## 7. Card ordering (conflict-safe)

### 7.1 What must be true

From FR-BOARD-02/03/07, FR-BACKLOG-02, FR-FILTER-01, FR-BOARD-10, NFR-DATA-01/02, and NFR-PERF-03:
1. A move is **never silently lost or reverted**. It's either applied on top of the latest state or visibly rejected.
2. After any mix of concurrent moves, **every card appears exactly once** and every client sees the **same order** after a refresh.
3. The card moves on screen **instantly**, without waiting for the server.
4. Moves stay **cheap**: ideally one row changes per move.

### 7.2 The options

| Approach | Rows changed per move | Behavior under concurrency | Reading in order | Verdict |
|---|---|---|---|---|
| **Integer positions** (0, 1, 2, …), renumbered on every move | Up to the whole column | Two moves rewrite overlapping rows, so they conflict often or need a column-wide lock | `ORDER BY position`, easy | Simple, but every move touches many rows, so conflicts are frequent |
| **Integers with gaps** (100, 200, 300…), inserting at the midpoint | 1, until a gap runs out, then renumber | Fine until the occasional renumber, which behaves like the option above | Easy | Workable, but "gap ran out" is a surprise code path |
| **Linked list** (each card stores the ID of the card after it) | 3 (the moved card, its old neighbor, its new neighbor) | Easy to corrupt into cycles or orphans under concurrency, and hard to repair | Needs a recursive query | Rejected |
| **Fractional keys** (strings that sort between any two others) | **1** | Only the moved card's row changes. Concurrent moves of *different* cards don't touch each other's rows | `ORDER BY rank`, easy | **Chosen** |

**Fractional keys, briefly.** Each card has a `rank` string, such as `a0`, `a1`, `a2`. To put a card between `a0` and `a1`, generate a string that sorts between them, such as `a0V`. There's always room: between any two strings there's another one, though it may be one character longer. This is the *fractional indexing* technique used by tools like Figma and Linear. We implement it in C# with a 62-character alphabet (`0-9A-Za-z`) and the `COLLATE "C"` byte ordering from §5.2. It needs one function: `KeyBetween(lower, upper)`, where either side can be `null` to mean the start or end of the column.

### 7.3 The move request

```http
POST /api/v1/quests/{questId}/move
If-Match: "<version of the moving Quest, from its ETag>"
Content-Type: application/json

{ "toStatus": "verdandi", "aboveId": "<id or null>", "belowId": "<id or null>" }
```

The client sends **the cards it saw directly above and below the drop point**, not a numeric position. "Put it at position 3" goes stale as soon as anything else changes. "Put it just below JOB-11" stays meaningful.

### 7.4 What the server does, inside one transaction

1. **Lock the rows involved in one statement**, sorted by ID: the moving card plus `aboveId` and `belowId` (`SELECT … WHERE id = ANY(@ids) ORDER BY id FOR UPDATE`). Locking in a consistent order prevents deadlocks, where two moves would wait on each other forever (e.g. "X below Y" and "Y below X" at the same time). All queries go through the member filter (§5.5), so another member's ID is simply "not found".
2. **Check the moving card's version.** If `If-Match` doesn't match the card's current `xmin`, someone else changed or moved this card since the client loaded it → **412** (§6.2).
3. **Check the neighbors.** Each neighbor that was sent must still exist, be unarchived, and be in `toStatus` in the same Saga. If not (moved away, deleted, archived) → **409**. If both were sent, `above.rank < below.rank` must still hold, or the client's picture is too stale to trust → **409**.
4. **Choose the anchor and compute the new rank.**
   - If `aboveId` was sent: anchor on it. `lower = above.rank`, and `upper` = the rank of the card **currently** directly after `above` in that column (excluding the moving card). This is a fresh read *after* taking the lock.
   - Else if only `belowId` was sent: anchor on it. `upper = below.rank`, and `lower` = the card currently directly before it.
   - Else (dropped into what looked like an empty column): `lower` = the last card's rank (or `null`) and `upper = null`, so it lands at the bottom.
   - `rank = KeyBetween(lower, upper)`.

   Anchoring on the card *above* means "just below the card I dropped it under". That gives the member what they meant even if another card has since slipped into the same gap, so the move is **applied on top of the latest state** instead of rejected (requirement 1).
5. **Update one row:** `status`, `rank`, `updated_at`. Set `completed_at` when entering Urd, and clear it when leaving (FR-BOARD-02). PostgreSQL gives the row a new `xmin` automatically.
6. **Safety net.** If the unique index `(saga_id, status, rank)` is ever violated, which the locking should make impossible, retry the transaction once, then return 409.
7. **Commit**, and return `200` with the updated Quest and its new `ETag`.

*Built (Dec 2026, M3):*
- Steps 1–7 run in one transaction, in `Modules/Board/ColumnOrder.cs` and `BoardEndpoints.Move`.
- The lock query names `xmin` explicitly (`SELECT *, xmin …`), because `*` leaves out PostgreSQL's hidden columns.
- Edits and deletes don't lock. EF Core sends the version in the `UPDATE`/`DELETE` itself (`WHERE xmin = …`), so a change that sneaks in between the check and the save still ends in `412`.

### 7.5 Why two drops into the same gap both succeed

Tab 1 drops X and tab 2 drops Y, both just below card A:
- Both transactions try to lock A in step 1. Tab 2 **waits** until tab 1 commits.
- Tab 1 places X between A and B and commits.
- Tab 2 now gets the lock and re-reads "the card directly after A". In PostgreSQL's default isolation level (READ COMMITTED), each new statement sees data committed before it started, so that card is now **X**, not B. Tab 2 places Y between A and X.
- Final order: A, Y, X, B. Both moves are kept, and every client sees the same order after refreshing (requirements 1 and 2). The second drop lands closest to A, which matches what the second user saw: "directly under A".

### 7.6 Rebalancing

Repeatedly dropping cards into the same gap makes keys longer, roughly one character per few dozen inserts at the same spot. When a new key would exceed **32 characters**, the server **rebalances the whole column** in the same transaction: it locks every card in that column (sorted by ID) and assigns fresh, evenly spaced short keys in the current order. A column holds at most a few hundred cards (NFR-PERF-04), so this takes milliseconds and almost never happens. Other clients don't need to know. Their cards' order hasn't changed, and their next request carries neighbor IDs, not keys. **(?)** 32 is a guess, to be tuned once property tests show how fast keys actually grow.

*Built (Dec 2026, M3):*
- **Keys:** `Rank.Spread(n)` hands out evenly spaced keys of one length: 2 characters for up to ~1,900 cards.
- **Two-step renumbering:** every key is first moved out of the way (`~` + the Quest's ID, which sorts after every key), then the final keys are written. PostgreSQL checks the unique order index row by row, so a single pass could clash with a key that hasn't moved yet.
- **New Quests renumber too.** They go to the **top** of their column, so the first key keeps shrinking: a test showed 250 new Quests reaching 42-character keys, and the column's 64-character limit would have failed after ~400.
- **Side effect:** renumbering changes the version of every card in that column, so another tab's next move of one of them gets `412`, then a refetch. It's rare enough not to matter.

### 7.7 Variations that reuse the same mechanism

- **Backlog ordering (FR-BACKLOG-02, 03, 04):** the backlog is just the `backlog` status, so it uses the same endpoint. "Move to Skuld" sends `toStatus: skuld` with the last card as `aboveId`, so the card goes to the bottom (FR-BACKLOG-03). "Move to Backlog" sends the backlog's first card as `belowId`, so it goes to the top (FR-BACKLOG-04).
  - *Built (Dec 2026, M3):*
    - **Where it lives:** its own page per Saga, `/s/:sagaKey/backlog`, one centred column. `GET /sagas/{id}/backlog` returns the Saga and its Backlog Quests as board cards.
    - **Switching views:** the ◁ ▷ arrows around the top bar's title switch between a Saga's Board and Backlog, and the Saga switcher keeps the current view.
      - Hovering or focusing an arrow names the view it leads to.
      - Until the arrows have been used once in a browser (`norn:viewArrowsUsed`), ▷ nudges outward three times after the board loads, naming its view.
      - The new view slides in from the side of the arrow clicked (`useSlideIn`, from the link's state).
      - With reduced motion, nothing moves.
    - **Moving with "Move to…":** every card's menu lists the Backlog, and backlog cards list the board columns. The client loads the other list if it needs neighbours from it.
    - **Cache:** the backlog's key is `['board', sagaId, 'backlog']`, so anything that refreshes a Saga's board refreshes its backlog too.
    - **Tried and dropped:** a fold-away column left of Skuld, and a panel opened from the top bar. Both changed the board's look; the page keeps the board as designed.
    - **Rune:** the backlog's column rune is Jera (ᛃ), the harvest rune.
- **Moving while filtered (FR-FILTER-01):** the client sends the *visible* neighbors. Anchoring on `above` puts the card directly after it, which is between the two visible cards in the full order, as the requirement says.
- **Bulk moves (FR-BOARD-10):** `POST /api/v1/quests/move-batch` with `questIds` in order plus the same neighbors. The server locks every card involved and generates *n* keys in one go with `KeysBetween(lower, upper, n)`, so the cards stay together and keep their relative order.
- **Task order inside a Quest (FR-QUEST-06):** the same `rank` approach, with less at stake. A Quest's Tasks are edited by one person at a time, so the Quest's row lock is enough.
  - *Built early (Dec 2026):* the `tasks` table, the endpoints in §6.5, and "2/5" progress on board cards (`taskCount`/`tasksDone` on each card). Task changes don't touch the Quest's `updated_at`, so ticking a Task never resets an open Quest form.
  - *Built (Dec 2026, M3):*
    - **One change at a time:** every Task change (add, rename, check, delete, move) locks the Quest's row first (`TaskOrder.LockQuestAsync`) and reads the Task, its neighbours, and the count after the lock. Changes to one Quest's Tasks run one at a time, and the 50-Task limit holds even when Tasks are added at once.
    - **Moves work like card moves (§7.4):** a move anchors on the Task above, reading what's directly after it now. A neighbour that's gone, or that's in another Quest, gives `409`. Keys past 32 characters renumber the whole list (§7.6).
    - **No new version on the Quest:** a row lock (`FOR UPDATE`) doesn't change `xmin`, so the Quest's version is unaffected and an open drawer stays valid.
    - **Web:** a tab sends its Task changes for a Quest one at a time and refreshes after the last one. A refused change rolls back with a notice: "The checklist changed" (`409`), "That Task is gone" (`404`), or "Couldn't save".
- **Restoring an archived Quest (FR-QUEST-08):** `KeyBetween(null, firstCardRank)` puts it at the top of its column.

### 7.8 The client side

- **Instant feedback (NFR-PERF-03):** when a card is dropped, the SPA moves it inside its cached copy of the board immediately, in an optimistic update, and sends the request. The SPA never computes rank strings itself, because the server is the only authority on order. The cached board is simply reordered locally.
- **On 409 or 412:** restore the snapshot taken before the move, **refetch the board**, and show the "The board changed" notice from the design board (FR-BOARD-07). The member can redo the move on the fresh board.
- **On a network error or 5xx:** restore the snapshot and show "Couldn't save" with Retry (NFR-DATA-03).
- **Several moves of the same card in a row:** moves of the *same* card from one tab are queued, so each waits for the previous one's response and sends the latest version. Without this, a tab would conflict with itself. TanStack Query's mutation `scope` does this, keyed by Quest ID (§9). Moves of *different* cards still go out in parallel.
- **Editing a Quest:** the Quest window isn't optimistic; its fields wait for Save.
  - A save that fails without a reason from the API says so under the Save button and keeps what was typed (NFR-DATA-03).
  - Closing the window with anything unsaved (a field, a Task not added yet, a note) asks first. So does reloading or closing the tab.
  - If the Quest is edited in another tab, the window shows that on regaining focus, unless there are unsaved edits here. Those stay, based on the version they started from, so saving them gets the `412` notice.
- **Staying fresh:** the board refetches when the window regains focus. Real-time push is a non-goal, so this narrows the window in which a tab is stale, and §7.4 handles whatever slips through.

### 7.9 Scenarios and proof

| # | Scenario | What happens | Proven by |
|---|---|---|---|
| S1 | Reorder within a column | One row updated, and the new order persists after refresh | API test; E2E drag test |
| S2 | Move across columns, including into and out of Urd | Status, rank, and `completed_at` updated together | API test (checks the invariant); E2E |
| S3 | Two tabs move **different** cards at once | Both succeed. Neither touches the other's row | API concurrency test; **E2E two-tab test** (FR-BOARD-07) |
| S4 | Two tabs move the **same** card, both starting from the same version | The first wins. The second gets **412** and its tab refetches and shows the notice | API concurrency test: exactly one 200 and one 412 |
| S5 | Two tabs drop cards into the **same gap** | Both succeed, in commit order (§7.5) | API concurrency test with `Task.WhenAll`: all succeed, all ranks unique, no card lost |
| S6 | A neighbor was deleted, archived, or moved to another column | **409**, then the client refetches | API test |
| S7 | Crossing moves ("X below Y" and "Y below X" at once) | No deadlock, thanks to the ID-ordered lock. One succeeds; the other succeeds or gets 409 | API concurrency test, repeated many times |
| S8 | Moving while filters hide cards | The card lands right after the visible card above it | API test; E2E with a filter active |
| S9 | Bulk move | All selected cards land together in their original relative order | API test |
| S10 | Keys grow long from repeated same-gap inserts | Column rebalanced, and the order is unchanged | Property test; API test that forces a rebalance |
| S11 | `KeyBetween` correctness | For any `a < b`: `a < KeyBetween(a, b) < b`, using only alphabet characters | **Property-based test** (FsCheck, thousands of random cases) |
| S12 | Another member's card ID in a move | `404`, identical to a card that doesn't exist | API isolation test (NFR-SEC-01) |
| S13 | Network drops mid-move | The card snaps back, with a "Couldn't save" notice | Frontend unit test with a mocked failure; E2E with the route blocked |

## 8. Authentication, authorization & security

### 8.1 Accounts and passwords

- **Invite-only sign-up:** registering requires the invite code from configuration (`Registration:InviteCode`, set in production via the `Registration__InviteCode` environment variable). It's compared in constant time and checked before anything else, so a stranger learns nothing, not even whether an email exists. With no code configured, sign-up is **closed** (`403`). The form reads `GET /auth/registration` to show a "closed" message.

- **ASP.NET Core Identity** handles users, password hashing, lockout, and security stamps. **Rejected:** writing our own auth, which is where most security bugs come from, and an external identity provider like Auth0, which adds a dependency and a cost and makes E2E tests harder.
- **Hashing:** Identity's built-in hasher (PBKDF2 with SHA-512 and a high iteration count, with a per-password salt). **Rejected:** Argon2 via a third-party package. It's marginally stronger, but it's an extra crypto dependency to maintain, which isn't worth it at this scale.
- **Password rules (NFR-SEC-02):** minimum 12 characters, maximum 128, no forced character types, and checked against a **bundled list of the ~100,000 most common breached passwords**. The check happens offline. **Rejected:** calling the Have I Been Pwned API on every registration. Its k-anonymity design is safe, but it would add an external call to a critical path.
- **No account enumeration (FR-AUTH-02):** login returns the same message for an unknown email and a wrong password. When the email doesn't exist, the server **still runs the password hasher against a dummy hash**, so response times don't reveal which emails are registered.

### 8.2 Sessions and cookies (NFR-SEC-03)

The session is an encrypted Identity cookie named **`__Host-norn`**:

| Setting | Why |
|---|---|
| `HttpOnly` | Page scripts can't read it, so an XSS bug can't steal the session |
| `Secure` | Only sent over HTTPS |
| `SameSite=Strict` | The browser never sends it on requests started by other sites, which blocks most CSRF on its own |
| `__Host-` prefix | The browser rejects the cookie unless it's `Secure`, `Path=/`, and has no `Domain`. So `demo.nornboard.tech` can never set or overwrite the production cookie |
| 14-day sliding expiry | FR-AUTH-02 |
| Security-stamp check every minute | Changing the password or an Operator reset updates the member's security stamp, which logs them out on every device within a minute (FR-AUTH-09) |

Demo sessions use a **24-hour absolute** expiry instead of a sliding one (§11).

### 8.3 CSRF, as defense in depth

`SameSite=Strict` already stops cross-site requests from carrying the cookie. As a second layer, ASP.NET Core **Antiforgery** uses the double-submit pattern: `GET /auth/csrf` sets a readable `XSRF-TOKEN` cookie, the SPA copies it into an `X-XSRF-TOKEN` header on every `POST`/`PATCH`/`DELETE`, and the API rejects any unsafe request where the two don't match (`403`). **Why both?** `SameSite` relies on browser behavior and has had edge cases over the years. The token check doesn't.

### 8.4 Rate limiting and lockout (FR-AUTH-05, NFR-SEC-06)

*Built (2026-12-11):* 10 sign-ups per IP per hour and 20 logins per IP per minute (configurable under `RateLimits`), answering `429` with `Retry-After`. Forwarded client IPs are trusted only from networks listed in `ForwardedHeaders:TrustedNetworks` (set to Caddy's Docker network in M2). Cookie-encryption keys are stored in the `data_protection_keys` table, so deploys don't log people out. When keys change, the SPA refreshes a rejected CSRF token and retries once. Passwords are also checked against common breached passwords, keyboard and number runs, and the member's own name or email (`CommonPasswordValidator`).


- **Per account:** Identity **lockout**: 5 failures within 15 minutes locks the account for 15 minutes, even for correct passwords, exactly as FR-AUTH-05 says.
- **Per IP:** ASP.NET Core's built-in **rate-limiting middleware**: 20 requests per minute across `/auth/*`, and 10 sandbox creations per hour on the demo (QR-DEMO-05).
- **Behind Caddy**, the API reads the client's IP from `X-Forwarded-For` and trusts that header **only from Caddy's address**. Otherwise anyone could fake their IP and dodge the limits.
- Rate-limit state is kept in memory. That's fine for a single instance (A5). **(?)** It would need Redis if the API ever ran as more than one process.

### 8.5 Operator password reset (FR-AUTH-09)

The API image includes a small **admin command**:

```bash
docker compose run --rm api reset-password --email member@example.com
```

It generates a strong temporary password, prints it **once**, sets `must_change_password`, and updates the security stamp, which logs the member out everywhere. It writes an audit log line saying who was reset and when, never the password. It uses the same code paths as the app, so **nobody edits the database by hand**. The runbook documents how to send the temporary password to the member safely.

*Built (Dec 2026):* run from `/opt/norn` as `docker compose run --rm api reset-password --email …`. The temporary password is 4 groups of 5 easy-to-read characters (no 0/O or 1/l), about 99 bits. The reset also clears any lockout. Until the member picks a new password, the API answers `403` to everything outside `/auth/*` (`MustChangePasswordFilter`), and the web app sends them to `/change-password`. Changing a password logs out every other session but keeps the current one signed in.

### 8.6 Untrusted content: Markdown, links, XSS (NFR-SEC-04)

- The server **stores Markdown as plain text and never returns HTML**.
- The SPA renders it with a Markdown library configured to **ignore raw HTML**, then passes the result through **DOMPurify** before display. **Why render in the browser?** The content is displayed there, and keeping the server HTML-free means one less place to get escaping wrong.
- React escapes every other piece of text by default. The codebase bans `dangerouslySetInnerHTML` except in the single sanitized Markdown component, and a lint rule enforces this.
- Links accept only `http(s)` (checked in the app *and* the database, §5.2) and open with `rel="noopener noreferrer"`.
- **Content Security Policy** sent by Caddy: `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`. Even if malicious script slipped through, the browser would refuse to run it. To keep this policy strict, **fonts are self-hosted** instead of loaded from Google Fonts. That's also better for privacy.
- Other headers: HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.

### 8.7 Secrets (NFR-SEC-05)

| Where | How |
|---|---|
| Local development | `dotnet user-secrets` and a git-ignored `.env`. A committed `.env.example` lists the variable names with dummy values |
| CI | GitHub Actions encrypted secrets. Tests use throwaway Testcontainers databases, so they need no real secrets |
| Production VPS | An `.env` file readable only by root, passed to containers as environment variables. Never baked into images |
| Everywhere | **gitleaks** scans every PR and fails the build if it finds a secret |

### 8.8 Threat model (top 6)

| Threat | Example | What stops it |
|---|---|---|
| **Accessing another member's data** (IDOR: insecure direct object reference) | Change a Quest ID in a request | Three isolation layers (§5.5), `404` responses that reveal nothing, isolation tests on every endpoint |
| **Credential stuffing / brute force** | Trying leaked passwords against logins | Per-account lockout, per-IP rate limits, breached-password list, no account enumeration |
| **XSS through Quest content** | `<script>` in a description | No raw HTML, DOMPurify, React escaping, strict CSP, `HttpOnly` cookie |
| **CSRF** | A malicious site posting to `/api/v1/quests` | `SameSite=Strict` plus antiforgery token |
| **Leaked secrets** in a public repo | Committing a connection string | `.env` git-ignored, gitleaks in CI, secrets only on the server |
| **Demo abuse** | Scripted sandbox creation filling the disk | Per-IP rate limit, live-sandbox cap, 24-hour expiry, separate database (§11) |

Supply-chain risk (a compromised dependency) is reduced by lock files, dependency scanning (NFR-SEC-07), and keeping the dependency list short.

## 9. Frontend architecture

### 9.1 Routes

| Route | Screen (design board) | Requirements |
|---|---|---|
| `/login`, `/register` | Sign in | FR-AUTH-01, 02 |
| `/` → redirects to `/today` (or invites a member with no Sagas to create one) | Today | FR-TODAY-04 |
| `/board` → redirects to the board of the Saga used last | Board | FR-SAGA-02 |
| `/today` | Today | FR-TODAY-* |
| `/s/:sagaKey/board` | Board, Board + side panel | FR-BOARD-* |
| `/s/:sagaKey/backlog` | Backlog | FR-BACKLOG-* |
| `/s/:sagaKey/archived` | Archived Quests | FR-QUEST-08 |
| `/q/:questKey` (e.g. `/q/JOB-15`) | The Quest opens in a centered window over its Saga's board (full screen on phones) | FR-QUEST-02, 12 |
| `/settings` | Profile and preferences | FR-AUTH-06, FR-BOARD-08/09 |
| `/demo` (demo instance only) | Creates a sandbox, then redirects to `/today` | QR-DEMO-01 |

Filters live in the query string (`/s/JOB/board?priority=urgent,high&due=overdue`), so they survive a refresh, can be bookmarked, and work with Back (FR-FILTER-03). *Built (Dec 2026, M4)* for the board and the backlog: `priority` and `due` (`overdue`, `today`, `week`, `none`) each take several values. Any `401` from the API sends the member to `/login?returnTo=<current URL>` (FR-AUTH-04).

### 9.2 State: server state vs UI state

| Kind | Examples | Where it lives |
|---|---|---|
| **Server state** (a cached copy of API data) | the current member, Sagas, a board, the backlog, a Quest, Today | **TanStack Query**, with keys `['me']`, `['sagas']`, `['board', sagaId]`, `['backlog', sagaId]`, `['quest', id]`, `['today']` |
| **Shareable UI state** | filters, which Quest is open | **The URL** |
| **Ephemeral UI state** | multi-selection, drag in progress, open menus, the Quick add dialog | React state, plus one small context for app-wide pieces (shortcuts, notices) |

Keeping server data out of a hand-written global store means there's no second copy to keep in sync. TanStack Query *is* the cache.

### 9.3 Optimistic updates

Every change that touches order or status follows one pattern, implemented once in a `useMoveQuest` hook (§7.8):
1. `onMutate`: cancel in-flight board fetches, **snapshot** the cache, apply the move locally (instant, NFR-PERF-03).
2. `mutationFn`: reads the card's **latest** version from the cache at the moment it runs, then calls the API.
3. `onError`: restore the snapshot. On `409`/`412` show "The board changed" and refetch. On a network error or `5xx` show "Couldn't save" with Retry (NFR-DATA-03).
4. `onSettled`: invalidate `['board', sagaId]` and `['today']`, since a status change can move a card in or out of Today.
5. `scope: { id: 'quest:' + id }` queues moves of the same card in order, so a tab never conflicts with itself.

Field edits in the Quest panel use the same snapshot/rollback pattern, with the `412` response's `current` body (§6.8) used to refresh the form.

### 9.4 Drag and drop

- One `DndContext` per board. Each column is a `SortableContext`.
- **Sensors:** a `PointerSensor` with a 6 px activation distance, so a click still opens the card, plus a `KeyboardSensor` (Space to pick up, arrows to move, Space to drop, Esc to cancel). FR-BOARD-04's keyboard requirement is met by the library's own keyboard support.
- **Announcements:** custom text for the screen-reader live region, e.g. "JOB-12 moved to Verdandi, position 2 of 4" (FR-BOARD-04).
- **Dropping:** `onDragEnd` finds the destination column and index, then takes the **visible** cards directly above and below that index as `aboveId` and `belowId`. That's exactly what §7.3 expects, and it handles filters correctly (FR-FILTER-01). Then it calls `useMoveQuest`.
- **The "Move to…" menu**, the keyboard shortcuts `1`/`2`/`3`/`B`, and the Today view all call the **same** hook, so every path to a move gets the same conflict handling.
- A `DragOverlay` renders the lifted card from the design board. When the device asks for reduced motion, the drop animation is turned off (NFR-A11Y-04).

### 9.5 Keyboard shortcuts (FR-KEYS-01, 02)

- **One central registry** at the app root, with **one** `keydown` listener on `document`. Screens register their shortcuts with a hook (`useShortcut('j', nextCard, { scope: 'board' })`), and those are removed automatically when the screen unmounts.
- The listener **ignores** key presses when focus is in an `input`, `textarea`, `select`, or editable element, or when a modal dialog is open, other than `Esc`. This satisfies "never fire while typing".
- Two-key sequences (`G` then `T`) wait up to one second for the second key.
- **The `?` cheat sheet is generated from the registry**, so it can never fall out of date with the real shortcuts.

*Built (Dec 2026, M4):* only `Q` for Quick add, through a small `useShortcut(key, action)` hook that follows the "ignore" rules above. It grows into the registry when there are more shortcuts to register.

**Why central?** Per-component listeners fight over the same keys, can't see what other screens have registered, and make the cheat sheet impossible to keep accurate.

### 9.6 Styling and accessibility

- `styles/tokens.css` defines the design-board tokens as CSS custom properties: `--color-abyss`, `--color-slate`, `--color-frost`, the priority colors, the type scale, and spacing.
- A **`<Frame>` component** implements the chamfered border: an outer element with the border color and `clip-path`, and an inner element inset by 1 px. It optionally adds the corner knots. Cards, columns, dialogs, and the top bar all use it, so the look is defined once.
- `<Rune>` renders runes with `aria-hidden="true"`. They're decoration, never information.
- **Fonts** (Barlow, Barlow Condensed, and a subset of Noto Sans Runic) are self-hosted as `woff2` (§8.6).
- **Contrast:** the palette was checked on the design board, and axe scans in E2E keep it honest (QR-TEST-05). **Reduced motion:** a global `@media (prefers-reduced-motion: reduce)` rule removes transitions and animations.
- **A card isn't a button; its title is.** The card also holds the "Move to…" button, and screen readers can't reach a button inside a button. The mouse can still click or drag the whole card.
- **A button's accessible name includes the words on it**, so people who control the computer by voice can say what they see.
- **Radix's scroll lock** adds a `<style>` element, which the Content-Security-Policy blocks (§8.6). `shared/ui/styleSingleton.ts` replaces the small package that does it with a style sheet made in code, which is allowed. That kept the policy strict.

### 9.7 Folder structure

```
web/src/
  app/            router, providers (QueryClient, shortcuts, notices), layout, error boundary
  features/
    auth/  sagas/  board/  backlog/  quests/  today/  quick-add/  shortcuts/  demo/
      ├─ components/   UI for this feature
      ├─ hooks/        data hooks (useBoard, useMoveQuest…)
      └─ *.test.tsx    tests next to the code they test
  shared/
    ui/           Frame, Button, Dialog, Menu, Notice, Rune…
    api/          generated OpenAPI types + typed client (§6.6)
    lib/          quickAddParser, dates, norseWeekday
  styles/         tokens.css, fonts
```

Features import from `shared/`, never from each other's internals. This mirrors the API's feature modules (§3.1).

## 10. Dates, time & "Today"

### 10.1 One source of truth: the server

**The server decides what "today" is for each member.** It takes the current moment from an injected clock and converts it to a calendar date in the member's saved timezone:

```csharp
DateOnly TodayFor(Member m) =>
    DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), m.TimeZone).DateTime);
```

From that date the server derives everything date-related and sends the results down:
- `GET /today` returns the groups already sorted, plus `today` itself (FR-TODAY-01).
  - *Built (Dec 2026, M4):* covers active Sagas only. Backlog Quests appear once they're due. A move from Today uses the board's move endpoint with no neighbours, so the Quest goes to the bottom of its new column.
- Every card in board, backlog, and search responses carries a **`dueState`**: `overdue | today | soon | thisWeek | upcoming | none` (FR-QUEST-05). `soon` is tomorrow or the day after, and `thisWeek` the rest of the next 7 days; a done Quest is `none`, never overdue.
  - *Built (Dec 2026, M3):* `MemberToday` works out the member's today and each card's `dueState`, for the board and the backlog. An unknown time zone falls back to UTC. The midnight refetch below isn't built yet: a board left open overnight catches up when it next refreshes.
- The Old Norse weekday (FR-TODAY-06) is looked up from `today`, in the SPA.

**Why not let the browser work it out?** The browser's clock and timezone may differ from the member's saved timezone: a laptop still set to the wrong zone after a trip, or a phone and a laptop that disagree. If the server *and* the browser both computed "overdue", sooner or later they'd disagree, and the card would say one thing while the Today view said another. One source of truth avoids that.

**Midnight:** a tab left open across midnight would show yesterday's states. The SPA sets a timer for the member's next local midnight and refetches then, as well as whenever the window regains focus.
- *Built (Dec 2026, M4), more simply:* the Today view refetches every five minutes and on focus, so it turns over within five minutes of midnight. That also picks up changes made on another device.

### 10.2 The Denver example (FR-TODAY-02)

A member in `America/Denver` has a Quest due `2026-12-02`:

| Moment (UTC) | Denver local time | `TodayFor(member)` | Quest's group |
|---|---|---|---|
| `2026-12-03T06:30Z` | Dec 2, 23:30 | `2026-12-02` | **Due today** |
| `2026-12-03T07:01Z` | Dec 3, 00:01 | `2026-12-03` | **Overdue** |

The server's own timezone never enters into it: the clock returns UTC, and only the member's timezone converts it. This table becomes a unit test as written.

### 10.3 Controlling "now" in tests

- Logic never calls `DateTime.Now` or `DateTime.UtcNow`. It asks .NET's built-in **`TimeProvider`**, which is registered for dependency injection. Production uses the system clock. Tests use **`FakeTimeProvider`** and set any moment they want, like the Denver table above, or a daylight-saving change.
- A small analyzer rule bans `DateTime.Now` and `DateTime.UtcNow` in the API project, so this can't regress quietly.
- **E2E tests don't set the clock.** They ask the server for the member's date (`GET /today`) and give Quests due dates around it. *(Changed Dec 2026: the plan was a test-only endpoint, but E2E now runs the real production images, and those shouldn't contain a way to change the time.)*

### 10.4 Timezone data

- .NET 6+ understands IANA names (`America/Denver`) on Linux. The API's Docker image must include the system **tzdata** package. The official Debian-based ASP.NET images do. **(?)** Verify that if we switch to an Alpine image.
- On save, a timezone is validated by trying to load it. Unknown names are rejected with `400`.
  - *Built (Dec 2026, M4):* only IANA names are accepted. .NET also loads Windows names like "Mountain Standard Time", but browsers can't use those. The settings page lists the zones the browser knows, plus the saved one and UTC.
- Shorthand like `@tomorrow` (FR-QUICK-03) is resolved in the browser, but using the member's **saved** timezone from `/auth/me`, not the device's, so the browser and the server agree on which day "tomorrow" is.

## 11. Demo sandboxes

### 11.1 Demo mode

The demo instance runs **the same image** as production, with `Norn__Mode=Demo`. In demo mode:
- `POST /demo/sandbox` and `/demo/sandbox/reset` are enabled. In production they don't exist (`404`).
- Registration, change-password, and delete-account return `404` (QR-DEMO-04).
- `/auth/me` reports `isDemo: true` and `demoExpiresAt`, which the SPA uses to show the banner (QR-DEMO-03).

**Why one image with a mode switch, not a separate demo build?** The demo is the thing reviewers see, so it should be *exactly* the code that runs in production. A separate build could drift.

### 11.2 "Try the demo", step by step (QR-DEMO-01)

```mermaid
sequenceDiagram
  participant V as Visitor
  participant SPA
  participant API as norn-api (demo mode)
  participant DB as norn_demo database
  V->>SPA: clicks "Try the demo"
  SPA->>API: POST /api/v1/demo/sandbox { timeZone: "America/Denver" }
  API->>API: per-IP rate limit, live-sandbox cap (QR-DEMO-05)
  API->>DB: BEGIN · create demo member · seed Sagas/Quests · COMMIT
  API-->>SPA: 201 + session cookie (24 h absolute expiry)
  SPA->>V: opens the Today view, with the demo banner
```

- The sandbox is an ordinary member row with `is_demo = true`, `demo_expires_at = now + 24h`, a random unguessable email (`demo-<uuid>@demo.invalid`), and **no usable password**. The only way in is the cookie issued here.
- **Every isolation rule from §5.5 applies unchanged**, so visitors can't see each other's sandboxes. No special code was needed for that.
- **Coming back** in the same browser within 24 hours: the cookie is still valid, so the visitor resumes their sandbox.
- **"Start over"** deletes the current sandbox member (cascading through everything it owns), creates a fresh one, and swaps the cookie.

### 11.3 Seeding with relative dates (QR-DEMO-02)

The sample data is a **seed plan written in C#**, not a SQL dump. It's a list of Sagas and Quests where each due date is an *offset* from today:

```csharp
new SeedQuest("JOB", "Send portfolio link to recruiter", Status.Skuld, Priority.Urgent, DueInDays: -2)
```

At creation time, each offset is applied to the visitor's Today, computed from the `timeZone` the browser sends, which is validated and falls back to UTC. So **every visitor, on any day, sees some overdue, some due today, and some upcoming Quests**, and the Today view is never empty. Ranks are produced with `KeysBetween` (§7.7). The same plan seeds local development databases, so developers and reviewers see the same world.

**Why code and not a SQL dump?** A dump has fixed dates, which go stale within a week, and it would bypass the app's own rules and rank generation.

### 11.4 Expiry and cleanup (QR-DEMO-03)

- A **hosted background service** inside the demo API runs every 10 minutes and deletes expired sandboxes in batches of 100: `DELETE FROM members WHERE is_demo AND demo_expires_at < now()`. Cascading foreign keys remove everything they owned.
- **If a run fails**, nothing is lost: the job is idempotent, meaning it's safe to run repeatedly, and the next run catches up. Each run logs how many sandboxes it removed and how many expired ones remain. A growing "remaining" number shows up in monitoring (NFR-REL-05).
- **On every deploy**, a one-off `demo-reset` command removes *all* sandboxes, so nobody lands in a sandbox seeded by older code (QR-DEMO-03).
- The live-sandbox cap (500) puts a hard ceiling on storage even if cleanup stalls: at most about 20,000 Quest rows, which is trivial for PostgreSQL.

### 11.5 Abuse limits (QR-DEMO-05)

- At most **10 sandbox creations per IP per hour** (§8.4).
- At most **500 live sandboxes**. At the cap, visitors get a friendly "The demo is busy, try again in a few minutes" (`429`) instead of an error.
- Demo sandboxes are bound by the same limits as everyone else: 50 Tasks, 20 Links, and 20 Relations per Quest, and title and description length limits.

### 11.6 Separation from production (QR-DEMO-04)

| Layer | Production | Demo |
|---|---|---|
| Hostname | `nornboard.tech` | `demo.nornboard.tech` |
| API container | `norn-api` | `norn-api-demo` (same image, `Mode=Demo`) |
| Database | `norn` | `norn_demo` |
| Database user | `norn_app`, with rights on `norn` only | `norn_demo_app`, with rights on `norn_demo` only |
| Secrets | prod `.env` | demo `.env` (different cookie keys) |
| Backups | nightly (§13) | **none**, since it's disposable by design |

Even if the demo API were fully compromised, its database user **has no permission** to read the production database. And because of the `__Host-` cookie rule (§8.2), demo cookies can never touch production sessions.

## 12. Testing strategy

### 12.1 The layers

| Layer | Covers | Tools | Runs |
|---|---|---|---|
| **Backend unit** | Pure domain logic: `KeyBetween`/`KeysBetween` and rebalancing (§7), Today grouping and `dueState` with the Denver table (§10.2), Saga key rules, demo seed offsets | xUnit, Shouldly, **FsCheck** (property-based), `FakeTimeProvider` | Every PR, in seconds |
| **Frontend unit/component** | `quickAddParser` (every shorthand form), `norseWeekday`, optimistic update and rollback in `useMoveQuest` (S13), shortcut registry (no firing in inputs), components' accessible names | Vitest, React Testing Library, **MSW** (fake API responses) | Every PR |
| **API integration** | **Every endpoint**: success, validation errors, `401`, cross-member `404` (NFR-SEC-01), and for moves and edits the concurrency scenarios S3–S9 and S12 (§7.9). Real HTTP pipeline, real database | `WebApplicationFactory`, **Testcontainers** (PostgreSQL 17, same as production) | Every PR. Docker is available on GitHub's Linux runners |
| **Contract** | The OpenAPI document matches the API, and the generated TypeScript client matches the document. Responses validate against the schema (§6.6) | `ContractTests`, `openapi-typescript --check`, and a contract check in every API test client | Every PR |
| **E2E** | The main path of every **Must** story at desktop size in Chromium and WebKit. The **two-tab concurrent move** (FR-BOARD-07). One phone-size smoke test (QR-TEST-04) | **Playwright** against the full Docker Compose stack | Every PR |
| **Accessibility** | Every main screen: zero *serious* or *critical* axe issues. One keyboard-only E2E journey: sign in, Quick add, move a card, open it, close it | `@axe-core/playwright` | Every PR, inside the E2E run |
| **Performance** | NFR-PERF-01 budgets on the Today view and on a 200-Quest board | Lighthouse CI against seeded data | On merges to `main` (too slow and noisy for every PR) |

### 12.2 Test data and isolation

- **API tests:** **one** PostgreSQL container per test run, shared through an xUnit fixture and migrated once. Every test **registers its own fresh member(s)** with unique emails. Because every query is scoped to the member (§5.5), tests can't see each other's data, so they can run in parallel with no cleanup between them. This also proves isolation again on every run.
- **Concurrency tests** fire real parallel HTTP requests (`Task.WhenAll`) from separate clients and assert outcomes, e.g. S5: "all succeed, all ranks unique, all cards present". They repeat each scenario many times to shake out timing-dependent bugs.
- **E2E tests** create their member and starting data **through the API** in a setup helper, not by clicking through the UI, so each test starts fast from a known state. Due dates are worked out from the server's own date (§10.3).

### 12.3 Traceability (QR-TEST-08)

- xUnit tests carry `[Trait("Req", "FR-BOARD-07")]`. Playwright tests are tagged the same way (`@FR-BOARD-07`), so `npm test -- --grep @FR-BOARD-07` runs one requirement's.
- A small script builds a **requirement → tests report** from those tags, publishes it as a CI artifact, and **fails CI if any Must requirement has zero tests**.

### 12.4 Coverage

Coverage is reported on every PR (coverlet for .NET, Vitest's built-in coverage for the frontend). The **domain logic** (ordering, dates, parsing) must stay at **80% line coverage or more** (QR-TEST-06). There's no blanket target for the rest. Chasing a number on glue code produces tests that check nothing.

### 12.5 Keeping E2E reliable (QR-TEST-07)

- **No fixed waits**, ever. Playwright's web-first assertions (`await expect(card).toBeVisible()`) wait for exactly the condition needed.
- **Reduced motion is on**, so nothing waits for decoration.
- **A page error or anything the Content-Security-Policy blocks fails the test**, whatever it was testing. Development has no such policy, so only these tests can see it.
- Elements are selected by **role and accessible name** (`getByRole('button', { name: 'Move to…' })`), not by CSS classes. This makes tests sturdier, and it doubles as an accessibility check.
- **`retries: 0` in CI.** A retry hides flakiness instead of fixing it. Failed tests upload a Playwright **trace** for diagnosis.
- A flaky test is fixed or quarantined, with an issue opened, within a week.

### 12.6 Deliberately not tested

- **Third-party libraries' internals** (EF Core, dnd-kit, Radix). We test our use of them, not their correctness.
- **Pixel-perfect visuals.** No screenshot comparison in v1: it's brittle with fonts and clip paths, and the design is still settling. Revisit after M4.
- **Load testing** beyond the Lighthouse budgets. With fewer than 10 concurrent users (A5), a load test would measure nothing useful.
- **Hostinger itself.** Smoke tests after each deploy (§13.5) check that *our* deployment works.

## 13. Deployment, operations & CI/CD

### 13.1 Environments

| Environment | What runs | Database | Purpose |
|---|---|---|---|
| **Local** | `docker compose up` starts PostgreSQL. The API runs with `dotnet watch`, and the SPA with Vite's dev server, which forwards `/api` to the API, so it's same-origin like production | Local container, seeded from the demo seed plan (§11.3) | Day-to-day development (QR-CI-04) |
| **CI** | GitHub Actions runners | Testcontainers per run; Compose for E2E | Verify every change |
| **Production** | VPS, `nornboard.tech` | `norn` | Real use |
| **Demo** | VPS, `demo.nornboard.tech`, `Mode=Demo` | `norn_demo` | Public sandboxes |

### 13.2 Images

Two images, both **multi-stage builds**: a heavy build stage, then a small runtime stage that contains only what's needed to run.
- **`norn-api`**: built with the .NET SDK, running on the ASP.NET runtime image (Debian-based, includes tzdata, §10.4). It includes the app and its admin commands: `migrate` (brings the schema up to date, then exits), and later `reset-password` and `demo-reset`. It runs as a **non-root** user.
  - *Built (Dec 2026):* `api/Dockerfile`, `web/Dockerfile`, and `deploy/Caddyfile`. `migrate` replaced a separate EF migration bundle: it's the same code in the same image, with one less build artifact.
- **`norn-web`**: the SPA is built with Node, then served from a **Caddy** image together with the `Caddyfile`. This one image is both the static file server and the reverse proxy.

Images are tagged with the **git commit SHA** and pushed to GitHub Container Registry (GHCR). Deploys always reference an exact SHA, so rolling back means redeploying an older tag.

### 13.3 The VPS

```
/opt/norn/
  compose.yaml     web (Caddy), api, api-demo, postgres, backup
  .env             production secrets (root-only, §8.7)
  .env.demo        demo secrets
  volumes:         pgdata, caddy-data (TLS certificates)
```

- Ubuntu 24.04 LTS with Docker, on a Hostinger **KVM 1** in a US data center. The firewall (ufw) allows only **22**, **80**, and **443**. PostgreSQL is **never** exposed outside the Docker network.
- **SSH:** root logs in with a strong random password kept in 1Password, not a key (decision log, 2026-12-13). To make guessing hopeless: fail2ban bans an address after 5 wrong tries (longer each time it comes back), SSH allows 3 tries per connection and 30 s to log in, and the password is 24+ random characters. Automatic deploys (M2 pipeline) use their own separate key, kept only in GitHub's secrets.
- `deploy/server/setup.sh` prepares a fresh server in one run, and is safe to run again:
  - updates, with automatic security updates;
  - a 2 GB swap file;
  - Docker and Docker Compose, from Docker's official repository;
  - log rotation;
  - the firewall, fail2ban, and the SSH limits;
  - `/opt/norn`.
- Caddy obtains TLS certificates for both hostnames automatically once the domain's DNS points at the VPS (A3).
- Memory budget for the entry-level plan (A2): PostgreSQL tuned small (`shared_buffers` ~256 MB), each API process capped with `DOTNET_GCHeapHardLimit`, and workstation GC. **(?)** Measure real usage during M0.
- Docker log rotation (`max-size` 10 MB × 3 files per container) so logs can't fill the disk.

### 13.4 Safe migrations (QR-CI-03)

Migrations follow the **expand → migrate → contract** pattern, so the *previous* app version always works against the *new* schema. That's what makes a rollback safe:
1. **Expand:** add new tables or nullable columns. Old code ignores them.
2. **Migrate:** release code that uses the new shape and backfills data.
3. **Contract:** in a *later* release, remove what's no longer used.

A destructive change (dropping or renaming a column) **never** ships in the same release as the code that stops using it. `migrate` runs as a one-off container **before** the new API containers start. If it fails, the deploy stops and the old version keeps running.

### 13.5 The pipeline

```mermaid
flowchart LR
  subgraph PR["Every pull request"]
    L["Lint, format,<br/>type-check"] --> B["Build"]
    B --> U["Unit tests<br/>API + web"]
    B --> I["API tests<br/>Testcontainers"]
    B --> C["Contract check"]
    U & I & C --> E["E2E + axe<br/>Compose stack"]
    B --> S["gitleaks +<br/>dependency scan"]
  end
  subgraph Main["Merge to main"]
    P["Build & push images<br/>tagged :sha, then :main"] --> M["VPS timer notices :main<br/>pulls, runs migrate"]
    M --> D["compose up -d<br/>(prod + demo)"]
    D --> R["demo-reset"]
    R --> K["Smoke tests:<br/>health + Playwright smoke<br/>vs prod & demo"]
    K --> LH["Lighthouse CI"]
  end
  E & S --> Gate{"All green?<br/>branch protection"}
  Gate -->|merge| P
```

- **Branch protection** on `main`: every check must pass and PRs are required. Nobody, including you, pushes straight to `main` (QR-CI-01).
- **Pull deploys (decision log, 2026-12-13).** Nothing logs in to the server to deploy, so **no deploy key exists**. CI only publishes images. On the VPS, `norn-deploy.timer` runs `deploy/server/deploy.sh` every minute. When `:main` points at a new commit, it:
  1. pulls both images for that SHA;
  2. fetches that commit's `deploy/compose.prod.yaml`;
  3. runs `migrate`;
  4. restarts the containers;
  5. waits for `/health/ready` through Caddy.

  A build that fails isn't retried every minute. The smoke test waits for `/api/v1/health/version` to report the new SHA, then checks health, pages, client routes, security headers, and the HTTPS redirect. It runs in the GitHub environment `production`, once the repository variable `NORN_URL` is set.
- **E2E + axe (built Dec 2026)** runs beside the other test jobs, not after them, to keep PRs quick. It uses `deploy/compose.prod.yaml` with the small changes in `e2e/compose.test.yaml`. Images are only published if it passes, so a build that fails it is never deployed.
- **Not built yet:** branch protection, the requirement → tests report (§12.3), demo-reset, and Lighthouse CI.
- **Smoke tests** after a deploy check `/health/ready` on both hosts, then run a short Playwright journey: the sign-in page loads, and the demo creates a sandbox and shows the board. A failure alerts you (13.7).

### 13.6 Backups and restore (QR-BACKUP-01, NFR-REL-01–03)

- **Nightly at 03:00 Denver (10:00 UTC)**, `norn-backup.timer` on the VPS runs `deploy/server/backup.sh`:
  1. `pg_dump -Fc norn`;
  2. `pg_restore --list` checks the dump is readable;
  3. the dump is streamed into `restic backup` (restic runs from its official Docker image, so nothing extra is installed);
  4. the backup goes to a private **Backblaze B2** bucket over its S3 API (open question 7). B2's free tier covers Norn's size, within C4.
  - The newest dump also stays on the server, for quick restores.
  - *Built (Dec 2026):* a host timer instead of a `backup` container. It matches the deploy timer and needs no cron inside a container.
  - Set up with `deploy/server/install-backup.sh`.
  - Its **restic password** lives only in `/opt/norn/backup.env` and in 1Password. Without it, nobody can read the backups.
- **restic encrypts everything** before it leaves the server, and enforces retention: `forget --keep-daily 14 --keep-weekly 8 --prune`.
- **The demo database isn't backed up.** It's disposable by design (§11.6).
- **Monthly restore drill:** a script (`deploy/server/restore-check.sh`) restores the latest backup into a throwaway PostgreSQL container, runs sanity checks (row counts per table, newest `updated_at`), and appends the result to `docs/runbook.md`'s drill log. **A backup you've never restored is just a hope.**
- **Targets:** RPO ≤ 24 h, since backups are nightly. RTO ≤ 4 h, since the runbook covers a new VPS, Docker, a restore from restic, and a deploy of the last known-good SHA.

### 13.7 Logging, health, and alerts (NFR-REL-05, NFR-SEC-08)

- **Logs:** the API writes structured JSON with a `traceId` on every line, matching the `traceId` in error responses (§6.3). Passwords, cookies, and Quest content are never logged. Request logging records method, route template, status, and duration only.
- **Health:** `/health/live` checks the process is up. `/health/ready` also checks the database is reachable (§6.5).
- **Alerting:** a free external uptime monitor calls both hosts' `/health/ready` every few minutes and notifies you within 5 minutes of a failure (NFR-REL-05). A small cron script on the VPS sends an alert when disk usage passes 85%, or when the backup or sandbox-cleanup jobs report a failure.

### 13.8 Rollback (QR-CI-02)

1. Find the last good SHA (GHCR tags or the deploy history in GitHub Actions).
2. On the VPS, write it to `/opt/norn/pin`. Within a minute the deploy timer pulls those images and restarts the containers. Delete the file to follow `main` again. Thanks to expand/contract (13.4), the old code works with the current schema, so **no database rollback is needed**.
3. Verify with the smoke tests.

The target is under 10 minutes, and the steps are documented in the runbook. Automatic rollback is deliberately left out: with one developer, a deliberate one-click rollback is simpler and less surprising.

## 14. Repository layout & conventions

### 14.1 Layout

```
norn/
  api/
    src/Norn.Api/              the API: Program.cs, Modules/{Accounts,Sagas,Quests,Board,Today,Demo,Shared}
    tests/Norn.Api.UnitTests/
    tests/Norn.Api.IntegrationTests/
    openapi.json               committed contract (§6.6)
    Dockerfile
  web/
    src/                       §9.7
    Dockerfile                 builds the SPA into the Caddy image
    Caddyfile
  e2e/                         Playwright tests, fixtures, compose override for tests
  deploy/
    compose.yaml               production + demo stack (§13.3)
    backup/                    backup container: scripts, restic config
    scripts/                   deploy.sh, restore-drill.sh, disk-alert.sh
  docs/
    requirements.md  design.md  runbook.md
    adr/                       0001-….md, 0002-….md (§16)
  .github/
    workflows/                 pr.yml, main.yml
    pull_request_template.md
  compose.yaml                 local development (§13.1)
  .env.example
  README.md
```

### 14.2 Conventions (QR-DOC-03)

- **Branching:** trunk-based. `main` is always deployable. Work happens on short-lived branches (`feat/board-moves`, `fix/today-timezone`) that are merged through PRs within days, not weeks.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`), which makes the history readable and a changelog easy to generate. PRs are **squash-merged**, giving one commit per change on `main`.
- **PR template:** what and why, the **requirement IDs** covered, how it was tested, screenshots for UI changes, and a checklist (tests added, docs updated, no secrets).
- **C#:** `.editorconfig` + `dotnet format`, nullable reference types on, analyzers with **warnings as errors**, plus the banned-API rule for `DateTime.Now` (§10.3).
- **TypeScript:** `strict` mode and **oxlint** (the linter Vite's template now ships; much faster than ESLint, with the same `jsx-a11y` accessibility rules and `react/no-danger` banning `dangerouslySetInnerHTML`, §8.6).
- **Tests:** .NET tests use the **Microsoft Testing Platform** runner (opted in through `global.json`), which .NET 10's `dotnet test` requires for xUnit v3.

## 15. Risks & open questions

| Risk / question | Likelihood | Impact | Mitigation / next step |
|---|---|---|---|
| **Subtle bugs in the ordering logic** (§7) | Medium | High: lost or duplicated cards break trust (G5) | Property-based tests for `KeyBetween`, repeated concurrency tests for S3–S9, and the unique index as a database-level backstop |
| **Scope or time overrun**: solo, part-time, many technologies | High | High | MoSCoW order. Every milestone ends **deployed and demo-able**, so stopping early still leaves a working product |
| **The VPS runs out of memory** with two APIs + PostgreSQL + Caddy | Medium | Medium | Measure in M0. GC heap limits and small PostgreSQL settings (§13.3). Fallback: a bigger plan, or move the demo to the cheapest separate VPS |
| **Single server = single point of failure** | Low | Medium | Accepted (NFR-REL-04: 99%). Off-site backups, a rehearsed restore, and a 4-hour RTO runbook |
| **Flaky E2E tests** slow everything down | Medium | Medium | Rules in §12.5. Quarantine within a week |
| **Accessible drag and drop is harder than expected** | Medium | Medium | dnd-kit's keyboard sensor + the "Move to…" menu as a guaranteed fallback. A keyboard-only E2E journey catches regressions |
| **Learning curve** (Testcontainers, dnd-kit, Caddy, restic) | High | Low–Medium | Each new tool first shows up in M0's walking skeleton (§17), in its simplest form, before features depend on it |
| **Demo abuse** | Low | Medium | Rate limits, the 500-sandbox cap, 24-hour expiry, and a separate database user (§11) |
| **Open:** domain name (requirements OQ 6) | — | Blocks HTTPS in production | Decide before the end of M0, which deploys the walking skeleton |
| **Open:** backup storage provider (requirements OQ 7) | — | Blocks backups | Decide before M5. B2 or R2 free tier |
| **Open:** confirm Hostinger VPS plan specs and price (A1, A2) | — | Could change the memory plan | Check before M0 |

## 16. ADRs to write

An ADR (architecture decision record) is a one-page record of a single significant decision: its context, the decision itself, the alternatives, and the consequences. ADRs live in `docs/adr/`, numbered, and are never edited after acceptance. A later ADR *supersedes* an earlier one instead. They're written during M0, distilled from this doc:

| # | Decision | Source |
|---|---|---|
| 0001 | A modular monolith on a single VPS with Docker Compose | §3, §13 |
| 0002 | Fractional rank keys with neighbor-based, row-locked moves | §7 |
| 0003 | Cookie sessions with ASP.NET Core Identity, not JWTs | §4, §8 |
| 0004 | The server owns "today" and due states | §10 |
| 0005 | One image with a demo mode, a separate database, and a separate database user | §11 |
| 0006 | The API contract is generated from code and enforced in CI | §6.6 |

## 17. Build plan

**Target: a complete, deployed tool by December 31, 2026.** Claude writes the code and opens a pull request for each chunk of work. I review, test, and merge, and handle anything involving accounts or money (the VPS, the domain).

| Week | Dates | Milestones |
|---|---|---|
| 1 | Dec 5–11 | M0 + M1 |
| 2 | Dec 12–18 | M2 (buy the VPS and domain around Dec 12) + M3 |
| 3 | Dec 19–25 | M4: every Must done |
| 4 | Dec 26–31 | Top Shoulds from M5, plus buffer |

**Deferred to January (optional):** M6 (demo sandboxes, restore-drill automation, Lighthouse CI) and M7 (Coulds, ADRs, portfolio write-up). One manual restore test happens in M2.

Four principles shape the order:

1. **Usable early.** A basic personal board ships by M2. Everything after that improves a tool I already rely on.
2. **Deploy early.** Shipping to the real server happens in M2, not at the end. Leaving deployment until the end is the classic way projects fail in their final week.
3. **Make it work, then make it right.** M1 builds a deliberately *simple* move (rank keys, no conflict checks). M3 starts by writing the two-tab test from §7.9, **watching it fail**, and then adding the version checks and locking. Seeing the bug before fixing it is the best way to understand *why* §7 is designed the way it is. The risk in the meantime is small: it's one person, usually in one tab.
4. **Backups the moment real data exists.** Backups ship together with the first deploy (M2), not with the other operations work.

| Milestone | What gets built | Completes | Done when |
|---|---|---|---|
| **M0 — Local walking skeleton** | Dev tools installed. Repo layout (§14). The API with `/health`, the SPA showing "Hello, Norn" plus the API's health, PostgreSQL in local Compose. One unit test on each side. A PR pipeline in GitHub Actions. Design tokens + `<Frame>` | QR-CI-04 (local setup), QR-CI-01 (start) | `docker compose up` works, the page shows "API: healthy", and CI is green on a PR |
| **M1 — Personal board (local)** | Register, log in, log out (Identity + cookies), the member filter (§5.5). Sagas, and Quests with title, description, priority, and due date. The board with drag and drop and the **simple** move (rank keys only). The "Move to…" menu | FR-AUTH-01–04 · FR-SAGA-01–03 · FR-QUEST-01, 02, 04, 05, 09 · FR-BOARD-01–04 (basic) | I can manage my own Quests on the board, locally |
| **M2 — Ship it** | Hostinger VPS, domain, HTTPS (Caddy), images, the main pipeline with deploy + smoke test, **nightly backups** with restic, Operator reset command | QR-CI-02, 03 · QR-BACKUP-01 · FR-AUTH-09 | **I use Norn day to day** from any computer, and a backup exists off the server |
| **M3 — Make it right** | Concurrency per §7: ETags, `412`/`409`, row locking, rebalance, S1–S13 tests (starting with the failing two-tab test). Isolation tests on every endpoint. The contract check. E2E + axe in CI. Backlog. Tasks | FR-BOARD-07 · FR-BACKLOG-01–04 · FR-QUEST-06 · NFR-DATA-01–03 · NFR-SEC-01 · QR-TEST-02–05 | All of S1–S13 pass. *The deepest architecture lessons happen here: budget the most time* |
| **M4 — Daily-driver features** | The Quest Log with notes (first, straight after M3), Today view with server-owned dates (§10), Quick add + shorthand parser, board filters in the URL, profile and timezone | FR-QUEST-13 · FR-TODAY-01–03 · FR-QUICK-01, 02 · FR-FILTER-01 · FR-AUTH-06 | **Every Must is done** |
| **M5 — Desktop polish & Shoulds** | Keyboard shortcuts + cheat sheet, side panel, archive and restore, Links, Relations, Markdown, search, lockout, empty states, phone usability | The Should list in requirements §9 | Deployed. axe budget met |
| **M6 — Demo & operations hardening** | Demo mode + sandboxes + cleanup, monthly restore drill, monitoring and alerts, the runbook, Lighthouse CI | QR-DEMO-01–05 · NFR-REL-02–05 · NFR-PERF-01 | A restore drill passes. The demo works on desktop and phone |
| **M7 — Coulds & portfolio polish** | Chosen Coulds (progress bar, completion moment, Norse weekday…), README with screenshots, API reference, ADRs, the write-up on conflict-safe ordering | Coulds · QR-DOC-01, 02 · requirements §11 | Every box in requirements §11 is ticked |

**How each milestone is delivered:** as one or more pull requests, each with a plain-language summary of what changed and how to try it, followed by a short review and an optional self-check quiz.

---

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Round 1 drafted: §3 Architecture, §5 Data model, §7 Card ordering. |
| 2026-12-04 | Round 2 drafted: §6 API, §8 Security, §10 Time, §11 Demo sandboxes. Stale-version responses changed from 409 to 412 in §3 and §7 to match HTTP semantics. Member deletion cascades added to §5.2. |
| 2026-12-04 | Round 3 drafted: §1, §2, §4, §9 Frontend, §12 Testing, §13 Deployment & operations, §14 Repository, §15 Risks, §16 ADRs, §17 Build plan. Deployment moved to M0 (walking skeleton). |
| 2026-12-04 | §17 re-sequenced around the real goals (daily tool for my master's + learning architecture): a usable personal board by M2, deploy + backups in M2, "make it work, then make it right" with concurrency hardening in M3. Now M0–M7. |
| 2026-12-06 | §17: December 31 target and delivery model (Claude builds via PRs; I review and merge). M6/M7 deferred to January. §14.2: oxlint instead of ESLint/Prettier; Microsoft Testing Platform for .NET tests. Local PostgreSQL uses host port 5433. |
| 2026-12-17 | Added the Quest Log (FR-QUEST-13): the `quest_log` table in §5.2, its endpoints in §6.5, and a place at the start of M4 in §17. |
| 2026-12-18 | Built the Quest Log (FR-QUEST-13). Added a note to §5.2 on how merging works and what isn't logged yet. |
| 2026-12-18 | §10.1: `dueState` gains `soon` (the next two days), and is now built. Cards also carry `inColumnSince` and `noteCount` from the Quest Log. |
| 2026-12-28 | Built the Today view (FR-TODAY-01–04), which `/` now opens; `/board` opens the last board (§9.1). Notes in §10.1 on what it covers and how it handles midnight; §6.5 gives the response's shape. |
| 2026-12-28 | Built Quick add (FR-QUICK-01, 02). Notes in §6.7 and §9.5 on what waits: the shorthand and the shortcut registry. |
| 2026-12-28 | Built profile settings (FR-AUTH-06): `PATCH /auth/me`, the `/settings` page, and three on/off columns on `members`. |
| 2026-12-28 | Built filters (FR-FILTER-01, 03) on the board and backlog (§9.1). §10.1: `dueState` gains `thisWeek`, so the server also decides what "due this week" means. |
| 2026-12-29 | Built the E2E and accessibility tests (§12, §13.5). §10.3: they use the server's own date instead of a test-only clock. §9.6: notes on cards, button names and the scroll lock, from what the tests found. |
| 2026-12-29 | Built the contract check (§6.6, QR-TEST-03), with notes on what differs from the plan: a test generates the document, and the app keeps its own small client. |
| 2026-12-29 | Rewrote the README (QR-DOC-01): what Norn is, screenshots, architecture and quickstart. `npm run screenshots` in `e2e/` retakes the pictures with made-up data. The demo link waits for the demo (M6). |
| 2026-12-30 | §7.8: how the Quest window handles failed saves, unsaved edits, and a Quest edited in another tab. |
