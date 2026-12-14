function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Variable d'environnement manquante : ${name}`);
  }
  return value;
}

export type AppConfig = {
  port: number;
  enedisUsername: string;
  enedisPassword: string;
  makeWebhookSecret: string | null;
  headless: boolean;
  suiviDossierUrl: string;
};

export function loadConfig(): AppConfig {
  return {
    port: Number(process.env.PORT ?? "8080"),
    enedisUsername: required("ENEDIS_USERNAME"),
    enedisPassword: required("ENEDIS_PASSWORD"),
    // Optionnel tant que le secret Make n'est pas fourni
    makeWebhookSecret: process.env.MAKE_WEBHOOK_SECRET?.trim() || null,
    headless: (process.env.PLAYWRIGHT_HEADLESS ?? "true").toLowerCase() !== "false",
    suiviDossierUrl:
      process.env.ENEDIS_SUIVI_URL ??
      "https://www.raccordement-entreprise-enedis.fr/suivi-dossier-fr-4",
  };
}
