import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const ALLOWED_EXT = new Set([".pdf", ".jpg", ".jpeg", ".xlsm", ".png"]);

export type TempWorkspace = {
  dir: string;
  cleanup: () => Promise<void>;
};

export async function createTempWorkspace(): Promise<TempWorkspace> {
  const dir = await mkdtemp(join(tmpdir(), "enedis-bot-"));
  return {
    dir,
    cleanup: async () => {
      await rm(dir, { recursive: true, force: true });
    },
  };
}

function guessExtension(url: string, contentType: string | null): string {
  const fromUrl = extname(new URL(url).pathname).toLowerCase();
  if (ALLOWED_EXT.has(fromUrl)) return fromUrl;
  if (contentType?.includes("pdf")) return ".pdf";
  if (contentType?.includes("jpeg")) return ".jpg";
  if (contentType?.includes("png")) return ".png";
  return ".pdf";
}

/**
 * Télécharge une URL vers un fichier temporaire utilisable par Playwright setInputFiles.
 */
export async function downloadToTemp(
  url: string,
  workspace: TempWorkspace,
  label: string,
): Promise<string> {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Échec téléchargement (${response.status}) : ${url}`);
  }

  const ext = guessExtension(url, response.headers.get("content-type"));
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40);
  const target = join(workspace.dir, `${safeLabel}${ext}`);

  const nodeStream = Readable.fromWeb(response.body as import("stream/web").ReadableStream);
  await pipeline(nodeStream, createWriteStream(target));
  return target;
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

export function filenameFromUrl(url: string): string {
  return basename(new URL(url).pathname) || "document.pdf";
}
