import { prisma } from "../lib/prisma.js";
import { ConflictError, NotFoundError } from "../lib/errors.js";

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

    if (booking.expiresAt && booking.expiresAt.getTime() <= Date.now()) {
      throw new ConflictError("The payment window has expired");
    }

    if (booking.payment?.status === "PENDING") {
      return { payment: booking.payment, created: false };
    }

    if (booking.payment) {
      throw new ConflictError("This booking already has a payment");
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