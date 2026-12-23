import type { Prisma } from "../generated/prisma/client.js";
import { activeStayBookings, paymentDeadline } from "./booking-expiry.service.js";
import { prisma } from "../lib/prisma.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../lib/errors.js";
import { canManageHotel } from "../utils/access.js";
import { nightsBetween, startOfTodayUtc } from "../utils/dates.js";
import { buildMeta, getPagination } from "../utils/pagination.js";
import type { AuthUser } from "../types/auth.js";
import { queueBookingConfirmation } from "./booking-email.service.js";
import type {
  AdminListBookingsQuery,
  CreateBookingInput,
  ListBookingsQuery,
  ManageableBookingStatus,
} from "../schemas/booking.schema.js";

const bookingSelect = {
  id: true,
  userId: true,
  roomId: true,
  checkIn: true,
  checkOut: true,
  guests: true,
  totalPrice: true,
  status: true,
  expiresAt: true,
  createdAt: true,
  room: {
    select: {
      id: true,
      hotelId: true,
      roomNumber: true,
      name: true,
      type: true,
      hotel: { select: { id: true, name: true, city: true } },
    },
  },
  review: { select: { rating: true, comment: true } },
} as const;

const bookingWithGuestSelect = {
  ...bookingSelect,
  user: { select: { id: true, name: true, email: true } },
} as const;

const REQUIRED_CURRENT_STATUS = {
  CONFIRMED: "PENDING",
  CHECKED_IN: "CONFIRMED",
  COMPLETED: "CHECKED_IN",
} as const;

function buildFilters(query: ListBookingsQuery): Prisma.BookingWhereInput {
  const where: Prisma.BookingWhereInput = {};

  if (query.status) {
    where.status = query.status;
  }

  const checkInFilter: Prisma.DateTimeFilter = {};

  if (query.from) {
    checkInFilter.gte = query.from;
  }

  if (query.to) {
    checkInFilter.lte = query.to;
  }

  if (query.from || query.to) {
    where.checkIn = checkInFilter;
  }

  return where;
}

function buildOrderBy(
  sort: ListBookingsQuery["sort"],
  order: ListBookingsQuery["order"],
): Prisma.BookingOrderByWithRelationInput[] {
  const primary: Prisma.BookingOrderByWithRelationInput =
    sort === "checkIn" ? { checkIn: order } : { createdAt: order };

  return [primary, { id: "desc" }];
}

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

    const now = new Date();
    const overlapping = await tx.booking.findFirst({
      where: {
        roomId,
        ...activeStayBookings(now),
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

    if (totalPrice.gt("99999999.99")) {
      throw new BadRequestError("Total booking price exceeds the allowed limit");
    }

    return tx.booking.create({
      data: { userId, roomId, checkIn, checkOut, guests, totalPrice, expiresAt: paymentDeadline(now) },
      select: bookingSelect,
    });
  });
}

export async function listMyBookings(userId: number, query: ListBookingsQuery) {
  const where: Prisma.BookingWhereInput = { ...buildFilters(query), userId };
  const { skip, take } = getPagination(query.page, query.limit);

  const [items, total] = await prisma.$transaction([
    prisma.booking.findMany({
      where,
      select: bookingSelect,
      orderBy: buildOrderBy(query.sort, query.order),
      skip,
      take,
    }),
    prisma.booking.count({ where }),
  ]);

  return { items, meta: buildMeta(query.page, query.limit, total) };
}

export async function listManagerBookings(user: AuthUser, query: ListBookingsQuery) {
  if (user.managedHotelId === null) {
    throw new ForbiddenError("No hotel is assigned to this manager");
  }

  const where: Prisma.BookingWhereInput = {
    ...buildFilters(query),
    room: { hotelId: user.managedHotelId },
  };
  const { skip, take } = getPagination(query.page, query.limit);

  const [items, total] = await prisma.$transaction([
    prisma.booking.findMany({
      where,
      select: bookingWithGuestSelect,
      orderBy: buildOrderBy(query.sort, query.order),
      skip,
      take,
    }),
    prisma.booking.count({ where }),
  ]);

  return { items, meta: buildMeta(query.page, query.limit, total) };
}

export async function listAllBookings(query: AdminListBookingsQuery) {
  const where: Prisma.BookingWhereInput = buildFilters(query);

  if (query.userId) {
    where.userId = query.userId;
  }

  if (query.hotelId) {
    where.room = { hotelId: query.hotelId };
  }

  const { skip, take } = getPagination(query.page, query.limit);

  const [items, total] = await prisma.$transaction([
    prisma.booking.findMany({
      where,
      select: bookingWithGuestSelect,
      orderBy: buildOrderBy(query.sort, query.order),
      skip,
      take,
    }),
    prisma.booking.count({ where }),
  ]);

  return { items, meta: buildMeta(query.page, query.limit, total) };
}

export async function getBooking(user: AuthUser, id: number) {
  const booking = await prisma.booking.findUnique({
    where: { id },
    select: bookingWithGuestSelect,
  });

  const isOwner = booking?.userId === user.sub;

  if (!booking || (!isOwner && !canManageHotel(user, booking.room.hotelId))) {
    throw new NotFoundError("Booking not found");
  }

  return booking;
}

export async function cancelBooking(userId: number, id: number) {
  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM "Booking" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE
    `;
    if (!locked) {
      throw new NotFoundError("Booking not found");
    }

    const booking = await tx.booking.findUniqueOrThrow({
      where: { id },
      select: { status: true, checkIn: true },
    });

    if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") {
      throw new ConflictError("Only pending or confirmed bookings can be cancelled");
    }

    if (booking.checkIn <= startOfTodayUtc()) {
      throw new ConflictError("A booking can only be cancelled before the check-in date");
    }

    const payment = await tx.payment.findUnique({ where: { bookingId: id } });
    if (payment?.provider === "mock" && (payment.status === "PENDING" || payment.status === "PAID")) {
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: payment.status === "PAID" ? "REFUNDED" : "FAILED" },
      });
    }

    return tx.booking.update({
      where: { id, userId },
      data: { status: "CANCELLED" },
      select: bookingSelect,
    });
  });
}

export async function updateBookingStatus(
  user: AuthUser,
  id: number,
  status: ManageableBookingStatus,
) {
  const booking = await prisma.booking.findUnique({
    where: { id },
    select: { id: true, status: true, room: { select: { hotelId: true } } },
  });

  if (!booking || !canManageHotel(user, booking.room.hotelId)) {
    throw new NotFoundError("Booking not found");
  }

  const requiredStatus = REQUIRED_CURRENT_STATUS[status];

  if (booking.status !== requiredStatus) {
    throw new ConflictError(`Cannot change booking status from ${booking.status} to ${status}`);
  }

  return prisma.$transaction(async (tx) => {
    const result = await tx.booking.updateMany({
      where: {
        id,
        status: requiredStatus,
        ...(status === "CONFIRMED" && { expiresAt: null, payment: { is: null } }),
      },
      data: { status },
    });

    if (result.count === 0) {
      throw new ConflictError(
        status === "CONFIRMED" ? "This booking must be confirmed by payment" : "Booking status has changed, please try again",
      );
    }

    if (status === "CONFIRMED") await queueBookingConfirmation(tx, id);
    return tx.booking.findUniqueOrThrow({ where: { id }, select: bookingWithGuestSelect });
  });
}
