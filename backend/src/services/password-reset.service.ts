import { env } from "../config/env.js";
import { BadRequestError, ServiceUnavailableError } from "../lib/errors.js";
import { createGmailSender, type EmailMessage } from "../lib/gmail.js";
import { logger } from "../lib/logger.js";
import { prisma } from "../lib/prisma.js";
import type { ForgotPasswordInput, ResetPasswordInput } from "../schemas/auth.schema.js";
import { escapeHtml } from "../utils/html.js";
import { isCurrentPassword, RESET_TOKEN_MINUTES, signResetToken, verifyResetToken } from "../utils/jwt.js";
import { hashPassword } from "../utils/password.js";

const INVALID_LINK = "Password reset link is invalid or expired";

let sendEmail: ReturnType<typeof createGmailSender> | undefined;

function buildResetEmail(user: { name: string; email: string }, token: string): EmailMessage {
  const link = `${env.APP_URL.replace(/\/$/, "")}/#reset=${token}`;
  const expiry = `Link ${RESET_TOKEN_MINUTES} dəqiqə işləyir və yalnız bir dəfə istifadə oluna bilər.`;
  const ignore = "Bu sorğunu sən göndərməmisənsə, məktubu nəzərə alma. Şifrən dəyişməyəcək.";

  return {
    to: user.email,
    subject: "HotelBook — Şifrənin bərpası",
    text: [`Salam, ${user.name}!`, `Yeni şifrə təyin etmək üçün linki aç:\n${link}`, expiry, ignore].join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;color:#1e2344;max-width:560px;margin:auto">
      <h1 style="color:#171b46">HotelBook</h1>
      <p>Salam, ${escapeHtml(user.name)}!</p>
      <p>Yeni şifrə təyin etmək üçün düyməni bas:</p>
      <p><a href="${escapeHtml(link)}" style="display:inline-block;padding:13px 20px;border-radius:7px;background:#39368e;color:#fff;text-decoration:none;font-weight:bold">Yeni şifrə təyin et</a></p>
      <p>${expiry}</p>
      <p>${ignore}</p>
    </div>`,
  };
}

export async function requestPasswordReset({ email }: ForgotPasswordInput) {
  if (!env.BOOKING_EMAIL_ENABLED) {
    throw new ServiceUnavailableError("Password reset emails are not available");
  }

  const user = await prisma.user.findFirst({
    where: { email, role: "USER" },
    select: { id: true, name: true, email: true, passwordHash: true },
  });
  if (!user) return;

  // Not awaited: a slower answer for existing accounts would reveal which emails are registered.
  sendEmail ??= createGmailSender();
  void sendEmail(buildResetEmail(user, signResetToken(user.id, user.passwordHash)))
    .catch(() => logger.warn({ userId: user.id }, "Password reset email could not be delivered"));
}

export async function resetPassword({ token, password }: ResetPasswordInput) {
  const claims = verifyResetToken(token);
  const user = claims && await prisma.user.findFirst({
    where: { id: claims.userId, role: "USER" },
    select: { id: true, passwordHash: true },
  });

  // The token is tied to the old password, so it stops working once the password changes.
  if (!user || !isCurrentPassword(claims.passwordVersion, user.passwordHash)) {
    throw new BadRequestError(INVALID_LINK);
  }

  const { count } = await prisma.user.updateMany({
    where: { id: user.id, passwordHash: user.passwordHash },
    data: { passwordHash: await hashPassword(password) },
  });
  if (count === 0) {
    throw new BadRequestError(INVALID_LINK);
  }
}
