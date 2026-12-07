# Claudix

A local-first web workspace for Claude Code, built on the official
[Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/typescript).
It reuses your existing Claude Code installation and login. Everything runs on
your machine and binds to `127.0.0.1` only.

> Status: **Phase 6 — UI polish and customization.** All six phases from
> `prompts/` are implemented: repository management, chat with Claude through
> the Agent SDK, conversation history per repository, a live file explorer,
> and a polished, customizable workspace.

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
| `pnpm build:start`  | Production build, then runs server and web together   |
| `pnpm start`        | Runs the last production build (no rebuild)           |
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

## Workspace

Three panels: **sidebar** (left), **chat** (centre) and **files** (right).

- **Sidebar:** *New chat* (in the selected repository), *Search* (filters
  titles, first prompts and session IDs across every repository), *Add
  repository*, the repository list with each repository's chats, and the
  connection status and settings at the bottom.
- **Start screen:** a greeting, the composer and quick-start suggestions
  (Explain, Find bugs, Write tests, Review changes, Plan a feature) that fill
  in the prompt for you to edit. The pill at the top shows the repository and
  its git branch.
- **Chat:** markdown (Claude's prose in a serif face) with syntax-highlighted
  code blocks (copy button on hover), streaming replies, the tool timeline,
  permission cards and the composer. The composer holds the permission mode
  (Ask / Auto-edit / Plan) and the model picker.

### Models

The model picker in the composer lists the models your Claude Code login
offers (read from the Agent SDK's `supportedModels()`), such as Default,
Opus, Fable, Sonnet and Haiku, with older versions under *More models*, plus a
*Effort* submenu (Model default, Low, Medium, High, Extra, Max) for models that
support it.

- On the start screen it sets the default for new chats, saved in
  `~/.claudix/config.json` (`ui.model`, `ui.effort`; `null` means Claude
  Code's own default).
- In a conversation it switches that conversation's model and effort for the
  following turns (`setModel()` and a session-scoped effort setting; your
  Claude Code settings files are not changed). If the conversation isn't
  open, the choice is applied when it resumes.
- The server only accepts models that Claude Code lists for your account.
- **Files panel:** two tabs. *Files* is the explorer below. *Changes* shows the
  repository's `git status` (branch, modified/added/deleted/renamed/untracked
  files) and, above it, the files Claude edited in the current conversation.
  It refreshes when files change, when a Claude turn finishes and when the
  window regains focus. Click a file to open it.

### Customization

Open **Settings** (gear icon, bottom of the sidebar):

| Setting | Notes |
| --- | --- |
| Theme | Dark (default) or light. |
| Text size | 12–18 px; scales the whole interface. |
| Sidebar / Files panel | Show or hide. Each panel also has its own hide button; when hidden, a small button at the top edge brings it back. |
| Ignored folders | See below. |
| Layout → Reset | Restores panel sizes, visibility and text size. |

Drag a panel's inner edge to resize it (double-click the edge to reset).

Preferences are saved in the `ui` section of `~/.claudix/config.json`, so they
survive clearing the browser. A copy in `localStorage` is applied before the
page paints, which avoids a flash of the wrong theme.

## Continuing a conversation in the terminal

Every conversation is an ordinary Claude Code session, stored in
`~/.claude/projects`, so you can continue it in a terminal. Click **Terminal**
in the chat header: it shows (and copies) the exact command, for example

```sh
cd /path/to/repo && claude --resume 61ff901e-dc70-44c8-b9af-7ed053b095d6
```

This resumes the same session ID in the same directory with the full context.
If the conversation is still open in Claudix, the dialog offers to close it
there first, so two Claude processes never write to the same session. When
you come back, the terminal's turns appear in Claudix's history and sending a
message continues from where the terminal left off.

**Known limitation: website conversations are not listed in the interactive
`claude --resume` picker.** Claudix runs Claude through the Agent SDK, which
starts the CLI in non-interactive (stream-json) mode. Claude Code tags those
transcripts with `"entrypoint": "sdk-cli"` and deliberately hides SDK and
headless sessions from the terminal picker (the SDK documents this as
`listSessions({ includeProgrammatic: false })`, "for parity with terminal
`/resume`"). The CLI forces this tag in non-interactive mode, so no SDK option
or environment variable changes it, and Claudix does not edit Claude's
transcripts or internal files. Resuming by ID, as above, works normally.
(Verified with Claude Code 2.1.337 and Agent SDK 0.3.337.)

## File explorer

The right panel shows the selected repository's files.

- **Tree:** folders load one level at a time when you expand them, and long
  folders page in 500 entries at a time ("Show N more…"). Only the rows on
  screen are rendered, so very large folders stay fast.
- **Search:** finds files and folders by name (or by path when the query
  contains `/`). It is a bounded walk that skips ignored folders and stops
  early on huge repositories.
- **Viewer:** click a file to view it with line numbers in the centre panel;
  **Close** returns to the chat, which stays as you left it. Binary files are
  detected and not shown; files over 1 MB show their first megabyte.
- **Live updates:** while you or Claude change files, the tree and the open
  file update within a fraction of a second, and changed files (and the
  folders above them) are marked in amber for 15 seconds.
- **Ignored folders** (gear icon): folder names hidden from the tree, search
  and live updates in every repository. Defaults: `node_modules`, `.git`,
  `.next`, `dist`, `build`, `coverage`, `__pycache__`, `.venv`, `vendor`. This
  is a display setting only; it does not limit what Claude can read or edit.
- The panel can be resized (drag its left edge; double-click to reset) and
  hidden. Width and expanded folders are remembered.

How it stays safe and light:

- The browser only ever sends repository-relative paths together with a
  repository ID. The server resolves each path with `realpath` and rejects
  absolute paths, `..` escapes and symlinks that lead outside the repository.
  Links pointing outside are listed but cannot be opened or expanded.
- The explorer is read-only.
- Watching uses [chokidar](https://github.com/paulmillr/chokidar) on exactly the
  folders that are expanded in your browser, one level deep, never inside
  ignored folders. Watchers are released when you collapse a folder, switch
  repository or close the tab, and on server shutdown.

## Conversation history

The sidebar shows each repository with its conversations underneath, newest
first. This includes conversations you had in the Claude Code terminal, not
only ones started here. Click a repository to expand it, then click a
conversation to open it. Its earlier messages load from Claude Code's
transcript, and sending a message resumes **that exact session** in the
repository's folder. The header shows the session ID (click to copy) and when
it was last active. Long conversations load the most recent 400 transcript
entries first; **Load earlier messages** pages back.

How it works (no database, nothing copied):

- Sessions are discovered with the Agent SDK's `listSessions({ dir })` and read
  with `getSessionMessages()`, straight from `~/.claude/projects`.
- A session is shown under a repository only if its **recorded working
  directory** resolves to that repository's real path. The storage folder name
  is never trusted on its own. Opening or resuming re-checks this on the
  server.
- Transcript entries are converted to the same events as the live stream, so
  history and live replies render identically. Text injected by the CLI (slash
  command output, task notifications, interruptions) is shown as small notices
  rather than as your messages; thinking blocks are not shown.
- Missing, deleted or unreadable transcripts return a clear error; a malformed
  line in a transcript doesn't stop the rest from loading.
- The list refreshes when a turn finishes, when you expand a repository, and
  when the window regains focus.

## Endpoints

Errors are always `{ error: <code>, message }` (`packages/shared/src/api.ts`).

- `GET /health` returns `{ ok, name, version, uptimeSec, configPath, agentSdk: { installed } }`.
- `GET /repos` returns `{ repositories: [{ id, name, path, addedAt, available }] }`.
- `POST /repos` with `{ path, name? }` returns `201` and the new repository.
  Errors: `400` invalid, `403` outside allowed roots or unreadable, `404`
  missing, `409` already registered.
- `DELETE /repos/:id` unregisters a repository and returns `204` (`404` if unknown).
- `GET /repos/:id/sessions` returns `{ repoId, sessions: [{ sessionId, title,
  firstPrompt, lastModified, createdAt, gitBranch, live }] }`, newest first.
- `GET /repos/:id/sessions/:sessionId/messages?before=&limit=` returns
  `{ sessionId, events, total, before }`: normalized events for one page of the
  transcript (`before` is the offset to load the previous page, or `null`).
  Returns `409 session_mismatch` if the session wasn't recorded in this
  repository, and `404` if it doesn't exist.
- `GET /repos/:id/fs/list?path=&offset=&limit=` lists one directory level
  (folders first, ignored folders hidden).
- `GET /repos/:id/fs/search?q=&limit=` searches file and folder names.
- `GET /repos/:id/fs/file?path=` returns `{ path, size, mtimeMs, binary,
  truncated, content }` (up to 1 MB of text).
- `GET /repos/:id/git/status` returns `{ git, branch, files: [{ path, from?,
  code, kind, staged }], truncated }` (read-only `git status`; `git: false`
  outside a work tree).
- `GET /models` returns `{ models: [{ value, resolvedModel, displayName,
  description, efforts }] }` (cached for 10 minutes).
- `GET /settings` returns `{ ignoredDirs, ui }`. `PUT /settings/ignored-dirs`
  (`{ ignoredDirs: string[] }`, plain folder names only) changes the ignored
  folders. `PUT /settings/ui` takes any subset of `{ theme, fontSize,
  showSidebar, showExplorer, sidebarWidth, explorerWidth, model, effort }`;
  numbers are clamped to their allowed ranges and `model` must be one Claude
  Code lists.
- WebSocket: `chat.start` and `chat.send` accept optional `model` and
  `effort`; `chat.setModel { sessionId, model?, effort? }` switches an open
  session; `chat.state` reports the session's `model` and `effort`.
- WebSocket: `fs.watch { repoId, dirs }` sets the watched folders for this
  connection, `fs.unwatch { repoId }` stops watching, and the server pushes
  batched `fs.changed { repoId, changes: [{ event, path }] }`.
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
