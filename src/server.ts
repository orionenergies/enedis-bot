import express from "express";
import { apiKeyAuth } from "./auth.js";
import { config, materializeCredentialsFromEnv } from "./config.js";
import { errorResponsePayload, ValidationError } from "./errors/bot-error.js";
import { runOrchestrator } from "./orchestrator.js";
import {
  resolveStopBeforeValidate,
  STOP_BEFORE_VALIDATE_HEADER,
} from "./stop-before-validate.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));

const requireApiKey = apiKeyAuth({
  apiKey: config.apiKey,
  production: config.production,
});

let busy = false;

app.get(["/", "/health", "/healthz"], (_req, res) => {
  res.json({ status: "ok", service: "enedis-bot" });
});

/**
 * Make.com → Cloud Run.
 * POST / ou POST /run
 * Body : { instruction, ...arguments }
 * Headers : x-api-key (prod) ; x-stop-before-validate=true (optionnel, smoke UI)
 */
async function handleRun(req: express.Request, res: express.Response): Promise<void> {
  if (busy) {
    res
      .set("Retry-After", "60")
      .status(429)
      .json({ status: "error", error: "Un traitement est déjà en cours" });
    return;
  }

  busy = true;
  try {
    const stopBeforeValidate = resolveStopBeforeValidate(
      req.header(STOP_BEFORE_VALIDATE_HEADER),
    );
    if (stopBeforeValidate) {
      console.error("[server] x-stop-before-validate : stop avant Valider");
    }
    const output = await runOrchestrator(req.body, { stopBeforeValidate });
    res.status(200).json(output);
  } catch (err) {
    const status = err instanceof ValidationError ? 400 : 500;
    if (status === 500) console.error("[server] error", err);
    res.status(status).json(errorResponsePayload(err));
  } finally {
    busy = false;
  }
}

app.post(["/", "/run"], requireApiKey, (req, res) => {
  handleRun(req, res).catch((err: unknown) => {
    console.error("[server] error", err);
    if (!res.headersSent) {
      res.status(500).json(errorResponsePayload(err));
    }
  });
});

app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof SyntaxError) {
    res.status(400).json({ status: "error", error: "JSON invalide" });
    return;
  }
  next(err);
});

materializeCredentialsFromEnv();

if (config.production && !config.apiKey) {
  console.error("[server] API_KEY manquante en production : POST / et POST /run refusent les requêtes");
}

const server = app.listen(config.port, () => {
  console.error(`[server] enedis-bot écoute sur :${config.port}`);
});

process.on("SIGTERM", () => {
  console.error("[server] SIGTERM reçu, arrêt");
  server.close(() => process.exit(0));
});
