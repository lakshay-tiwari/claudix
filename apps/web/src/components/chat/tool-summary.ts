/** One-line description of a tool call for the timeline and permission prompts. */
export function toolSummary(name: string, input: unknown, repoPath?: string): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const rel = (p: unknown) => {
    if (typeof p !== "string") return "";
    return repoPath && p.startsWith(repoPath + "/") ? p.slice(repoPath.length + 1) : p;
  };
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  switch (name) {
    case "Bash":
      return str(i.command);
    case "Read":
    case "Write":
    case "Edit":
    case "NotebookEdit":
      return rel(i.file_path ?? i.notebook_path);
    case "Grep":
      return [str(i.pattern), i.path ? `in ${rel(i.path)}` : "", i.glob ? `(${str(i.glob)})` : ""].filter(Boolean).join(" ");
    case "Glob":
      return [str(i.pattern), i.path ? `in ${rel(i.path)}` : ""].filter(Boolean).join(" ");
    case "WebFetch":
      return str(i.url);
    case "WebSearch":
      return str(i.query);
    case "Task":
    case "Agent":
      return str(i.description) || str(i.prompt).slice(0, 80);
    case "TodoWrite":
      return Array.isArray(i.todos) ? `${i.todos.length} items` : "";
    default: {
      const s = JSON.stringify(input);
      return s && s !== "{}" ? (s.length > 100 ? s.slice(0, 97) + "…" : s) : "";
    }
  }
}
