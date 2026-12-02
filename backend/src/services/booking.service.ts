import { prisma } from "../lib/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../lib/errors.js";
import { nightsBetween } from "../utils/dates.js";
import type { CreateBookingInput } from "../schemas/booking.schema.js";

const bookingSelect = {
  id: true,
  roomId: true,
  checkIn: true,
  checkOut: true,
  guests: true,
  totalPrice: true,
  status: true,
  createdAt: true,
  room: {
    select: {
      id: true,
      roomNumber: true,
      name: true,
      type: true,
      hotel: { select: { id: true, name: true, city: true } },
    },
  },
} as const;

export async function createBooking(userId: number, input: CreateBookingInput) {
  const { roomId, checkIn, checkOut, guests } = input;

  return prisma.$transaction(async (tx) => {
    
    await tx.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM "Room" WHERE "id" = ${roomId} FOR UPDATE
    `;


    const room = await tx.room.findFirst({
      where: { id: roomId, isActive: true, hotel: { isActive: true } },
      select: { id: true, capacity: true, pricePerNight: true },
    });

    if (!room) {
      throw new NotFoundError("Room not found");
    }

    
    if (guests > room.capacity) {
      throw new BadRequestError("Number of guests exceeds the room capacity");
    }


    const overlapping = await tx.booking.findFirst({
      where: {
        roomId,
        status: { not: "CANCELLED" },
        checkIn: { lt: checkOut },
        checkOut: { gt: checkIn },
      },
      select: { id: true },
    });

    if (overlapping) {
      throw new ConflictError("Room is not available for the selected dates");
    }

   
    const nights = nightsBetween(checkIn, checkOut);
    const totalPrice = room.pricePerNight.mul(nights);

    return tx.booking.create({
      data: { userId, roomId, checkIn, checkOut, guests, totalPrice },
      select: bookingSelect,
    });
  });
}