import { createHmac, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import type { SignOptions } from "jsonwebtoken";
import { env } from "../config/env.js";
import { UnauthorizedError } from "../lib/errors.js";

export const RESET_TOKEN_MINUTES = 30;

// A separate key, so a reset token never works as a session token or the other way round.
const resetKey = createHmac("sha256", env.JWT_SECRET).update("password-reset").digest("hex");

type TokenClaims = { userId: number; passwordVersion: string };

// Changes with the password, which ends older sessions and reset links. It does not reveal the hash.
function passwordVersion(passwordHash: string): string {
  return createHmac("sha256", env.JWT_SECRET).update(`password-version:${passwordHash}`).digest("base64url");
}

export function isCurrentPassword(version: string, passwordHash: string): boolean {
  const received = Buffer.from(version);
  const expected = Buffer.from(passwordVersion(passwordHash));
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function sign(userId: number, passwordHash: string, key: string, expiresIn: SignOptions["expiresIn"]): string {
  return jwt.sign({ pv: passwordVersion(passwordHash) }, key, {
    subject: String(userId),
    expiresIn,
    algorithm: "HS256",
  });
}

function verify(token: string, key: string): TokenClaims | null {
  try {
    const payload = jwt.verify(token, key, { algorithms: ["HS256"] });
    if (typeof payload === "string" || typeof payload.pv !== "string") return null;

    const userId = Number(payload.sub);
    return Number.isInteger(userId) ? { userId, passwordVersion: payload.pv } : null;
  } catch {
    return null;
  }
}

export function signToken(userId: number, passwordHash: string): string {
  return sign(userId, passwordHash, env.JWT_SECRET, env.JWT_EXPIRES_IN as SignOptions["expiresIn"]);
}

export function verifyToken(token: string): TokenClaims {
  const claims = verify(token, env.JWT_SECRET);
  if (!claims) {
    throw new UnauthorizedError("Invalid or expired token");
  }
  return claims;
}

export function signResetToken(userId: number, passwordHash: string): string {
  return sign(userId, passwordHash, resetKey, `${RESET_TOKEN_MINUTES}m`);
}

export function verifyResetToken(token: string): TokenClaims | null {
  return verify(token, resetKey);
}
