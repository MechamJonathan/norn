# Norn

[![CI](https://github.com/MechamJonathan/norn/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MechamJonathan/norn/actions/workflows/ci.yml)

A calm, fast kanban planner for one person with too many things going on. Work is grouped into **Sagas** (a job search, a thesis) and split into **Quests** that move across a board. The columns are named after the three Norns, who weave fate in Norse myth: **Skuld** is what shall be (to do), **Verdandi** is what is (in progress), and **Urd** is what has been (done).

**Live at [nornboard.tech](https://nornboard.tech).** Sign-up is by invite only, so the screenshots below are the tour until a public demo is ready.

![The board for a Saga called Job search, with Quests in the Skuld, Verdandi and Urd columns](docs/images/board.png)

| Today: what needs me, across every Saga | A Quest: details, Tasks and its history |
|---|---|
| ![The Today view, listing Quests that are overdue, due today and in progress](docs/images/today.png) | ![An open Quest with its priority, due date, description, a checklist of Tasks and the Quest Log](docs/images/quest.png) |

## Why I built it

My to-dos were scattered across notes apps, browser tabs and my memory. Jira is too much ceremony for one person, and simple to-do lists don't show work moving through stages or what needs attention *today*.

It's also a learning project. I wanted to build, ship and run a full-stack app the way a professional team would, so I chose a small set of features done properly over a long list.

## What it does

- **Board:** drag Quests between columns, or use the keyboard or a "Move to…" menu.
- **Today:** what's overdue, due today and in progress, across every Saga. Norn opens here.
- **Quick add:** press `Q` on any screen, type a title, press Enter.
- **Backlog:** ideas stay off the board until I commit to them.
- **Quests** have a priority, a due date, a checklist of Tasks, and a **Quest Log** that records what changed and holds notes.
- **Filters** by priority and due date, kept in the page's address so they can be bookmarked.
- **A hero** who levels up as Quests get finished. It can be switched off.

## How it's built

**React + TypeScript** (Vite, TanStack Query) · **ASP.NET Core** on .NET 10 · **PostgreSQL 17** · **Docker** · **Caddy** · **GitHub Actions** · **Playwright**

```mermaid
flowchart LR
  Browser["React app<br/>(in the browser)"]
  subgraph VPS["One small server, Docker Compose"]
    Caddy["Caddy<br/>HTTPS, serves the app"]
    API["ASP.NET Core API"]
    DB[("PostgreSQL 17")]
    Backup["Nightly backup"]
  end
  Store[("Off-site storage<br/>encrypted")]
  GitHub["GitHub Actions<br/>tests, then builds images"]
  Browser -- "HTTPS" --> Caddy
  Caddy -- "/api" --> API
  API --> DB
  Backup --> DB
  Backup --> Store
  VPS -. "checks for a new build every minute" .-> GitHub
```

The parts I'd point a reviewer to:

- **Moves that can't silently overwrite each other.** Move a card in two tabs at once, and each move is either applied to the latest board or visibly refused. Every change says which version it's based on, and the server locks only the cards involved. A card's position is a string that sorts between its neighbors', so a move normally changes one row. ([Design §7](docs/design.md#7-card-ordering-conflict-safe), [tests](api/tests/Norn.Api.IntegrationTests/ConflictSafeMovesTests.cs))
- **The web app and API can't drift apart.** The API describes itself in [`api/openapi.json`](api/openapi.json), and the web app's types are generated from it. The API tests check every response against it. ([Design §6.6](docs/design.md#66-the-contract-qr-test-03))
- **Members can't see each other's data.** Every query is limited to the signed-in member, and someone else's Quest looks exactly like one that doesn't exist. ([Design §5.5](docs/design.md#55-data-isolation-nfr-sec-01-enforced-and-not-just-remembered))
- **Tests that use the real thing.** API tests run against a real PostgreSQL. Browser tests run the production images in Chromium and WebKit, including keyboard use and accessibility checks.
- **Deploys without a key to the server.** Merging to `main` publishes images only if every check passes. The server fetches them itself, so CI has no way in. ([Runbook](docs/runbook.md#how-deploys-work))
- **Backups that have been restored.** The database is encrypted and copied off the server every night, and a script proves the newest copy can be restored. ([Runbook](docs/runbook.md#backups))

### Where things are

| | |
|---|---|
| [`api/`](api) | The API, by feature, and its tests |
| [`web/`](web) | The React app |
| [`e2e/`](e2e) | Browser tests, and the script that takes these screenshots |
| [`deploy/`](deploy) | Production Compose file, Caddy, and the server's scripts |
| [`docs/requirements.md`](docs/requirements.md) | What Norn must do, and a log of every decision |
| [`docs/design.md`](docs/design.md) | How it works, and why it's built that way |
| [`docs/runbook.md`](docs/runbook.md) | How to run it in production |

### What's next

A public demo with sample data, and alerts if the site goes down.

## Run it locally

**You need:** .NET 10 SDK, Node 24+, Docker Desktop (running).

```bash
git clone https://github.com/MechamJonathan/norn.git
cd norn
```

Then use three terminal tabs, all in the repo folder.

1. **Database** (PostgreSQL in Docker, on port 5433):
   ```bash
   docker compose up -d
   ```
2. **API** (http://localhost:5080). In development it creates or updates the database tables automatically on startup:
   ```bash
   dotnet run --project api/src/Norn.Api
   ```
3. **Web app** (http://localhost:5173). The first time, run `npm install --prefix web`, then:
   ```bash
   npm run dev --prefix web
   ```

Open **http://localhost:5173** and create an account. It stays on your computer, so any email address will do. For the invite code, use **`local-dev-invite`** (set in `appsettings.Development.json`; production uses its own secret code).

Stop everything with **Ctrl + C** in the API and web tabs, then `docker compose down`.

## Run the tests

```bash
dotnet test --solution api/Norn.slnx   # API integration tests (starts a throwaway PostgreSQL container)
npm test --prefix web                  # Web app tests
npm run lint --prefix web              # Web app lint
```

**Browser tests** run the production build in Chromium and WebKit, on its own ports and with its own throwaway database, so your local data isn't touched. The first time, run `npm install && npx playwright install chromium webkit` in `e2e/`. Then, in `e2e/`:

```bash
npm run up     # build and start Norn at https://localhost:8443 (run it again after changing the app)
npm test       # all of them, or e.g.: npm test -- board --project=chromium
npm run down   # stop it and delete its data
```

`npm run screenshots` retakes the pictures above, with made-up data. It needs `npm run up` first.

**The API contract:** the web app's types are generated from the API's own description, `api/openapi.json`. After changing an endpoint, update both and commit them (the first time, run `npm install` in `web/api-types/`):

```bash
npm run update --prefix web/api-types
```

CI runs all of these automatically on every pull request, and fails if the contract is out of date.

## Database changes (migrations)

The schema lives in code (`api/src/Norn.Api/Shared/Persistence`). After changing it, create a migration:

```bash
dotnet tool restore   # first time only: installs the pinned dotnet-ef tool
ASPNETCORE_ENVIRONMENT=Development dotnet ef migrations add <Name> --project api/src/Norn.Api --output-dir Shared/Persistence/Migrations
```
