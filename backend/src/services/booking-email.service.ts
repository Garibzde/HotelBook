import { randomUUID } from "node:crypto";
import QRCode from "qrcode";
import { env } from "../config/env.js";
import type { Prisma } from "../generated/prisma/client.js";
import { logger } from "../lib/logger.js";
import { prisma } from "../lib/prisma.js";

const CLAIM_MS = 5 * 60 * 1000;
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
const qrOptions = { type: "png", errorCorrectionLevel: "M", width: 320, margin: 4 } as const;

export type BookingEmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  messageId: string;
  attachments: { filename: string; content: Buffer; contentType: string; cid: string }[];
};

export type SendBookingEmail = (message: BookingEmailMessage) => Promise<void>;

const bookingEmailSelect = {
  id: true,
  bookingCode: true,
  status: true,
  checkIn: true,
  checkOut: true,
  guests: true,
  totalPrice: true,
  user: { select: { name: true, email: true } },
  room: { select: { name: true, roomNumber: true, hotel: { select: { name: true, city: true, address: true } } } },
} as const;

type BookingEmailData = Prisma.BookingGetPayload<{ select: typeof bookingEmailSelect }>;

export async function queueBookingConfirmation(tx: Prisma.TransactionClient, bookingId: number) {
  if (!env.BOOKING_EMAIL_ENABLED) return;

  await tx.bookingConfirmationEmail.createMany({ data: { bookingId }, skipDuplicates: true });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

function bookingDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function buildBookingConfirmationEmail(booking: BookingEmailData): Promise<BookingEmailMessage> {
  const { hotel } = booking.room;
  const details = [
    ["Otel", `${hotel.name}, ${hotel.city}`],
    ["Ünvan", hotel.address],
    ["Otaq", `${booking.room.name} — ${booking.room.roomNumber}`],
    ["Giriş", bookingDate(booking.checkIn)],
    ["Çıxış", bookingDate(booking.checkOut)],
    ["Qonaqlar", String(booking.guests)],
    ["Ümumi məbləğ", `${booking.totalPrice.toFixed(2)} AZN`],
  ];

  const qr = await QRCode.toBuffer(booking.bookingCode, qrOptions);
  const cid = `booking-${booking.id}@hotelbook.local`;

  return {
    to: booking.user.email,
    subject: `HotelBook — Rezervasiya #${booking.id} təsdiqləndi`,
    text: [
      `Salam, ${booking.user.name}!`,
      "Rezervasiyanız təsdiqləndi. Otelə gəldikdə əlavə olunmuş QR kodu və ya rezervasiya kodunu təqdim edin.",
      ...details.map(([label, value]) => `${label}: ${value}`),
      `Rezervasiya kodu: ${booking.bookingCode}`,
    ].join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;color:#1e2344;max-width:560px;margin:auto">
      <h1 style="color:#171b46">HotelBook</h1>
      <h2>Rezervasiya #${booking.id} təsdiqləndi</h2>
      <p>Salam, ${escapeHtml(booking.user.name)}!</p>
      <p>Otelə gəldikdə QR kodu və ya rezervasiya kodunu təqdim edin.</p>
      <table style="width:100%;border-collapse:collapse;text-align:left" cellpadding="10">
        ${details.map(([label, value]) => `<tr><th scope="row" style="border-bottom:1px solid #dfdfea">${escapeHtml(label)}</th><td style="border-bottom:1px solid #dfdfea">${escapeHtml(value)}</td></tr>`).join("")}
      </table>
      <p style="text-align:center"><img src="cid:${cid}" alt="Rezervasiyanın QR kodu" width="240" height="240"></p>
      <p>Rezervasiya kodu: <strong style="overflow-wrap:anywhere">${escapeHtml(booking.bookingCode)}</strong></p>
    </div>`,
    messageId: `<hotelbook-confirmation-${booking.id}@hotelbook.local>`,
    attachments: [{ filename: "hotelbook-qr.png", content: qr, contentType: "image/png", cid }],
  };
}

async function claimEmail(now: Date) {
  const claimToken = randomUUID();

  return prisma.$transaction(async (tx) => {
    const [record] = await tx.$queryRaw<{ bookingId: number }[]>`
      SELECT "bookingId" FROM "BookingConfirmationEmail"
      WHERE "sentAt" IS NULL AND "discardedAt" IS NULL AND "nextAttemptAt" <= ${now}
      ORDER BY "nextAttemptAt", "bookingId"
      FOR UPDATE SKIP LOCKED LIMIT 1
    `;
    if (!record) return null;

    return tx.bookingConfirmationEmail.update({
      where: { bookingId: record.bookingId },
      data: { claimToken, nextAttemptAt: new Date(now.getTime() + CLAIM_MS), attempts: { increment: 1 } },
      select: { bookingId: true, claimToken: true, attempts: true, booking: { select: bookingEmailSelect } },
    });
  });
}

export async function deliverNextBookingConfirmation(send: SendBookingEmail, now = new Date()): Promise<boolean> {
  const job = await claimEmail(now);
  if (!job) return false;

  const where = { bookingId: job.bookingId, claimToken: job.claimToken };
  if (job.booking.status === "CANCELLED" || job.booking.status === "PENDING") {
    await prisma.bookingConfirmationEmail.updateMany({ where, data: { discardedAt: new Date(), claimToken: null } });
    return true;
  }

  try {
    await send(await buildBookingConfirmationEmail(job.booking));
  } catch {
    const delay = Math.min(MAX_RETRY_DELAY_MS, 60_000 * Math.pow(2, Math.min(job.attempts - 1, 6)));
    await prisma.bookingConfirmationEmail.updateMany({
      where,
      data: { claimToken: null, nextAttemptAt: new Date(now.getTime() + delay) },
    });
    logger.warn({ bookingId: job.bookingId, attempts: job.attempts }, "Booking confirmation email could not be delivered; will retry");
    return true;
  }

  await prisma.bookingConfirmationEmail.updateMany({ where, data: { claimToken: null, sentAt: new Date() } });
  return true;
}

export async function processBookingConfirmations(send: SendBookingEmail) {
  for (let index = 0; index < 10; index++) {
    if (!await deliverNextBookingConfirmation(send)) return;
  }
}
