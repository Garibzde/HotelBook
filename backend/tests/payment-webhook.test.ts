import { createHmac } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import { expirePendingBookings } from "../src/services/booking-expiry.service.js";
import { auth, createHotel, createRoom, createUser, futureDate } from "./helpers/factories.js";

const endpoint = "/api/payments/webhook";
const body = '{ "status": "PAID" }';

function sign(payload: string): string {
  return createHmac("sha256", env.PAYMENT_WEBHOOK_SECRET)
    .update(payload, "utf8")
    .digest("hex");
}

it("rejects a missing webhook signature", async () => {
  const response = await request(app)
    .post(endpoint)
    .set("Content-Type", "application/json")
    .send(body);

  expect(response.status).toBe(400);
  expect(response.body.message).toBe("Invalid payment webhook signature");
});

it("rejects a signature when the request bytes change", async () => {
  const response = await request(app)
    .post(endpoint)
    .set("Content-Type", "application/json")
    .set("X-Payment-Signature", sign(body))
    .send('{"status":"PAID"}');

  expect(response.status).toBe(400);
  expect(response.body.message).toBe("Invalid payment webhook signature");
});

function sendSigned(payload: string) {
  return request(app)
    .post(endpoint)
    .set("Content-Type", "application/json")
    .set("X-Payment-Signature", sign(payload))
    .send(payload);
}

async function pendingPayment() {
  const hotel = await createHotel();
  const room = await createRoom(hotel.id);
  const owner = await createUser();
  const checkIn = futureDate(10);
  const checkOut = futureDate(12);
  const created = await request(app).post("/api/bookings").set(auth(owner.token)).send({
    roomId: room.id, checkIn, checkOut, guests: 1,
  });
  expect(created.status).toBe(201);
  const booking = { id: created.body.data.id as number };
  const response = await request(app).post(`/api/bookings/${booking.id}/pay`).set(auth(owner.token));

  expect(response.status).toBe(201);
  return { booking, room, owner, checkIn, checkOut, paymentId: response.body.data.id as number };
}

it.each(['{"broken":', body])("rejects signed invalid JSON or invalid fields: %s", async (payload) => {
  expect((await sendSigned(payload)).status).toBe(400);
});

it("rejects an oversized webhook body", async () => {
  const response = await sendSigned("x".repeat(1024 * 1024 + 1));

  expect(response.status).toBe(413);
  expect(response.body.code).toBe("PAYLOAD_TOO_LARGE");
});

it("returns 404 for an unknown payment", async () => {
  const response = await sendSigned(JSON.stringify({ eventId: "unknown", paymentId: 1, status: "PAID" }));

  expect(response.status).toBe(404);
});

it("confirms and records a payment once when the same event arrives concurrently", async () => {
  const { booking, paymentId } = await pendingPayment();
  const payload = JSON.stringify({ eventId: "paid", paymentId, status: "PAID" });
  const responses = await Promise.all([sendSigned(payload), sendSigned(payload)]);

  expect(responses.map((response) => response.status)).toEqual([200, 200]);
  expect(responses.map((response) => response.body.data.duplicate).sort()).toEqual([false, true]);
  expect(await prisma.paymentWebhookEvent.count({ where: { paymentId } })).toBe(1);
  const saved = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { payment: true } });
  expect(saved.status).toBe("CONFIRMED");
  expect(saved.expiresAt).toBeNull();
  expect(saved.payment?.status).toBe("PAID");

  const conflicting = await sendSigned(JSON.stringify({ eventId: "paid", paymentId, status: "FAILED" }));
  expect(conflicting.status).toBe(409);
});

it("records failure without confirming a booking", async () => {
  const { booking, paymentId } = await pendingPayment();
  const response = await sendSigned(JSON.stringify({ eventId: "failed", paymentId, status: "FAILED" }));

  expect(response.status).toBe(200);
  const saved = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { payment: true } });
  expect(saved.status).toBe("PENDING");
  expect(saved.payment?.status).toBe("FAILED");
});

it("rejects late payment, releases the room, and cancels the expired booking", async () => {
  const { booking, paymentId, room, checkIn, checkOut } = await pendingPayment();
  await prisma.booking.update({ where: { id: booking.id }, data: { expiresAt: new Date(0) } });
  const late = await sendSigned(JSON.stringify({ eventId: "late", paymentId, status: "PAID" }));
  expect(late.status).toBe(409);
  expect(await prisma.paymentWebhookEvent.count()).toBe(0);

  const available = await request(app).get("/api/rooms/available").query({ checkIn, checkOut, guests: 1 });
  expect(available.status).toBe(200);
  expect(available.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: room.id })]));
  expect(await expirePendingBookings(new Date())).toBe(1);
  const saved = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { payment: true } });
  expect(saved.status).toBe("CANCELLED");
  expect(saved.payment?.status).toBe("FAILED");
});

it("serializes an owner cancellation with an incoming payment", async () => {
  const { booking, paymentId, owner } = await pendingPayment();
  const [webhook, cancel] = await Promise.all([
    sendSigned(JSON.stringify({ eventId: "racing", paymentId, status: "PAID" })),
    request(app).patch(`/api/bookings/${booking.id}/cancel`).set(auth(owner.token)),
  ]);

  expect(cancel.status).toBe(200);
  expect([200, 409]).toContain(webhook.status);
  const saved = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { payment: true } });
  expect(saved.status).toBe("CANCELLED");
  expect(saved.payment?.status).toBe(webhook.status === 200 ? "REFUNDED" : "FAILED");
});
