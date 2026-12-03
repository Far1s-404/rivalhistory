/**
 * Central environment access. Never read process.env directly in app code.
 * Missing optional services produce honest "unavailable" states, never fakes.
 */
export const env = {
  databaseUrl: process.env.DATABASE_URL || "",
  redisUrl: process.env.REDIS_URL || "",
  authSecret: process.env.BETTER_AUTH_SECRET || "",
  appUrl: process.env.APP_URL || "http://localhost:3000",
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.SMTP_FROM || "RivalHistory <no-reply@rivalhistory.local>",
  },
  s3: {
    endpoint: process.env.S3_ENDPOINT || "",
    bucket: process.env.S3_BUCKET || "",
    accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
    publicUrl: process.env.S3_PUBLIC_URL || "",
  },
  ai: {
    provider: process.env.AI_PROVIDER || "",
    apiKey: process.env.AI_API_KEY || "",
    model: process.env.AI_MODEL || "",
    baseUrl: process.env.AI_BASE_URL || "",
    monthlyCostLimitUsd: Number(process.env.AI_MONTHLY_COST_LIMIT_USD || 10),
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  },
  adminEmails: (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
  isProd: process.env.NODE_ENV === "production",
  dataDir: process.env.DATA_DIR || "./.data",
} as const;

export function emailConfigured() {
  return Boolean(env.smtp.host);
}
export function s3Configured() {
  return Boolean(env.s3.endpoint && env.s3.bucket);
}
export function aiConfigured() {
  return Boolean(env.ai.provider && env.ai.apiKey);
}
export function googleAuthConfigured() {
  return Boolean(env.google.clientId && env.google.clientSecret);
}
export function redisConfigured() {
  return Boolean(env.redisUrl);
}
export function postgresConfigured() {
  return Boolean(env.databaseUrl);
}
