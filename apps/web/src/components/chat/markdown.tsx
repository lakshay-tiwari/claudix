"use client";

import { memo, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
import { common } from "lowlight";

/** Text content of rendered children (for the copy button). */
function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node === "object" && "props" in node) return textOf((node.props as { children?: ReactNode }).children);
  return "";
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  // react-markdown renders <pre><code class="language-x">.
  const code = Array.isArray(children) ? children[0] : children;
  const className = (code && typeof code === "object" && "props" in code ? (code.props as { className?: string }).className : "") ?? "";
  const lang = /language-([\w+-]+)/.exec(className)?.[1];
  return (
    <div className="group/code relative">
      <div className="pointer-events-none absolute top-1.5 right-2 flex items-center gap-1">
        {lang && <span className="font-mono text-[10px] tracking-wide text-muted-foreground/70 uppercase group-hover/code:hidden">{lang}</span>}
        <button
          type="button"
          aria-label="Copy code"
          onClick={() =>
            navigator.clipboard?.writeText(textOf(children).replace(/\n$/, "")).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            })
          }
          className="pointer-events-auto hidden rounded p-1 text-muted-foreground transition-colors group-hover/code:block hover:bg-muted hover:text-foreground"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  );
}

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  ),
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
};

// Only fenced blocks with a language are highlighted: auto-detection is slow and
// would re-run on every streamed chunk.
const rehypePlugins: NonNullable<Parameters<typeof ReactMarkdown>[0]["rehypePlugins"]> = [[rehypeHighlight, { detect: false, languages: common }]];

/** Assistant text. Raw HTML in the markdown is not rendered (react-markdown default). */
export const Markdown = memo(function Markdown({ text, serif }: { text: string; serif?: boolean }) {
  return (
    <div className={serif ? "md md-serif" : "md"}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={rehypePlugins} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
