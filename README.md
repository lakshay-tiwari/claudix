# Claudix

A local-first web workspace for Claude Code, built on the official
[Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/typescript).
It reuses your existing Claude Code installation and login. Everything runs on
your machine and binds to `127.0.0.1` only.

> Status: **Phase 3 — Claude conversations.** Repository management and chat
> with Claude through the Agent SDK: streaming replies, tool timeline,
> permission prompts, stop, follow-ups and resume. History browsing (Phase 4)
> and the file explorer (Phase 5) come next (see `prompts/`).

## Requirements

- Node.js ≥ 22
- pnpm ≥ 10 (`corepack enable` or `npm i -g pnpm`)
- Claude Code installed and logged in (`claude` → `/login`)

The Agent SDK uses your Claude Code login. **If `ANTHROPIC_API_KEY` is set in
your environment, the SDK bills that key instead**; the server warns about this
on startup.

## Setup

```bash
pnpm install
pnpm dev
```

Then open <http://127.0.0.1:3000>. The status card should show the WebSocket as
`open` and the Agent SDK as `installed`.

| Script              | What it does                                          |
| ------------------- | ----------------------------------------------------- |
| `pnpm dev`          | Runs server (`:4317`) and web (`:3000`) together      |
| `pnpm dev:server`   | Server only, restarts on change (`tsx watch`)         |
| `pnpm dev:web`      | Next.js only                                          |
| `pnpm typecheck`    | Typechecks every workspace                            |
| `pnpm lint`         | ESLint for the web app                                |

## Layout

```
apps/
  server/   Node + TypeScript: Fastify (HTTP), ws (WebSocket), Claude Agent SDK
  web/      Next.js (App Router), Tailwind v4, shadcn/ui, Zustand, Lucide
packages/
  shared/   Types shared by both sides: WebSocket protocol, config, API shapes
prompts/    Phase specifications
```

`@claudix/shared` ships TypeScript source. The server runs it through `tsx`,
and Next.js compiles workspace packages automatically.

## Configuration

**Environment** (all optional; copy the `.env.example` files):

| File                    | Variable                          | Default                                         |
| ----------------------- | --------------------------------- | ----------------------------------------------- |
| `apps/server/.env`      | `CLAUDIX_HOST`                    | `127.0.0.1` (loopback addresses only)           |
|                         | `CLAUDIX_PORT`                    | `4317`                                          |
|                         | `CLAUDIX_ALLOWED_ORIGINS`         | `http://localhost:3000,http://127.0.0.1:3000`   |
|                         | `CLAUDIX_BROWSE_ROOTS`            | `~` and `/media/<user>` (`:`-separated)         |
|                         | `CLAUDIX_HOME`                    | `~/.claudix`                                    |
|                         | `CLAUDIX_LOG_LEVEL`               | `info`                                          |
| `apps/web/.env.local`   | `NEXT_PUBLIC_CLAUDIX_SERVER_URL`  | `http://127.0.0.1:4317`                         |

If you change the web port, add the new origin to `CLAUDIX_ALLOWED_ORIGINS`.

**Application settings** are kept in `~/.claudix/config.json`: registered
repositories, explorer ignored directories and UI preferences. The server
creates it on first start, writes it atomically (temp file + rename, mode
`0600`), and keeps a `.corrupt-<timestamp>` copy if the file can't be parsed.
There is no database. Conversation history stays in Claude Code's own storage
(`~/.claude/projects`).

## Security model

This is a single-user local tool with no login, so the server protects itself
from other software instead:

- It binds to loopback only and refuses to start on any other address.
- It rejects any HTTP request whose `Host` header isn't its own loopback
  address, which blocks DNS-rebinding attacks.
- WebSocket upgrades must come from an allowed `Origin`, so other websites you
  visit can't connect to it.
- CORS answers only the allowed origins.
- The folder picker can only list and register folders inside
  `CLAUDIX_BROWSE_ROOTS`. Every path is resolved with `realpath`, so `..` and
  symlinks can't escape, and it must be a readable directory. The picker lists
  folders only, never files or file contents.
- After registration the browser refers to repositories by UUID only. Server
  modules get the path through `resolveRepository(id)`, which also re-checks
  that the folder still exists.
- Later phases add: file access by repo ID + relative path (confined to the
  repo), Agent SDK permission prompts passed through to the UI, and permission
  bypass off by default.

## Repositories

Click **+** next to *Repositories* to open the folder picker. Browse or type an
absolute path, then click **Add this folder**. Folders containing `.git` get a
git icon. Each repository gets a UUID and is saved in `~/.claudix/config.json`.
Removing a repository (hover → ✕) only unregisters it; the folder is never
touched. A repository whose folder was moved or deleted shows a warning icon.
The last selected repository is remembered in the browser.

## Conversations

Select a repository and type a request. Claude runs **in that repository's
folder** using your Claude Code installation, settings, `CLAUDE.md` files and
login. Everything Claude does goes through the Agent SDK: its own built-in
tools, its own agent loop. Claudix only displays events and relays your
decisions.

- **Streaming:** text appears as Claude writes it. Each tool call is a card
  (Read, Edit, Bash…) showing its status; expand it for the input (edits as a
  diff) and the result.
- **Permissions:** when Claude needs approval, a card shows exactly what it
  wants to do. Choose **Allow**, **Allow for this session** (applies Claude's
  session-scoped suggestion, never written to your settings files), or
  **Deny** with an optional reason. Your existing allow/deny rules in
  `~/.claude/settings.json` and the project's `.claude/` still apply.
- **Permission mode** (composer, bottom left): *Ask before changes*
  (`default`), *Auto-accept edits* (`acceptEdits`) or *Plan only* (`plan`).
  Bypass modes are not offered.
- **Stop** ends the current turn. The conversation stays open for follow-ups.
- **One turn at a time:** a message sent while Claude is still working is
  refused.

**Lifetimes.** Each open conversation keeps one Claude process for fast
follow-ups. It closes after 15 minutes idle, 60 seconds after the last browser
tab disconnects (a reload within that window re-attaches, including any
pending approval), or when the server stops. A closed conversation resumes
from Claude Code's own transcript the next time you send a message. Before
resuming, the server checks that the session was recorded in that
repository's folder.

The sidebar lists conversations started from this browser (titles and IDs are
kept in `localStorage`). Phase 4 replaces this with full history read from
`~/.claude/projects`, including earlier messages.

## Endpoints

Errors are always `{ error: <code>, message }` (`packages/shared/src/api.ts`).

- `GET /health` returns `{ ok, name, version, uptimeSec, configPath, agentSdk: { installed } }`.
- `GET /repos` returns `{ repositories: [{ id, name, path, addedAt, available }] }`.
- `POST /repos` with `{ path, name? }` returns `201` and the new repository.
  Errors: `400` invalid, `403` outside allowed roots or unreadable, `404`
  missing, `409` already registered.
- `DELETE /repos/:id` unregisters a repository and returns `204` (`404` if unknown).
- `GET /fs/browse?path=&hidden=1` lists subfolders for the picker:
  `{ path, parent, roots, entries: [{ name, path, isGitRepo }], truncated, isGitRepo }`.
- `WS /ws` uses JSON messages with a `type` field; all types are defined in
  `packages/shared/src/protocol.ts`.
  - Browser → server: `chat.start`, `chat.send`, `chat.cancel`, `chat.attach`,
    `chat.close`, `chat.setPermissionMode`, `permission.respond`, `ping`.
  - Server → browser: `chat.started`, `chat.accepted`, `chat.state`,
    `chat.event` (normalized agent events: `text_delta`, `text`, `tool_use`,
    `tool_result`, `tool_progress`, `status`, `result`, `notice`, …),
    `permission.request`, `permission.resolved`, `error`, `hello`, `pong`.
  - Errors carry a code (`busy`, `not_found`, `session_mismatch`,
    `repo_unavailable`, `bad_request`, …) and the `requestId`/`sessionId` they
    belong to.
