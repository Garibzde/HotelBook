import { createHmac, randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import QRCode from "qrcode";
import request from "supertest";
import { expect, it, vi } from "vitest";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import { deliverNextBookingConfirmation, type BookingEmailMessage } from "../src/services/booking-email.service.js";
import { auth, createBookingRecord, createHotel, createRoom, createUser, futureDate } from "./helpers/factories.js";

async function setup() {
  const hotel = await createHotel({ name: "Caspian & Spa" });
  const room = await createRoom(hotel.id, { roomNumber: "305", pricePerNight: 120 });
  const owner = await createUser("USER", { name: "Guest <name>", email: "guest@example.test" });
  const created = await request(app).post("/api/bookings").set(auth(owner.token)).send({
    roomId: room.id, checkIn: futureDate(10), checkOut: futureDate(12), guests: 1,
  });
  expect(created.status).toBe(201);
  const booking = await prisma.booking.findUniqueOrThrow({ where: { id: created.body.data.id } });
  const payment = await request(app).post(`/api/bookings/${booking.id}/pay`).set(auth(owner.token));
  expect(payment.status).toBe(201);
  return { booking, hotel, room, owner, paymentId: payment.body.data.id as number };
}

function webhook(paymentId: number, status: "PAID" | "FAILED", eventId = randomUUID()) {
  const body = JSON.stringify({ eventId, paymentId, status });
  const signature = createHmac("sha256", env.PAYMENT_WEBHOOK_SECRET).update(body).digest("hex");
  return request(app).post("/api/payments/webhook").set("Content-Type", "application/json").set("X-Payment-Signature", signature).send(body);
}

it("sends the correct QR and booking details to the booking owner once after a repeated paid webhook", async () => {
  const { booking, paymentId } = await setup();
  expect(await prisma.bookingConfirmationEmail.count()).toBe(0);
  const event = randomUUID();
  const responses = await Promise.all([webhook(paymentId, "PAID", event), webhook(paymentId, "PAID", event)]);
  expect(responses.map((response) => response.status)).toEqual([200, 200]);
  expect(await prisma.bookingConfirmationEmail.count({ where: { bookingId: booking.id } })).toBe(1);

  const send = vi.fn(async (_message: BookingEmailMessage) => {});
  await Promise.all([deliverNextBookingConfirmation(send), deliverNextBookingConfirmation(send)]);
  expect(send).toHaveBeenCalledTimes(1);
  const message = send.mock.calls[0]![0];
  expect(message.to).toBe("guest@example.test");
  expect(message.text).toContain("305");
  expect(message.text).toContain("Caspian & Spa");
  expect(message.text).toContain("240.00 AZN");
  expect(message.text).toContain(booking.bookingCode);
  expect(message.html).toContain("Guest &lt;name&gt;");
  expect(message.html).toContain("Caspian &amp; Spa");
  expect(message.html).toContain(`cid:${message.attachments[0]!.cid}`);
  expect(message.attachments[0]!.content).toEqual(await QRCode.toBuffer(booking.bookingCode, { type: "png", errorCorrectionLevel: "M", width: 320, margin: 4 }));

  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const mime = (await transport.sendMail({ from: "sender@example.test", ...message })).message.toString();
  expect(mime).toContain("Content-Type: image/png");
  expect(mime).toContain("Content-Disposition: inline");
  expect(mime).toContain(`Content-ID: <${message.attachments[0]!.cid}>`);

  expect((await prisma.bookingConfirmationEmail.findUniqueOrThrow({ where: { bookingId: booking.id } })).sentAt).not.toBeNull();
  expect(await deliverNextBookingConfirmation(send)).toBe(false);
});

it("does not queue a confirmation email after a failed payment", async () => {
  const { paymentId } = await setup();
  expect((await webhook(paymentId, "FAILED")).status).toBe(200);
  expect(await prisma.bookingConfirmationEmail.count()).toBe(0);
});

it("retries a temporary mail failure without altering the confirmed payment", async () => {
  const { booking, paymentId } = await setup();
  expect((await webhook(paymentId, "PAID")).status).toBe(200);
  const now = new Date();
  const send = vi.fn<(message: BookingEmailMessage) => Promise<void>>();
  send.mockRejectedValueOnce(new Error("SMTP error"));
  send.mockResolvedValue(undefined);

  expect(await deliverNextBookingConfirmation(send, now)).toBe(true);
  const failed = await prisma.bookingConfirmationEmail.findUniqueOrThrow({ where: { bookingId: booking.id } });
  expect(failed.attempts).toBe(1);
  expect(failed.sentAt).toBeNull();
  expect(failed.nextAttemptAt.getTime()).toBeGreaterThan(now.getTime());
  expect(await deliverNextBookingConfirmation(send, now)).toBe(false);
  expect(await deliverNextBookingConfirmation(send, failed.nextAttemptAt)).toBe(true);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0]![0].messageId).toBe(send.mock.calls[1]![0].messageId);
  const final = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { payment: true, confirmationEmail: true } });
  expect(final.status).toBe("CONFIRMED");
  expect(final.payment?.status).toBe("PAID");
  expect(final.confirmationEmail?.sentAt).not.toBeNull();
});

it("discards an unsent confirmation if the booking has already been cancelled", async () => {
  const { booking, owner, paymentId } = await setup();
  expect((await webhook(paymentId, "PAID")).status).toBe(200);
  expect((await request(app).patch(`/api/bookings/${booking.id}/cancel`).set(auth(owner.token))).status).toBe(200);
  const send = vi.fn(async (_message: BookingEmailMessage) => {});
  expect(await deliverNextBookingConfirmation(send)).toBe(true);
  expect(send).not.toHaveBeenCalled();
  expect((await prisma.bookingConfirmationEmail.findUniqueOrThrow({ where: { bookingId: booking.id } })).discardedAt).not.toBeNull();
});

it("queues a confirmation for the existing manual confirmation flow", async () => {
  const hotel = await createHotel();
  const room = await createRoom(hotel.id);
  const manager = await createUser("MANAGER", { hotelId: hotel.id });
  const owner = await createUser();
  const booking = await createBookingRecord({ userId: owner.user.id, roomId: room.id, checkIn: futureDate(10), checkOut: futureDate(12) });
  const confirmed = await request(app).patch(`/api/bookings/${booking.id}/status`).set(auth(manager.token)).send({ status: "CONFIRMED" });
  expect(confirmed.status).toBe(200);
  expect(await prisma.bookingConfirmationEmail.count({ where: { bookingId: booking.id } })).toBe(1);
});

it("does not enqueue mail when the email feature is disabled", async () => {
  const enabled = env.BOOKING_EMAIL_ENABLED;
  env.BOOKING_EMAIL_ENABLED = false;
  try {
    const { paymentId } = await setup();
    expect((await webhook(paymentId, "PAID")).status).toBe(200);
    expect(await prisma.bookingConfirmationEmail.count()).toBe(0);
  } finally {
    env.BOOKING_EMAIL_ENABLED = enabled;
  }
});
