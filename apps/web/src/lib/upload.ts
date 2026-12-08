import { MAX_UPLOAD_BYTES, type ApiErrorBody, type FsUploadResponse } from "@claudix/shared";
import { ApiError } from "./api";
import { SERVER_URL } from "./env";

/** Save a file into a folder of the repository ("" = the repository root). Never overwrites. */
export async function uploadFile(repoId: string, dir: string, file: Blob, name: string): Promise<FsUploadResponse> {
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, "bad_request", `${name} is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
  const qs = new URLSearchParams({ dir, name });
  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}/repos/${encodeURIComponent(repoId)}/fs/upload?${qs}`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: file,
    });
  } catch {
    throw new ApiError(0, "network", "Cannot reach the Claudix server");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body as Partial<ApiErrorBody> | null;
    throw new ApiError(res.status, err?.error ?? "internal", err?.message ?? `${res.status} ${res.statusText}`);
  }
  return body as FsUploadResponse;
}

/** Pasted screenshots all arrive as "image.png"; give them a readable, unique-ish name. */
export function pastedName(file: File): string {
  if (file.name && file.name !== "image.png") return file.name;
  const ext = file.type.startsWith("image/") ? `.${file.type.slice(6).replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "")}` : "";
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `pasted-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${ext}`;
}

/** Files from a drop, skipping folders (which browsers expose as empty "files"). */
export function droppedFiles(dt: DataTransfer): { files: File[]; skippedFolders: number } {
  const files: File[] = [];
  let skippedFolders = 0;
  const items = [...dt.items].filter((i) => i.kind === "file");
  if (items.length > 0) {
    for (const item of items) {
      const entry = item.webkitGetAsEntry?.();
      if (entry?.isDirectory) {
        skippedFolders++;
        continue;
      }
      const f = item.getAsFile();
      if (f) files.push(f);
    }
  } else {
    files.push(...dt.files);
  }
  return { files, skippedFolders };
}

/** True while the user drags files from their computer (not text or in-page elements). */
export const isFileDrag = (e: { dataTransfer: DataTransfer | null }) => !!e.dataTransfer?.types.includes("Files");
