import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb, schema } from "@/db/client";
import { env, emailConfigured, googleAuthConfigured } from "@/lib/env";
import { sendEmail } from "@/lib/email";

export const auth = betterAuth({
  database: drizzleAdapter(getDb(), {
    provider: "pg",
    schema: {
      ...schema,
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  secret: env.authSecret || "dev-only-insecure-secret-change-me",
  baseURL: env.appUrl,
  appName: "RivalHistory",
  emailAndPassword: {
    enabled: true,
    // Email verification is required only when SMTP is actually configured.
    // Otherwise signup works and the UI shows that email is unavailable.
    requireEmailVerification: emailConfigured(),
    sendResetPassword: async ({ user, url }) => {
      await sendEmail(user.email, "Reset your RivalHistory password", `Reset your password: ${url}`);
    },
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail(user.email, "Verify your RivalHistory email", `Verify your email: ${url}`);
    },
  },
  socialProviders: googleAuthConfigured()
    ? { google: { clientId: env.google.clientId, clientSecret: env.google.clientSecret } }
    : {},
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
});

export type Session = typeof auth.$Infer.Session;
