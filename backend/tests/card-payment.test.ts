import request from "supertest";
import { expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { deliverNextBookingConfirmation, type BookingEmailMessage } from "../src/services/booking-email.service.js";
import { auth, createHotel, createRoom, createUser, futureDate } from "./helpers/factories.js";

const card = { cardNumber: "4242 4242 4242 4242", cardHolder: "Test Guest", expiry: "12/99", cvc: "123" };

async function setup() {
  const hotel = await createHotel();
  const room = await createRoom(hotel.id, { pricePerNight: 120 });
  const owner = await createUser("USER", { email: "card-guest@example.test" });
  const created = await request(app).post("/api/bookings").set(auth(owner.token)).send({
    roomId: room.id, checkIn: futureDate(10), checkOut: futureDate(12), guests: 1,
  });
  expect(created.status).toBe(201);
  const bookingId = created.body.data.id as number;
  const pay = (body: object = card, token = owner.token) =>
    request(app).post(`/api/bookings/${bookingId}/pay/card`).set(auth(token)).send(body);
  const saved = () => prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { payment: true } });
  return { bookingId, pay, saved };
}

it("pays with a test card, confirms the booking and emails the QR code to its owner", async () => {
  const { bookingId, pay, saved } = await setup();

  const response = await pay();
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ bookingId, status: "PAID", confirmationEmailQueued: true });
  expect(Number(response.body.data.amount)).toBe(240);
  expect(JSON.stringify(response.body)).not.toContain("4242");

  const booking = await saved();
  expect(booking.status).toBe("CONFIRMED");
  expect(booking.expiresAt).toBeNull();
  expect(booking.payment?.status).toBe("PAID");

  const send = vi.fn(async (_message: BookingEmailMessage) => {});
  await deliverNextBookingConfirmation(send);
  expect(send).toHaveBeenCalledTimes(1);
  const message = send.mock.calls[0]![0];
  expect(message.to).toBe("card-guest@example.test");
  expect(message.text).toContain(booking.bookingCode);
  expect(message.attachments[0]!.contentType).toBe("image/png");

  expect((await pay()).status).toBe(409);
});

it("confirms once and queues one email when the card form is submitted twice", async () => {
  const { bookingId, pay, saved } = await setup();
  const statuses = (await Promise.all([pay(), pay()])).map(({ status }) => status);

  expect(statuses).toContain(200);
  expect(statuses.every((status) => status === 200 || status === 409)).toBe(true);
  expect((await saved()).status).toBe("CONFIRMED");
  expect(await prisma.paymentWebhookEvent.count()).toBe(1);
  expect(await prisma.bookingConfirmationEmail.count({ where: { bookingId } })).toBe(1);
});

it("leaves the booking pending after a declined card and accepts another card", async () => {
  const { pay, saved } = await setup();

  const declined = await pay({ ...card, cardNumber: "4000 0000 0000 0002" });
  expect(declined.status).toBe(400);
  expect(declined.body.message).toBe("Card was declined");
  expect((await saved()).status).toBe("PENDING");
  expect(await prisma.bookingConfirmationEmail.count()).toBe(0);

  expect((await pay()).status).toBe(200);
  expect((await saved()).status).toBe("CONFIRMED");
});

it.each([
  ["a number that is not a test card", { cardNumber: "4111 1111 1111 1111" }],
  ["an expired card", { expiry: "01/20" }],
  ["an invalid month", { expiry: "13/99" }],
  ["an invalid CVC", { cvc: "12" }],
  ["a missing holder", { cardHolder: " " }],
  ["an amount chosen by the client", { amount: 1 }],
])("rejects %s without starting a payment", async (_name, change) => {
  const { pay, saved } = await setup();
  expect((await pay({ ...card, ...change })).status).toBe(400);
  expect(await saved()).toMatchObject({ status: "PENDING", payment: null });
});

it("hides another user's booking and rejects a card after the payment window", async () => {
  const { bookingId, pay, saved } = await setup();
  const stranger = await createUser();
  expect((await pay(card, stranger.token)).status).toBe(404);

  await prisma.booking.update({ where: { id: bookingId }, data: { expiresAt: new Date(0) } });
  expect((await pay()).status).toBe(409);
  expect(await saved()).toMatchObject({ status: "PENDING", payment: null });
});
