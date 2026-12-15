import type { Page } from "playwright";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

export class EnedisStepError extends Error {
  constructor(
    readonly step: string,
    message: string,
    readonly screenshotPath?: string,
  ) {
    super(`[${step}] ${message}`);
    this.name = "EnedisStepError";
  }
}

export async function captureFailure(
  page: Page,
  step: string,
  err: unknown,
): Promise<EnedisStepError> {
  const dir = join(process.cwd(), ".tmp", "screenshots");
  await mkdir(dir, { recursive: true }).catch(() => undefined);
  const path = join(dir, `${Date.now()}-${step.replace(/\W+/g, "_")}.png`);
  try {
    await page.screenshot({ path, fullPage: true });
  } catch {
    // ignore screenshot failures
  }
  const message = err instanceof Error ? err.message : String(err);
  return new EnedisStepError(step, message, path);
}

export async function withStep<T>(
  page: Page,
  step: string,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw await captureFailure(page, step, err);
  }
}
