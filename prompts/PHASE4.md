Implement Phase 4: Repository-Based Conversation History.

I do not want a database.

Claude Code already stores its conversation transcripts locally. Reuse this existing storage.

Requirements:

1. Discover existing Claude Code sessions.
2. Read session metadata from local Claude storage.
3. Associate each session with its original repository.
4. Group sessions by registered repository.
5. Display conversation titles, session IDs and timestamps.
6. Allow selecting an old conversation.
7. Resume the exact Claude session using its session ID and original working directory.
8. Display its previous messages.
9. Support creating new conversations under the selected repository.
10. Highlight the currently active conversation.

UI structure:

Repositories
  Cortex
    - Implement RAG
    - Fix authentication
    - Database refactor

  Droply
    - WebRTC implementation
    - Fix connection issues

Technical requirements:
- Investigate the actual Claude Code transcript storage format.
- Use documented SDK session-discovery capabilities where possible.
- If reading JSONL files directly, write a tolerant parser.
- Handle deleted, inaccessible and malformed session files.
- Never assume a session belongs to a repository based only on its filename.
- Verify recorded working-directory metadata.
- Do not duplicate all Claude conversation history in a separate database.

Test session discovery and resumption across at least two repositories.

Do not proceed to the next phase.