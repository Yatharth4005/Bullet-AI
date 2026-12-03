# Bullet AI

Describe a plant dashboard or a web app in plain language; Bullet builds it, shows it
live, and publishes it to the plant network.

- **Desktop app** (`apps/desktop`) — where everything happens: chat with the AI
  builder, a live preview, a code view, data connections, and one-click publish.
- **Website** (`apps/web`) — the product page whose job is to get the desktop app downloaded.
- **Plant SDK** (`packages/plant-sdk`) — `@bullet/plant`: live-data hooks and industrial
  widgets that every generated dashboard imports.
- **Templates** (`packages/templates`) — starter projects with simulated data.

## Run it

Requires Node 22+ and pnpm 10.

```sh
pnpm install
pnpm dev          # desktop app with hot reload
pnpm dev:web      # website at http://localhost:5300
pnpm test         # unit tests (tag gateway, agent file tools)
pnpm typecheck
pnpm build
```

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

**Projects** live in `~/BulletAI/projects/<id>` and contain only their own source plus a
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
errors, exercises publish, and quits. Set `BULLET_SMOKE_HIDDEN=1` to run it without a window
on screen, and `BULLET_SMOKE_TEMPLATES=1` to save each template's screenshot back as its
gallery preview. The same variables work against a packaged build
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

## Website download button

Set `VITE_DOWNLOAD_URL_WIN` (see `apps/web/.env.example`) to wherever the installer from
`pnpm package:win` is hosted. Until it is set the button reads "Windows installer coming soon".

## Known limits

- Data sources: simulator, MQTT and HTTP polling. OPC UA and Modbus TCP are not built yet.
- MQTT passwords are stored in the project's `bullet.json` in plain text.
- Published dashboards are served by the desktop app; there is no background service yet,
  so they stop when the app closes. The LAN server has no login.
- Conversations are not compacted; a very long chat should be restarted with **New chat**.
- Windows only for now. The code avoids Windows-specific APIs, but macOS and Linux are untested.
- The projects folder holds a `node_modules` link into the installed app. Delete it with
  Explorer or `rmdir`, never with a recursive delete that follows links.
- The home screen takes about four seconds to appear after launch, and the first launch of a
  fresh install is slower still while antivirus scans the files. Not yet profiled.
- The AI builder has unit tests against a scripted model. The live check (below) calls a real
  provider, so it needs a key and is run by hand, not as part of `pnpm test`.
