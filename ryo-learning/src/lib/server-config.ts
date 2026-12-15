import "server-only";

/** サーバー専用の設定。APIキーはブラウザに渡さない。 */
export function serverConfig() {
  return {
    anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
    anthropicModel: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? "",
    vapidSubject: process.env.VAPID_SUBJECT ?? "",
    cronSecret: process.env.CRON_SECRET ?? "",
    aiRateLimitPerHour: Number(process.env.AI_RATE_LIMIT_PER_HOUR ?? 30) || 30,
  };
}

export function isAiConfigured() {
  return Boolean(serverConfig().anthropicApiKey);
}
