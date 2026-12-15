import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export type AuthOptions = {
  apiKey: string;
  production: boolean;
};

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Authentification `x-api-key`, comme les autres bots Orion (secret partagé `api-key`).
 * En production, l'absence d'API_KEY bloque les routes d'exécution.
 * Hors production, sans API_KEY, l'authentification est désactivée.
 */
export function apiKeyAuth({ apiKey, production }: AuthOptions) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!apiKey) {
      if (!production) {
        next();
        return;
      }
      res.status(503).json({
        status: "error",
        error: "API_KEY non configurée côté serveur : accès refusé",
      });
      return;
    }
    if (!production) {
      next();
      return;
    }

    const provided = req.header("x-api-key");
    if (!provided) {
      res.status(401).json({
        status: "error",
        error: "Authentification requise : header x-api-key manquant",
      });
      return;
    }
    if (!safeEqual(provided, apiKey)) {
      res.status(403).json({
        status: "error",
        error: "Authentification échouée : API Key invalide",
      });
      return;
    }
    next();
  };
}
