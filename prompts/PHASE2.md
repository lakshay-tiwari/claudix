Implement Phase 2: Local Repository Management.

Build a repository manager for the local application.

Features:
1. Add a repository through a folder picker.
2. Display the selected absolute path.
3. Assign each repository an application-generated UUID.
4. Store registered repositories in a JSON configuration file in the user's home directory.
5. Display registered repositories in the left sidebar.
6. Support switching between repositories.
7. Support removing a repository from the application without deleting its actual files.

Technical requirements:
- Build a backend filesystem API.
- Validate directory existence and accessibility.
- Prevent path traversal.
- Do not expose unrestricted filesystem access.
- Do not use a browser file input as a substitute for an absolute-path folder picker.
- Implement a safe custom directory picker or native folder picker.
- Keep the implementation minimal.

When a repository is selected, make its absolute path available to the session manager.

Test with multiple local repositories.

Do not proceed to the next phase.