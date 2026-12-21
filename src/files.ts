import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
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

function runGs(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("gs", args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (chunk) => {
      err += String(chunk);
    });
    child.on("error", (e) => reject(e));
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ghostscript exit ${code}: ${err.slice(0, 300)}`));
    });
  });
}

/**
 * Enedis refuse les fichiers > 7 Mo. Compresse un PDF trop lourd (Ghostscript)
 * en conservant un rendu lisible (/ebook, puis /screen si besoin).
 */
export async function compressPdfUnderLimit(
  sourcePath: string,
  maxBytes: number,
): Promise<string> {
  const size = (await stat(sourcePath)).size;
  if (size <= maxBytes) return sourcePath;
  if (extname(sourcePath).toLowerCase() !== ".pdf") {
    throw new Error(
      `Fichier trop volumineux pour Enedis (${size} octets, max ${maxBytes}) et non compressable`,
    );
  }

  const presets = ["/ebook", "/screen"] as const;
  let current = sourcePath;
  for (const preset of presets) {
    const out = sourcePath.replace(/\.pdf$/i, `.${preset.slice(1)}.pdf`);
    await runGs([
      "-sDEVICE=pdfwrite",
      "-dCompatibilityLevel=1.4",
      `-dPDFSETTINGS=${preset}`,
      "-dNOPAUSE",
      "-dQUIET",
      "-dBATCH",
      `-sOutputFile=${out}`,
      current,
    ]);
    const next = (await stat(out)).size;
    if (next <= maxBytes) return out;
    current = out;
  }
  const finalSize = (await stat(current)).size;
  throw new Error(
    `PDF encore trop volumineux après compression (${finalSize} octets, max ${maxBytes})`,
  );
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

export function filenameFromUrl(url: string): string {
  return basename(new URL(url).pathname) || "document.pdf";
}
