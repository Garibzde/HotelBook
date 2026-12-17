import request from "supertest";
import { expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import {
  auth,
  createBookingRecord,
  createHotel,
  createRoom,
  createUser,
  futureDate,
} from "./helpers/factories.js";

it("creates only one mock payment for concurrent requests", async () => {
  const hotel = await createHotel();
  const room = await createRoom(hotel.id);
  const owner = await createUser();

  const booking = await createBookingRecord({
    userId: owner.user.id,
    roomId: room.id,
    checkIn: futureDate(10),
    checkOut: futureDate(12),
    totalPrice: 200,
  });

  const pay = () =>
    request(app).post(`/api/bookings/${booking.id}/pay`).set(auth(owner.token));

  const [first, second] = await Promise.all([pay(), pay()]);

  expect([first.status, second.status].sort()).toEqual([200, 201]);
  expect(first.body.data.id).toBe(second.body.data.id);
  expect(first.body.data.status).toBe("PENDING");
  expect(Number(first.body.data.amount)).toBe(200);
  expect(await prisma.payment.count({ where: { bookingId: booking.id } })).toBe(1);

  const savedBooking = await prisma.booking.findUniqueOrThrow({
    where: { id: booking.id },
  });
  expect(savedBooking.status).toBe("PENDING");
});

it("sets a payment deadline and prevents a manager from bypassing payment", async () => {
  const hotel = await createHotel();
  const room = await createRoom(hotel.id);
  const owner = await createUser();
  const manager = await createUser("MANAGER", { hotelId: hotel.id });

  const response = await request(app).post("/api/bookings").set(auth(owner.token)).send({
    roomId: room.id,
    checkIn: futureDate(10),
    checkOut: futureDate(12),
    guests: 1,
  });

  expect(response.status).toBe(201);
  const { id, expiresAt } = response.body.data;
  expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now());
  const confirm = await request(app).patch(`/api/bookings/${id}/status`).set(auth(manager.token)).send({ status: "CONFIRMED" });
  expect(confirm.status).toBe(409);
  expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe("PENDING");
});

it("hides another user's booking and rejects opening payment after expiry", async () => {
  const hotel = await createHotel();
  const room = await createRoom(hotel.id);
  const owner = await createUser();
  const stranger = await createUser();
  const booking = await createBookingRecord({
    userId: owner.user.id, roomId: room.id, checkIn: futureDate(10), checkOut: futureDate(12),
  });
  await prisma.booking.update({ where: { id: booking.id }, data: { expiresAt: new Date(0) } });

  const endpoint = `/api/bookings/${booking.id}/pay`;
  expect((await request(app).post(endpoint).set(auth(stranger.token))).status).toBe(404);
  expect((await request(app).post(endpoint).set(auth(owner.token))).status).toBe(409);
  expect(await prisma.payment.count({ where: { bookingId: booking.id } })).toBe(0);
});
