# Norn

A desktop-first kanban app for planning my work as **Sagas** and **Quests**, moving through
**Skuld** (to do), **Verdandi** (in progress), and **Urd** (done).

> 🚧 Under construction: milestone M0 (walking skeleton).

## Docs
- [Requirements](docs/requirements.md)
- [Technical design](docs/design.md)

## Tech stack
React + TypeScript · ASP.NET Core (.NET 10) · PostgreSQL · Docker · Playwright · GitHub Actions

## Run it locally

**You need:** .NET 10 SDK, Node 24+, Docker Desktop (running).

Use three terminal tabs, all starting in the repo folder.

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

Open **http://localhost:5173**. To create an account locally, use the development invite code **`local-dev-invite`** (set in `appsettings.Development.json`; production uses its own secret code).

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
