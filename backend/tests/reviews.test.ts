import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import type { BookingStatus } from "../src/generated/prisma/client.js";
import {
  auth,
  createBookingRecord,
  createHotel,
  createRoom,
  createUser,
  futureDate,
} from "./helpers/factories.js";

async function setupBooking(status: BookingStatus = "COMPLETED") {
  const hotel = await createHotel();
  const room = await createRoom(hotel.id);
  const guest = await createUser("USER", { name: "Aziz Guest" });
  const booking = await createBookingRecord({
    userId: guest.user.id,
    roomId: room.id,
    checkIn: futureDate(10),
    checkOut: futureDate(12),
    status,
  });

  return { hotel, room, guest, booking };
}

const postReview = (bookingId: number, token: string | null, body: object) => {
  const req = request(app).post(`/api/bookings/${bookingId}/review`);
  return (token ? req.set(auth(token)) : req).send(body);
};

describe("POST /api/bookings/:id/review", () => {
  it.each(["PENDING", "CONFIRMED", "CHECKED_IN", "CANCELLED"] as const)(
    "rejects a review for a %s booking with 409 (rule 10)",
    async (status) => {
      const { guest, booking } = await setupBooking(status);

      const res = await postReview(booking.id, guest.token, { rating: 5 });

      expect(res.status).toBe(409);
      expect(await prisma.review.count()).toBe(0);
    },
  );

  it("lets the owner review a COMPLETED booking (rule 10)", async () => {
    const { guest, booking } = await setupBooking();

    const res = await postReview(booking.id, guest.token, { rating: 5, comment: "Wonderful stay" });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ bookingId: booking.id, rating: 5, comment: "Wonderful stay" });
    expect(await prisma.review.count({ where: { bookingId: booking.id } })).toBe(1);
  });

  it("returns the review with the guest's own bookings", async () => {
    const { guest, booking } = await setupBooking();
    const mine = () => request(app).get("/api/bookings/my").set(auth(guest.token));

    expect((await mine()).body.data[0].review).toBeNull();
    await postReview(booking.id, guest.token, { rating: 4, comment: "Quiet room" });
    expect((await mine()).body.data[0].review).toEqual({ rating: 4, comment: "Quiet room" });
  });

  it("allows only one review per booking (rule 10)", async () => {
    const { guest, booking } = await setupBooking();

    const first = await postReview(booking.id, guest.token, { rating: 5 });
    const second = await postReview(booking.id, guest.token, { rating: 1 });

    expect([first.status, second.status]).toEqual([201, 409]);
    expect(await prisma.review.count()).toBe(1);
  });

  it("still allows only one review when five requests arrive at the same time (rule 10)", async () => {
    const { guest, booking } = await setupBooking();

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => postReview(booking.id, guest.token, { rating: 4 })),
    );

    const statuses = responses.map((res) => res.status);

    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(4);
    expect(await prisma.review.count()).toBe(1);
  });

  it("is only for the booking's owner: others get 404, managers and admins 403, anonymous 401", async () => {
    const { hotel, booking } = await setupBooking();
    const stranger = await createUser("USER");
    const manager = await createUser("MANAGER", { hotelId: hotel.id });
    const admin = await createUser("ADMIN");

    const statuses = [
      (await postReview(booking.id, stranger.token, { rating: 5 })).status,
      (await postReview(booking.id, manager.token, { rating: 5 })).status,
      (await postReview(booking.id, admin.token, { rating: 5 })).status,
      (await postReview(booking.id, null, { rating: 5 })).status,
      (await postReview(999999, stranger.token, { rating: 5 })).status,
    ];

    expect(statuses).toEqual([404, 403, 403, 401, 404]);
    expect(await prisma.review.count()).toBe(0);
  });

  it.each<[string, object]>([
    ["rating 0", { rating: 0 }],
    ["rating 6", { rating: 6 }],
    ["rating 3.5", { rating: 3.5 }],
    ["a missing rating", { comment: "No rating" }],
  ])("rejects %s with 400", async (_label, body) => {
    const { guest, booking } = await setupBooking();

    const res = await postReview(booking.id, guest.token, body);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });
});

describe("GET /api/hotels/:id/reviews", () => {
  it("shows only the author's name, newest first, with pagination", async () => {
    const { hotel, room, booking } = await setupBooking();
    const secondGuest = await createUser("USER", { name: "Leyla Guest" });
    const secondBooking = await createBookingRecord({
      userId: secondGuest.user.id,
      roomId: room.id,
      checkIn: futureDate(20),
      checkOut: futureDate(22),
      status: "COMPLETED",
    });
    await prisma.review.create({
      data: { bookingId: booking.id, rating: 5, comment: "Older", createdAt: new Date("2026-01-01") },
    });
    await prisma.review.create({
      data: { bookingId: secondBooking.id, rating: 4, comment: "Newer", createdAt: new Date("2026-02-01") },
    });

    const res = await request(app).get(`/api/hotels/${hotel.id}/reviews`);
    const secondPage = await request(app).get(`/api/hotels/${hotel.id}/reviews?limit=1&page=2`);

    expect(res.status).toBe(200);
    expect(res.body.data[0]).toEqual({
      id: expect.any(Number),
      rating: 4,
      comment: "Newer",
      createdAt: expect.any(String),
      author: "Leyla Guest",
    });
    expect(res.body.data[1].author).toBe("Aziz Guest");
    expect(secondPage.body.data).toHaveLength(1);
    expect(secondPage.body.data[0].comment).toBe("Older");
    expect(secondPage.body.meta.total).toBe(2);
  });

  it("returns 404 for an unknown or inactive hotel (rule 4)", async () => {
    const inactive = await createHotel({ isActive: false });

    const unknown = await request(app).get("/api/hotels/999999/reviews");
    const hidden = await request(app).get(`/api/hotels/${inactive.id}/reviews`);

    expect([unknown.status, hidden.status]).toEqual([404, 404]);
  });
});

describe("hotel average rating", () => {
  it("is null without reviews and averages the ratings otherwise", async () => {
    const { hotel, room, booking } = await setupBooking();
    const before = await request(app).get(`/api/hotels/${hotel.id}`);

    const secondGuest = await createUser("USER");
    const secondBooking = await createBookingRecord({
      userId: secondGuest.user.id,
      roomId: room.id,
      checkIn: futureDate(20),
      checkOut: futureDate(22),
      status: "COMPLETED",
    });
    await prisma.review.create({ data: { bookingId: booking.id, rating: 5 } });
    await prisma.review.create({ data: { bookingId: secondBooking.id, rating: 4 } });
    const after = await request(app).get(`/api/hotels/${hotel.id}`);

    expect(before.body.data).toMatchObject({ averageRating: null, reviewCount: 0 });
    expect(after.body.data).toMatchObject({ averageRating: 4.5, reviewCount: 2 });
  });
});