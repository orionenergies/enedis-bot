import express from "express";
import { ZodError } from "zod";
import { loadConfig, type AppConfig } from "./config.js";
import { runDemand } from "./browser/runDemand.js";
import { DemandBodySchema } from "./types.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));

function unauthorized(res: express.Response): void {
  res.status(401).json({ ok: false, error: "Unauthorized" });
}

function checkMakeAuth(req: express.Request, config: AppConfig): boolean {
  if (!config.makeWebhookSecret) {
    console.warn(
      "[auth] MAKE_WEBHOOK_SECRET absent — endpoint /make/demand ouvert (à sécuriser)",
    );
    return true;
  }
  const header =
    req.header("x-make-secret") ??
    req.header("x-webhook-secret") ??
    req.header("authorization")?.replace(/^Bearer\s+/i, "");
  return header === config.makeWebhookSecret;
}

app.get("/healthz", (_req, res) => {
  res.json({ ok: true, service: "enedis-bot" });
});

/**
 * Webhook Make — instruction "demand" uniquement pour cette version.
 * Auth : header `X-Make-Secret` (ou Bearer) = MAKE_WEBHOOK_SECRET.
 */
app.post("/make/demand", async (req, res) => {
  let config: AppConfig;
  try {
    config = loadConfig();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ ok: false, error: message });
    return;
  }

  if (!checkMakeAuth(req, config)) {
    unauthorized(res);
    return;
  }

  try {
    const body = DemandBodySchema.parse(req.body);
    console.log(`[demand] démarrage SPV=${body.spv.spvName} plant=${body.plant.name}`);
    const result = await runDemand(body, config);
    console.log(`[demand] ok url=${result.finalUrl}`);
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof ZodError) {
      res.status(400).json({
        ok: false,
        error: "Payload invalide",
        details: err.flatten(),
      });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error("[demand] erreur", err);
    res.status(500).json({ ok: false, error: message });
  }
});

const port = Number(process.env.PORT ?? "8080");
app.listen(port, () => {
  console.log(`enedis-bot écoute sur :${port}`);
});

