import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";

export function paymentDeadline(now: Date): Date {
  return new Date(now.getTime() + env.PAYMENT_WINDOW_MINUTES * 60_000);
}

export async function expirePendingBookings(now: Date) {
  return prisma.$transaction(async (tx) => {
    const expired = await tx.booking.updateManyAndReturn({
      where: { status: "PENDING", expiresAt: { lte: now } },
      data: { status: "CANCELLED" },
      select: { id: true },
    });

    if (expired.length > 0) {
      await tx.payment.updateMany({
        where: { bookingId: { in: expired.map(({ id }) => id) }, status: "PENDING" },
        data: { status: "FAILED" },
      });
    }

    return expired.length;
  });
}

export function activeStayBookings(now: Date): Prisma.BookingWhereInput {
  return {
    OR: [
      { status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] } },
      { status: "PENDING", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    ],
  };
}
