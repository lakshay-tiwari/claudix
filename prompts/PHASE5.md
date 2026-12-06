Implement Phase 5: Local File Explorer.

Build a minimal, customizable file explorer for large repositories.

Features:
1. Display repository root.
2. Expand and collapse folders.
3. Lazy-load directory children.
4. Search files by name.
5. Open files in a viewer.
6. Highlight recently modified files.
7. Refresh when filesystem changes.
8. Allow configuring ignored directories.

Default ignored directories:
- node_modules
- .git
- .next
- dist
- build
- coverage
- __pycache__
- .venv
- vendor

Performance:
- Never recursively load the entire repository.
- Load only immediate directory children.
- Use virtualized rendering for large directory listings.
- Use pagination or incremental loading when necessary.
- Use efficient filesystem APIs.
- Use Chokidar selectively for filesystem watching.
- Do not watch ignored directories unnecessarily.

UI:
- Compact tree.
- Clear file and folder icons.
- Search input.
- Expand/collapse controls.
- Resizable explorer panel.

Important:
The explorer's ignored-directory settings must not silently restrict or modify Claude's actual filesystem permissions.

Test against a repository containing thousands of files.

Do not proceed to the next phase.