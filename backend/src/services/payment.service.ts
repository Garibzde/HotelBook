import { prisma } from "../lib/prisma.js";
import { ConflictError, NotFoundError } from "../lib/errors.js";
import type { PaymentWebhookInput } from "../schemas/payment-webhook.schema.js";
import { paymentDeadline } from "./booking-expiry.service.js";
import { queueBookingConfirmation } from "./booking-email.service.js";

export async function startPayment(userId: number, bookingId: number) {
  return prisma.$transaction(async (tx) => {
    const [lockedBooking] = await tx.$queryRaw<{ id: number }[]>`
      SELECT "id"
      FROM "Booking"
      WHERE "id" = ${bookingId} AND "userId" = ${userId}
      FOR UPDATE
    `;

    if (!lockedBooking) {
      throw new NotFoundError("Booking not found");
    }

    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: lockedBooking.id, userId },
      select: {
        status: true,
        totalPrice: true,
        expiresAt: true,
        payment: true,
      },
    });

    if (booking.status !== "PENDING") {
      throw new ConflictError("Only pending bookings can be paid");
    }

    const now = new Date();
    if (booking.expiresAt && booking.expiresAt <= now) {
      throw new ConflictError("The payment window has expired");
    }

    if (booking.payment?.status === "PENDING" && booking.payment.provider === "mock") {
      if (!booking.expiresAt) {
        await tx.booking.update({ where: { id: bookingId }, data: { expiresAt: paymentDeadline(now) } });
      }
      return { payment: booking.payment, created: false };
    }

    if (booking.payment) {
      throw new ConflictError("This booking already has a payment");
    }

    if (!booking.expiresAt) {
      await tx.booking.update({ where: { id: bookingId }, data: { expiresAt: paymentDeadline(now) } });
    }

    const payment = await tx.payment.create({
      data: {
        bookingId,
        amount: booking.totalPrice,
        provider: "mock",
        status: "PENDING",
      },
    });

    return { payment, created: true };
  });
}

export async function applyPaymentWebhook(input: PaymentWebhookInput) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: input.paymentId, provider: "mock" },
      select: { bookingId: true, booking: { select: { roomId: true } } },
    });
    if (!payment) {
      throw new NotFoundError("Payment not found");
    }

    // Use the same room lock as booking creation before checking the payment deadline.
    await tx.$queryRaw`
      SELECT "id" FROM "Room" WHERE "id" = ${payment.booking.roomId} FOR UPDATE
    `;
    await tx.$queryRaw`
      SELECT "id" FROM "Booking" WHERE "id" = ${payment.bookingId} FOR UPDATE
    `;

    const { count } = await tx.paymentWebhookEvent.createMany({
      data: { eventId: input.eventId, paymentId: input.paymentId, status: input.status },
      skipDuplicates: true,
    });

    if (count === 0) {
      const previous = await tx.paymentWebhookEvent.findUniqueOrThrow({ where: { eventId: input.eventId } });
      if (previous.paymentId !== input.paymentId || previous.status !== input.status) {
        throw new ConflictError("Webhook event ID was already used with a different payload");
      }
      return { eventId: input.eventId, duplicate: true };
    }

    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: payment.bookingId },
      select: { status: true, expiresAt: true, payment: { select: { status: true } } },
    });

    if (booking.status !== "PENDING" || booking.payment?.status !== "PENDING") {
      throw new ConflictError("The payment or booking is no longer pending");
    }
    if (booking.expiresAt && booking.expiresAt <= new Date()) {
      throw new ConflictError("The payment window has expired");
    }

    await tx.payment.update({ where: { id: input.paymentId }, data: { status: input.status } });
    if (input.status === "PAID") {
      await tx.booking.update({
        where: { id: payment.bookingId },
        data: { status: "CONFIRMED", expiresAt: null },
      });
      await queueBookingConfirmation(tx, payment.bookingId);
    }

    return { eventId: input.eventId, duplicate: false };
  });
}
