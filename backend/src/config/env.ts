import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("1d"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  APP_URL: z.url({ protocol: /^https?$/ }).default("http://127.0.0.1:5173"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
    UPLOAD_DIR: z.string().default("uploads"),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(5),
   RATE_LIMIT_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  UPLOAD_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  PAYMENT_WEBHOOK_SECRET: z.string().min(32),
  PAYMENT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  BOOKING_EMAIL_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  GMAIL_ADDRESS: z.string().trim().default(""),
  GMAIL_APP_PASSWORD: z.string().transform((value) => value.replace(/\s/g, "")).default(""),
}).superRefine((config, ctx) => {
  if (!config.BOOKING_EMAIL_ENABLED) return;
  if (!z.email().safeParse(config.GMAIL_ADDRESS).success) {
    ctx.addIssue({ code: "custom", path: ["GMAIL_ADDRESS"], message: "A valid sender email is required when booking emails are enabled" });
  }
  if (!/^[a-zA-Z0-9]{16}$/.test(config.GMAIL_APP_PASSWORD)) {
    ctx.addIssue({ code: "custom", path: ["GMAIL_APP_PASSWORD"], message: "A Gmail app password of 16 characters is required when booking emails are enabled" });
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  console.error(z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
