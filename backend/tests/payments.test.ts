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