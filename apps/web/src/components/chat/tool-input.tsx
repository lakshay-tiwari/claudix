"use client";

/** Readable rendering of a tool's input: diffs for edits, commands for Bash, JSON otherwise. */
export function ToolInput({ name, input }: { name: string; input: unknown }) {
  const i = (input ?? {}) as Record<string, unknown>;
  if (name === "Edit" && typeof i.old_string === "string" && typeof i.new_string === "string") {
    return (
      <pre className="code-block">
        {i.old_string.split("\n").map((l, n) => (
          <div key={`o${n}`} className="text-red-400/90">- {l}</div>
        ))}
        {i.new_string.split("\n").map((l, n) => (
          <div key={`n${n}`} className="text-emerald-400/90">+ {l}</div>
        ))}
      </pre>
    );
  }
  if (name === "Write" && typeof i.content === "string") {
    return <pre className="code-block">{i.content.length > 4000 ? i.content.slice(0, 4000) + "\n…" : i.content}</pre>;
  }
  if (name === "Bash" && typeof i.command === "string") {
    return (
      <pre className="code-block">
        <span className="text-muted-foreground select-none">$ </span>
        {i.command}
        {typeof i.description === "string" && <div className="mt-1 text-muted-foreground"># {i.description}</div>}
      </pre>
    );
  }
  return <pre className="code-block">{JSON.stringify(input, null, 2)}</pre>;
}
