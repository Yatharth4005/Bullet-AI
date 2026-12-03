# Bullet AI

Describe a plant dashboard or a web app in plain language; Bullet builds it, shows it
live, and publishes it to the plant network.

- **Desktop app** (`apps/desktop`) — where everything happens: sign in with GitHub, chat
  with the AI builder (with screenshots and files attached), a live preview, a code view,
  data connections, and one-click publish.
- **Website** (`apps/web`) — the product page whose job is to get the desktop app
  downloaded, plus the small sign-in API the desktop app talks to (`apps/web/api`).
- **Plant SDK** (`packages/plant-sdk`) — `@bullet/plant`: live-data hooks and industrial
  widgets that every generated dashboard imports.
- **Templates** (`packages/templates`) — starter projects with simulated data.

## Run it

Requires Node 22+ and pnpm 10.

```sh
pnpm install
pnpm dev:web      # website + sign-in API at http://localhost:5300 (start this first)
pnpm dev          # desktop app with hot reload
pnpm test         # unit tests (tag gateway, agent, file tools, attachments)
pnpm typecheck
pnpm build
```

The desktop app opens on a sign-in screen, so in development `pnpm dev:web` must be running
and `apps/web/.env.local` must be filled in (see [Sign-in and accounts](#sign-in-and-accounts)).

### Local files you create (never committed)

| File | Holds |
| --- | --- |
| `apps/desktop/.env.local` | Built-in AI key(s), and `MAIN_VITE_AUTH_URL` for release builds |
| `apps/web/.env.local` | `DATABASE_URL`, `AUTH_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |

Both have a documented `.env.example` next to them. `apps/web/.env` *is* committed on purpose:
it holds only the public installer link and version shown on the website.

### AI keys

The app can ship with a key built in, so people who install it never have to enter one.
Copy `apps/desktop/.env.example` to `apps/desktop/.env.local` (git-ignored), fill in a key
for the providers you want to work out of the box, and build. The key is compiled into the
main process only — it never reaches the interface or generated apps.

Which key the builder uses, in order:

1. the user's own key, saved in **Settings** (per provider, encrypted with the OS keychain);
2. an environment variable (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `XAI_API_KEY`);
3. the built-in key.

Settings offers a fixed list of models per provider (edit `PROVIDERS` in `shared/types.ts`),
with "Another model…" for anything else. Google Gemini is the default provider; Groq,
OpenRouter and xAI are also supported.

**A built-in key is not a secret.** Anyone with the installer can extract it, and every
install shares its quota, so on a free tier the builder will hit rate limits once several
people use it at once (the app then offers "Use my own key"). Use a key with limits you can
live with and rotate it if it is abused. For a public release, keep the key on a small server
of your own and have the app call that instead.

Templates, the preview, data connections and publishing all work without any key.

## Sign-in and accounts

People sign in with GitHub, and each account gets its own projects folder on the PC, so
people sharing a machine never see each other's work.

```
desktop app ──opens browser──▶ <site>/api/auth/start ──▶ GitHub ──▶ <site>/api/auth/callback
     ▲                                                                   │ upserts user, creates
     └──── http://127.0.0.1:<random port>/callback?token=… ◀─────────────┘ session in Neon
```

- **The website holds the secrets.** The OAuth client secret and the Neon connection string
  live only on the server (`apps/web/api`, `apps/web/server`), never in the installer.
- **The app holds a session token**, encrypted with the OS keychain (`safeStorage`) in
  `account.json` under the app's user-data folder. Only a SHA-256 hash of each token is stored
  in Neon; sessions last 30 days. If the server cannot be reached, the app keeps working
  with the last account used on that PC.
- **Neon** stores two tables, `users` and `sessions`, created automatically on first use
  (`apps/web/server/db.ts`). No migration step.
- **Workspaces**: projects live in `~/BulletAI/users/<account id>/projects/<id>`. The first
  account to sign in on a PC takes over projects made before sign-in existed. Signing out
  stops that account's previews, published screens and data sources.
- In development, Vite serves the same `api/` handlers that Vercel runs in production
  (`devApi()` in `apps/web/vite.config.ts`), and reloads `.env.local` when it changes.

### Setting it up

1. **Neon**: create a project at neon.tech and copy its connection string into `DATABASE_URL`.
2. **`AUTH_SECRET`**: any random string of 32+ characters, e.g.
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
3. **GitHub OAuth App** (Settings → Developer settings → OAuth Apps): add redirect URIs
   `http://localhost:5300/api/auth/callback` and `https://<your-site>/api/auth/callback`.
   Put the client ID and a generated client secret in `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`.
4. Put all four values in `apps/web/.env.local` for development, and in the Vercel project's
   environment variables for production.
5. For a release build, set `MAIN_VITE_AUTH_URL=https://<your-site>` in
   `apps/desktop/.env.local` before `pnpm package:win`. Without it, a packaged app has no
   sign-in server (development builds default to `http://localhost:5300`).

Google sign-in is implemented on the server but hidden in the app; to turn it on, add a
Google OAuth client (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) and put the Google button
back in `renderer/src/pages/SignIn.tsx`.

## Attachments in the builder chat

The chat box takes images and text files: the paperclip button, **Ctrl+V** with a snipped
screenshot or copied picture, or drag and drop. Up to six files per message.

- **Images** (PNG, JPEG, WebP, GIF) are scaled to at most 2000 px and sent to the model as
  pictures, so "make it look like this" works. The model must support images (the Gemini
  models do; the free OpenRouter coding model does not).
- **Text files** (CSV, JSON, logs, code, Markdown; up to 200 KB) are placed in the message.
- An image goes to the model with its own message only; on later turns it is replaced by a
  short note so the conversation does not resend it. Limits and the message format are in
  `apps/desktop/src/main/attachments.ts`.

## Integrated terminal

The bottom panel has **Output** (the builder's step log) and **Terminal** tabs. A terminal is
a real PowerShell (`$SHELL` elsewhere) started in the project folder through `node-pty`
(`@lydell/node-pty`, which ships prebuilt Windows binaries) and drawn with xterm.js.

- **Ctrl+\`** shows or hides the terminal, **Ctrl+Shift+\`** opens another one; the status bar
  has a **Terminal** button too. With two or more open, a list appears on the right.
- A terminal keeps running, with its scrollback, while the panel is hidden. Leaving the
  project, signing out or quitting ends its terminals.
- Code: `apps/desktop/src/main/terminal.ts` (processes) and
  `apps/desktop/src/renderer/src/lib/terminals.ts` (xterm sessions).

## How it fits together

```
┌──────────────────────────── Bullet AI desktop (Electron) ───────────────────────────┐
│  Renderer (React)              Main process                                         │
│  chat · preview · code · data   ├─ AgentSession   LLM tool loop: read/write/edit    │
│        │  IPC (window.bullet)   │                 files, list tags, check the app   │
│        └────────────────────────┤                                                   │
│                                 ├─ Preview        Vite dev server per open project  │
│                                 ├─ TagHub         simulator · MQTT · HTTP → tags    │
│                                 └─ Publish        static build + LAN server         │
└─────────────────────────────────────────┬───────────────────────────────────────────┘
                                          │ WebSocket /__bullet/tags (same origin)
                              generated dashboard  (React + Tailwind + @bullet/plant)
```

**Projects** live in `~/BulletAI/users/<account id>/projects/<id>` and contain only their own source plus a
`bullet.json` manifest (name, template, data sources). Nothing is installed per project:
imports resolve through one `node_modules` link at the workspace root that points at the
libraries shipped with the app — React, Recharts, lucide-react, Tailwind.

**The agent** (`apps/desktop/src/main/agent.ts`) runs a streaming tool loop over the
OpenAI-compatible Chat Completions API through one small fetch client (`llm.ts`), so every
provider in `PROVIDERS` (`shared/types.ts`) works without a vendor SDK. Its tools are confined to the project folder (`projectFiles.ts` rejects
traversal, app-managed folders and links that point outside). After editing it calls
`check_app`, which compiles every source file through the preview server and collects
errors reported by the running page, so it can fix its own mistakes. The system prompt is
`agentPrompt.ts` plus `packages/plant-sdk/AGENT_GUIDE.md` — keep that guide in step with the SDK.

**Live data** flows through a per-project `TagHub` (`hub.ts`). Sources push samples in;
dashboards subscribe over a WebSocket served on the same port as the page, so there is
nothing to configure in generated code. The hub keeps two hours of history per numeric tag.
It is read-only by design — there is no message for writing a value back to a device.

**Publishing** builds the project and serves it on `0.0.0.0:8080` (or the next free port)
together with the tag socket. Screens stay live while the desktop app is running.

## Adding things

- **A data source**: implement `(config, ctx) => RunningSource` in `apps/desktop/src/main/sources/`,
  add its config type to `shared/types.ts`, start it in `TagHub.startSource`, and add a form in
  `renderer/src/components/DataPane.tsx`.
- **A widget**: add it under `packages/plant-sdk/src/widgets/`, export it from `index.ts`, and
  document it in `AGENT_GUIDE.md` so the agent knows it exists.
- **A template**: add `packages/templates/<id>/template.json` and a `files/` folder. Run the
  smoke harness with `BULLET_SMOKE_TEMPLATES=1` to capture its gallery screenshot.

## Smoke harness

```powershell
$env:BULLET_SMOKE = "$env:TEMP\bullet-smoke"       # screenshots and smoke.json land here
$env:BULLET_WORKSPACE = "$env:TEMP\bullet-smoke-ws" # keeps it out of your real projects
pnpm --filter @bullet/desktop build; pnpm --filter @bullet/desktop exec electron .
```

It creates a project from every template, checks each compiles and renders without page
errors, exercises publish, and quits. It skips sign-in and uses the shared
`<workspace>/projects` folder. Set `BULLET_SMOKE_HIDDEN=1` to run it without a window
on screen, `BULLET_SMOKE_TEMPLATES=1` to save each template's screenshot back as its
gallery preview, and `BULLET_SMOKE_SIGNIN=1` to capture the signed-out screen (`signin.png`)
instead. The same variables work against a packaged build
(`apps/desktop/release/win-unpacked/Bullet AI.exe`).

### Live AI builder check

With `BULLET_SMOKE_PROMPT` set, the harness instead runs one real turn of the builder on a
blank project and writes what it did (steps, files, tags, errors, a screenshot) to the output
folder. It reads the provider key from the environment and keeps its own settings folder, so
it can run beside the app without touching saved keys.

```powershell
$env:GEMINI_API_KEY = "<your key>"
$env:BULLET_SMOKE_PROMPT = "Build a compressed air dashboard for two compressors"
$env:BULLET_SMOKE_MODEL = "gemini-flash-lite-latest"   # optional; defaults to the provider default
```

## Packaging

```sh
pnpm package:win                                         # NSIS installer in apps/desktop/release
pnpm --filter @bullet/desktop exec electron-builder --win --dir   # unpacked build only, faster
```

The app ships without an asar archive because the preview server and the libraries generated
apps import are read from `node_modules` by native tooling. `@bullet/plant` and the templates
travel as `resources/sdk` and `resources/templates`. The build is not code-signed and uses the
default Electron icon; Windows SmartScreen will warn on first run until it is signed.

## Releasing the installer

Installers are published on the public
[Bullet-AI-Releases](https://github.com/Yatharth4005/Bullet-AI-Releases) repository (this
repository stays private). The website links to
`…/releases/latest/download/BulletAI-Setup.exe`, so a new version needs no website change:

```sh
pnpm package:win
cp apps/desktop/release/BulletAI-Setup-<version>.exe BulletAI-Setup.exe
gh release create v<version> BulletAI-Setup.exe --repo Yatharth4005/Bullet-AI-Releases --title "Bullet AI <version>"
```

Update `VITE_APP_VERSION` in `apps/web/.env` to show the new version on the site.

## Deploying the website

The site and the sign-in API deploy together on Vercel: import this repository, set
**Root Directory** to `apps/web` (Vite and pnpm are detected), and add `DATABASE_URL`,
`AUTH_SECRET`, `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` as environment variables.
Each file in `apps/web/api` becomes a function at the same path. `PUBLIC_URL` is optional and
pins the address used in the OAuth callback.

## Design

The look of both apps (palette, type, spacing, what to avoid) is written down in
[`DESIGN.md`](DESIGN.md): control-room graphite in the app, drawing-sheet paper on the site,
and one signal-orange accent shared by both.

## Known limits

- Data sources: simulator, MQTT and HTTP polling. OPC UA and Modbus TCP are not built yet.
- MQTT passwords are stored in the project's `bullet.json` in plain text.
- Published dashboards are served by the desktop app; there is no background service yet,
  so they stop when the app closes. The LAN server has no login.
- Conversations are not compacted; a very long chat should be restarted with **New chat**.
- Accounts give separate workspaces on one PC; projects are not synced between computers.
- PDFs cannot be attached to the builder chat yet.
- Windows only for now. The code avoids Windows-specific APIs, but macOS and Linux are untested.
- The projects folder holds a `node_modules` link into the installed app. Delete it with
  Explorer or `rmdir`, never with a recursive delete that follows links.
- The home screen takes about four seconds to appear after launch, and the first launch of a
  fresh install is slower still while antivirus scans the files. Not yet profiled.
- The AI builder has unit tests against a scripted model. The live check (below) calls a real
  provider, so it needs a key and is run by hand, not as part of `pnpm test`.
