# Project: Local Agent Studio

You are a senior full-stack engineer. Help me build a personal, local-first AI coding workspace powered by the Claude Agent SDK.

## Objective

Build a minimal, beautiful web interface for interacting with Claude Code without using its terminal interface.

The application runs entirely on my local machine.

I already have Claude Code installed and authenticated. I want to reuse its existing runtime and authentication through the official Claude Agent SDK.

This is a personal developer tool, not a SaaS product.

## Technology Stack

Frontend:
- Next.js
- TypeScript
- Tailwind CSS
- shadcn/ui
- Zustand
- Lucide icons

Backend:
- Node.js
- TypeScript
- Fastify (or a minimal Node server)
- WebSocket
- @anthropic-ai/claude-agent-sdk

Other:
- Monaco Editor if needed
- Chokidar for filesystem watching
- SQLite and Redis are NOT required.

## Core Requirements

### 1. Repository Management
- Allow users to select local project directories.
- Store registered repositories in a small local JSON configuration file.
- Each repository has a unique application ID, name and absolute path.
- Allow adding and removing repositories.

### 2. Conversation Management
- A new conversation must begin by selecting a repository.
- Every conversation must have its own Claude session ID.
- Use Claude Agent SDK session management.
- Support creating and resuming conversations.
- Read existing Claude Code session history from its local storage.
- Group conversations by repository.
- Do not mix conversation histories between repositories.
- Do not create a duplicate message-history database.

### 3. Agent Communication
- Use WebSocket between Next.js and the Node.js backend.
- Use the Claude Agent SDK for agent execution.
- Stream assistant messages and tool execution events.
- Support permission approval and denial.
- Support cancellation.
- Support session resumption.

### 4. File Explorer
- Build a lazy-loaded filesystem tree.
- Never load the complete repository recursively.
- Support configurable ignored directories.
- Support filename search.
- Refresh the tree when files change.

### 5. UI
- Minimal, premium dark interface.
- Three-panel layout:
  - Left: repository and conversation history.
  - Center: chat.
  - Right: file explorer, optionally collapsible.
- Resizable panels.
- Markdown rendering.
- Code syntax highlighting.
- Tool execution timeline.
- Responsive layout.
- Avoid excessive gradients, glowing effects and unnecessary animations.

## Engineering Constraints

1. Keep the backend minimal.
2. Do not introduce unnecessary abstractions.
3. Do not use a database.
4. Do not build an independent AI agent loop.
5. Let Claude Agent SDK manage tool execution.
6. Do not implement custom Bash execution when the SDK already provides the required functionality.
7. Keep frontend and backend types consistent.
8. Never trust arbitrary filesystem paths supplied by the frontend.
9. Bind the local server to 127.0.0.1.
10. Never enable unrestricted permission bypass by default.
11. Handle errors, process cleanup and WebSocket disconnections properly.
12. Consult the latest official Claude Agent SDK documentation before implementing SDK functionality. Do not invent SDK methods or configuration options.

## Development Approach

Build this project in independent phases.

Before implementing anything:
- Inspect the existing repository.
- Understand the current structure.
- Propose a clean architecture.
- Identify technical risks.
- Present the implementation plan.

Do not implement all phases at once.

Wait for my instruction before moving to the next phase.

Prioritize working functionality, simplicity and maintainability over unnecessary abstractions.


# Backend Technology Update

Use Node.js with TypeScript for the entire backend.

## Backend Stack
- Node.js
- TypeScript
- Fastify
- ws (WebSocket library)
- @anthropic-ai/claude-agent-sdk
- Node.js filesystem APIs

## Architecture

The backend must remain a lightweight local service.

Its responsibilities are:

1. Manage WebSocket connections with the Next.js frontend.
2. Integrate Claude Agent SDK.
3. Start and resume Claude conversations.
4. Stream Claude SDK events to the frontend.
5. Manage repository registration and folder selection.
6. Discover and read existing Claude Code session history.
7. Provide filesystem APIs for the lazy-loaded file explorer.
8. Manage permission approval and query cancellation.

## Important Constraints

- Do not use Python or FastAPI.
- Do not introduce a database.
- Do not introduce Redis or message queues.
- Do not build a custom agent execution loop.
- Do not manually execute Claude's built-in tools.
- Let Claude Agent SDK manage its own agent runtime and tool execution.
- Use Node.js child_process only if a specific subprocess integration is genuinely required.
- Use TypeScript types shared between frontend and backend.
- Bind the backend to 127.0.0.1.
- Keep the implementation minimal and modular.

Before implementation, consult the latest official Claude Agent SDK TypeScript documentation.

All backend examples, implementation and tests must use Node.js and TypeScript.