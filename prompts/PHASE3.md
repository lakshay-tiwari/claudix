Implement Phase 3: Claude Agent SDK Integration.

This is the most important phase.

Use the official @anthropic-ai/claude-agent-sdk package.

Read the latest official TypeScript Agent SDK documentation before implementation.

Features:

1. Create a new Claude conversation.
2. Start the conversation using the selected repository's absolute path as cwd.
3. Receive the actual Claude session ID.
4. Stream assistant responses.
5. Stream tool execution events.
6. Display tool names and execution status.
7. Support sending follow-up messages.
8. Support resuming an existing session.
9. Support cancelling a running query.
10. Handle SDK errors and process cleanup.

Communication:
- Frontend communicates with backend through WebSocket.
- Backend calls the Agent SDK.
- Backend forwards structured SDK events to frontend.
- Define a small, typed WebSocket event protocol.

Important:
- Do not manually implement the agent loop.
- Let the Agent SDK handle built-in tools such as Bash, Read, Edit, Grep and Glob.
- Preserve permission checks.
- Do not enable dangerous permission bypasses.
- Do not assume that every SDK event contains assistant text.
- Correctly handle partial messages, tool events, results and errors.
- Prevent simultaneous queries from running against the same session.

Build a working end-to-end test where Claude can inspect and modify a test project.

Do not proceed to the next phase.