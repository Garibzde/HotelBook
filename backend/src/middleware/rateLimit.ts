import type { Request, RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";
import { TooManyRequestsError } from "../lib/errors.js";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

interface LimiterOptions {
  windowMs: number;
  limit: number;
  message: string;
  skipSuccessfulRequests?: boolean;
  keyGenerator?: (req: Request) => string;
}

function createLimiter(options: LimiterOptions): RequestHandler {
  if (!env.RATE_LIMIT_ENABLED) {
    return (_req, _res, next) => next();
  }

  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? false,
    ...(options.keyGenerator && { keyGenerator: options.keyGenerator }),
    handler: (_req, _res, next) => next(new TooManyRequestsError(options.message)),
  });
}

export const apiLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  limit: env.API_RATE_LIMIT_MAX,
  message: "Too many requests, please try again later",
});

export const loginLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  limit: env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  message: "Too many failed login attempts, please try again later",
});

export const registerLimiter = createLimiter({
  windowMs: HOUR,
  limit: env.AUTH_RATE_LIMIT_MAX,
  message: "Too many registrations from this address, please try again later",
});

export const forgotPasswordLimiter = createLimiter({
  windowMs: HOUR,
  limit: env.AUTH_RATE_LIMIT_MAX,
  message: "Too many password reset requests, please try again later",
});

// Stops one mailbox from being flooded from many addresses. Unknown emails are counted the same way.
export const forgotPasswordEmailLimiter = createLimiter({
  windowMs: HOUR,
  limit: 5,
  keyGenerator: (req) => String(req.body?.email ?? "").trim().toLowerCase().slice(0, 254),
  message: "Too many password reset requests, please try again later",
});

export const resetPasswordLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  limit: env.AUTH_RATE_LIMIT_MAX,
  message: "Too many password reset attempts, please try again later",
});

export const uploadLimiter = createLimiter({
  windowMs: HOUR,
  limit: env.UPLOAD_RATE_LIMIT_MAX,
  keyGenerator: (req) => String(req.user?.sub ?? "anonymous"),
  message: "Too many uploads, please try again later",
});