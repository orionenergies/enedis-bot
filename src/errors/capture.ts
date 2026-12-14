import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright";
import { config } from "../config.js";

export async function captureErrorScreenshot(
  page: Page | null,
  label = "error",
): Promise<{ filePath?: string; base64?: string; url?: string } | undefined> {
  if (!page) return undefined;
  try {
    if (page.isClosed()) return undefined;
  } catch {
    return undefined;
  }

  try {
    await mkdir(config.screenshotsDir, { recursive: true });
    const safe = label.replace(/[^\w.-]+/g, "_").slice(0, 64);
    const filePath = path.join(config.screenshotsDir, `${safe}-${Date.now()}.png`);
    const buffer = await page.screenshot({
      path: filePath,
      fullPage: true,
      timeout: 60_000,
    });
    let url: string | undefined;
    try {
      url = page.url();
    } catch {
      url = undefined;
    }
    return {
      filePath,
      base64: config.returnScreenshot ? buffer.toString("base64") : undefined,
      url,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[screenshot] échec : ${message}`);
    return undefined;
  }
}
