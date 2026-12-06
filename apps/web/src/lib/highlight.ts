import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import type { ReactNode } from "react";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import { common, createLowlight } from "lowlight";

/** highlight.js "common" languages (~35): enough for most repositories, without the full bundle. */
export const lowlight = createLowlight(common);

/** Above this size the viewer shows plain text; highlighting would block the page. */
export const MAX_HIGHLIGHT_CHARS = 300_000;

const BY_NAME: Record<string, string> = {
  dockerfile: "dockerfile",
  makefile: "makefile",
  gnumakefile: "makefile",
  cmakelists: "cmake",
  gemfile: "ruby",
  rakefile: "ruby",
};

/** Language for a file path, or null if it isn't one we highlight. */
export function languageForPath(path: string): string | null {
  const base = path.split("/").pop()!.toLowerCase();
  const byName = BY_NAME[base.replace(/\.txt$/, "")];
  if (byName && lowlight.registered(byName)) return byName;
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return null;
  const ext = base.slice(dot + 1);
  const alias: Record<string, string> = { mjs: "javascript", cjs: "javascript", jsonc: "json", json5: "json", h: "c", hpp: "cpp", vue: "xml", svelte: "xml", svg: "xml", toml: "ini", env: "bash", zsh: "bash" };
  const lang = alias[ext] ?? ext;
  return lowlight.registered(lang) ? lang : null;
}

/** Highlight code to React nodes; falls back to the plain string. */
export function highlight(code: string, lang: string | null): ReactNode {
  if (!lang || code.length > MAX_HIGHLIGHT_CHARS || !lowlight.registered(lang)) return code;
  try {
    return toJsxRuntime(lowlight.highlight(lang, code), { Fragment, jsx, jsxs });
  } catch {
    return code;
  }
}
