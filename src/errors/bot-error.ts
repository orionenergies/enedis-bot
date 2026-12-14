/** Erreur d'exécution avec capture d'écran optionnelle (aligné inpi-bot / Consuel). */
export class BotError extends Error {
  screenshotPath?: string;
  screenshotBase64?: string;
  url?: string;

  constructor(
    message: string,
    opts: {
      cause?: unknown;
      screenshotPath?: string;
      screenshotBase64?: string;
      url?: string;
    } = {},
  ) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = "BotError";
    this.screenshotPath = opts.screenshotPath;
    this.screenshotBase64 = opts.screenshotBase64;
    this.url = opts.url;
  }
}

/** Body Make rejeté avant le navigateur. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/** Payload JSON d'erreur (HTTP / CLI). */
export function errorResponsePayload(err: unknown): {
  status: "error";
  error: string;
  screenshotPath?: string;
  screenshotBase64?: string;
  url?: string;
} {
  const message = err instanceof Error ? err.message : String(err);
  const payload: {
    status: "error";
    error: string;
    screenshotPath?: string;
    screenshotBase64?: string;
    url?: string;
  } = { status: "error", error: message };
  if (err instanceof BotError) {
    if (err.screenshotPath) payload.screenshotPath = err.screenshotPath;
    if (err.screenshotBase64) payload.screenshotBase64 = err.screenshotBase64;
    if (err.url) payload.url = err.url;
  }
  return payload;
}
