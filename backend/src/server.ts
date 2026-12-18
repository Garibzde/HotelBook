import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { prisma } from "./lib/prisma.js";
import { expirePendingBookings } from "./services/booking-expiry.service.js";
import { processBookingConfirmations } from "./services/booking-email.service.js";
import { createGmailSender } from "./lib/gmail.js";

let expirySweep: Promise<void> | undefined;
const gmailSender = env.BOOKING_EMAIL_ENABLED ? createGmailSender() : undefined;
let emailSweep: Promise<void> | undefined;
function sweepBookingEmails() {
  if (!gmailSender || emailSweep) return;

  emailSweep = processBookingConfirmations(gmailSender)
    .catch(() => logger.error("Could not process booking confirmation emails"))
    .finally(() => { emailSweep = undefined; });
}

function sweepExpiredBookings() {
  if (expirySweep) {
    return;
  }

  expirySweep = expirePendingBookings(new Date())
    .then(() => undefined)
    .catch((err: unknown) => logger.error({ err }, "Could not expire pending bookings"))
    .finally(() => { expirySweep = undefined; });
}

const server = app.listen(env.PORT, () => {
  logger.info(`HotelBook API running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  sweepExpiredBookings();
  sweepBookingEmails();
});
const expiryTimer = setInterval(sweepExpiredBookings, 60_000);
expiryTimer.unref();
const emailTimer = gmailSender ? setInterval(sweepBookingEmails, 15_000) : undefined;
emailTimer?.unref();

const shutdown = (signal: string) => {
  logger.info(`${signal} received, shutting down`);
  clearInterval(expiryTimer);
  if (emailTimer) clearInterval(emailTimer);
  server.close(async () => {
    await expirySweep;
    await emailSweep;
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
