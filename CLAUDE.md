# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

24 Cups is a community site for a coffee advent calendar: open a door a day, log brews, rate them, compare with others and in groups. A Go server with SQLite serves a React SPA, and the whole thing ships as a single static binary.

**Spoilers:** `data/coffees.json` holds the real lineup. Don't quote its contents in output unless asked. Tests seed their own fake coffees.

## Commands

```sh
make dev                      # Go server on :8080, rate limits off, passkeys on for localhost
cd web && npm run dev         # Vite on http://localhost:5173, proxies /api to :8080
DAY=3 make dev                # pretend it's December 3 (server tells the frontend too)

make test                     # go test ./... plus the frontend typecheck (tsc -b)
go test ./internal/app -run TestRatingsAndSpoilers   # one Go test
cd web && npm run typecheck   # frontend only; there are no frontend tests

make build                    # npm ci + vite build into web/dist, then CGO_ENABLED=0 go build -o 24cups
./24cups -db advent.db
```

Use `http://localhost:5173`, not `127.0.0.1`, in dev, because passkeys are bound to the hostname. `embed.go` embeds `web/dist` (it holds `.gitkeep` so Go builds without a frontend build) and `data/coffees.json`. Every flag also has an env var. See `cmd/24cups/main.go` and `docs/configuration.md`.

## Architecture

### Backend (`internal/app`, a single package)

- **Routing**: everything is registered in `routes()` in `http.go` using Go 1.22 method patterns on `http.ServeMux`. Handlers return `error`. Use `errf(status, ...)` for client-facing errors. `sql.ErrNoRows` becomes a 404, and any other error is logged and becomes a 500. Pick the wrapper by who may call the route:
  - `s.h(fn)` for public routes.
  - `s.authed(fn)` for signed-in users only. It also applies the per-user and write rate limits.
  - `s.maybeAuthed(fn)` for routes signed-out visitors can use. They get a pseudo-`User` with `anon: true` (see `anon.go`).
- **CSRF**: every non-GET `/api/` request must carry an `X-Requested-With` header. The frontend `api.ts` sets it, and the test client sets it too.
- **Two DB handles**: `s.db` is the single writer and `s.rdb` is a read-only pool on the same file. Reads go through `rdb`. Pure-Go SQLite (`modernc.org/sqlite`), no cgo.
- **Migrations**: `migrations` in `db.go` is an append-only slice indexed by `PRAGMA user_version`. Add a new entry and never edit an old one. Migrations run with foreign keys off and then a manual `foreign_key_check`, so table-rebuild migrations work.
- **In-memory stats** (`stats.go`): community aggregates (per-user averages, histograms, opens, favorites, flavors) are loaded once at startup. After any write that affects ratings, opens, favorites or descriptors, call `s.refreshStats(r, userID, coffeeIDs...)`. If you forget, scores go stale until restart. Ratings are stored in quarter-stars (1–20).
- **Live updates** (`events.go`): SSE at `/api/events` sends only TanStack Query key prefixes (`keyCoffees`, `keyGroups`, …), never data. After a write, call `s.notify(r, keys...)` for changes everyone sees or `s.notifyUser(r, u, keys...)` for changes only that user sees. Clients refetch through the normal API, so visibility rules apply. `X-Client-Id` suppresses the echo to the originating tab.
- **Visibility and spoiler rules are enforced server-side.** Blind tasting means that until a user has a rated brew or has revealed a coffee, the API omits tasting notes, scores, flavors and others' brews. Doors unlock by the visitor's local date, capped at UTC+14. Brew visibility is `public`, `groups` or `private`. Averages are per-user first, and excluded brews don't count. Flavors need 3 people, and custom flavors need 2. Any new endpoint returning coffee or brew data must respect these rules. The `*_test.go` files for spoilers, visibility and anon cover them.
- **User text**: pass free text through `trimMax(field, v, max)`, which runs `cleanText` (strips bidi, zero-width and control characters and caps combining marks).
- **CSP** (`csp.go`) is computed from the built `index.html`, and inline scripts are allowed by hash. Adding inline scripts or new third-party origins needs a matching change there.
- **Abuse protection**: per-IP, per-user and per-write limits live in `ratelimit.go`, and caps on created rows use `s.capCheck`. Turnstile guards sign-up. See `docs/abuse-protection.md`.
- **Clock**: use `s.now()` (overridable through `Options.Now` in tests) and `s.unlockedDay(r)` for door logic. Don't call `time.Now()` directly in rules.
- **Auth**: cookie sessions with hashed tokens. Passwords use bcrypt and are optional. Passkeys (`go-webauthn`) and recovery codes live in `passkeys.go`.
- **Telemetry**: OpenTelemetry for traces, metrics and slog logs (`internal/telemetry`). It is off unless the `OTEL_*` env vars are set.

### Tests

Tests are black-box HTTP tests. `setup(t)` / `setupWith(t, limits)` in `app_test.go` create a temp DB seeded with two fake coffees and an `httptest.Server`. `newClient(t, srv)` gives a cookie-jar client whose `c.do(method, "/path-without-/api", body, &out)` returns the status code. The `X-Test-IP` header stands in for the client IP.

### Frontend (`web/src`)

React 19, TanStack Router (`router.tsx`, routes in `routes/`), TanStack Query and Tailwind v4.

- All API types, `queryOptions` and mutations live in `api.ts`. Query keys there must match the server's event `Key` prefixes so live invalidation works (`lib/live.ts`).
- Signed-out behaviour, including the spoiler toggle per device, is in `lib/anon.ts`.
- Keyboard shortcuts are in `lib/shortcuts.ts` and `components/Shortcuts.tsx`.
- Beanconqueror export is in `lib/beanconqueror.ts`.

## Deployment

Docker Compose runs the app behind a Cloudflare Tunnel, with Litestream backing up continuously to R2 (`compose.yaml`, `litestream.yml`, `.env.example`). The image is distroless, so the Docker healthcheck uses the binary's own `healthcheck` subcommand. See `docs/deployment.md`.
