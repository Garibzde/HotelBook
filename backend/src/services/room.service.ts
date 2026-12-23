import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { NotFoundError } from "../lib/errors.js";
import { canManageHotel } from "../utils/access.js";
import { buildMeta, getPagination } from "../utils/pagination.js";
import type { AuthUser } from "../types/auth.js";
import type {
  CreateRoomInput,
  ListRoomsQuery,
  UpdateRoomInput,
} from "../schemas/room.schema.js";
import { nightsBetween } from "../utils/dates.js";
import { activeStayBookings } from "./booking-expiry.service.js";
import type { AvailableRoomsQuery } from "../schemas/room.schema.js";

const roomSelect = {
  id: true,
  hotelId: true,
  roomNumber: true,
  name: true,
  type: true,
  pricePerNight: true,
  capacity: true,
  description: true,
  isActive: true,
  createdAt: true,
} as const;

const roomDetailSelect = {
  ...roomSelect,
  images: { select: { id: true, url: true } },
  hotel: { select: { id: true, name: true, city: true } },
} as const;

export async function getManageableRoom(user: AuthUser, id: number) {
  const room = await prisma.room.findUnique({
    where: { id },
    select: { id: true, hotelId: true },
  });

  if (!room || !canManageHotel(user, room.hotelId)) {
    throw new NotFoundError("Room not found");
  }

  return room;
}

export async function listRoomsByHotel(hotelId: number, query: ListRoomsQuery) {
  const { page, limit, type, maxPrice, capacity, sort, order } = query;

  const hotel = await prisma.hotel.findFirst({
    where: { id: hotelId, isActive: true },
    select: { id: true },
  });

  if (!hotel) {
    throw new NotFoundError("Hotel not found");
  }

  const where: Prisma.RoomWhereInput = { hotelId, isActive: true };

  if (type) {
    where.type = type;
  }

  if (maxPrice) {
    where.pricePerNight = { lte: maxPrice };
  }

  if (capacity) {
    where.capacity = { gte: capacity };
  }

  const primaryOrder: Prisma.RoomOrderByWithRelationInput =
    sort === "price"
      ? { pricePerNight: order }
      : sort === "capacity"
        ? { capacity: order }
        : { name: order };

  const { skip, take } = getPagination(page, limit);

  const [items, total] = await prisma.$transaction([
    prisma.room.findMany({
      where,
      select: roomSelect,
      orderBy: [primaryOrder, { id: "asc" }],
      skip,
      take,
    }),
    prisma.room.count({ where }),
  ]);

  return { items, meta: buildMeta(page, limit, total) };
}

export async function getRoom(id: number) {
  const room = await prisma.room.findFirst({
    where: { id, isActive: true, hotel: { isActive: true } },
    select: roomDetailSelect,
  });

  if (!room) {
    throw new NotFoundError("Room not found");
  }

  return room;
}

export async function createRoom(user: AuthUser, hotelId: number, input: CreateRoomInput) {
  if (!canManageHotel(user, hotelId)) {
    throw new NotFoundError("Hotel not found");
  }

  const hotel = await prisma.hotel.findUnique({
    where: { id: hotelId },
    select: { id: true },
  });

  if (!hotel) {
    throw new NotFoundError("Hotel not found");
  }

  return prisma.room.create({
    data: { ...input, hotelId },
    select: roomSelect,
  });
}

export async function updateRoom(user: AuthUser, id: number, input: UpdateRoomInput) {
  await getManageableRoom(user, id);

  return prisma.room.update({
    where: { id },
    data: input,
    select: roomSelect,
  });
}

export async function setRoomStatus(user: AuthUser, id: number, isActive: boolean) {
  await getManageableRoom(user, id);

  return prisma.room.update({
    where: { id },
    data: { isActive },
    select: roomSelect,
  });
}
const availableRoomSelect = {
  ...roomSelect,
  hotel: { select: { id: true, name: true, city: true, stars: true } },
} as const;

export async function listAvailableRooms(query: AvailableRoomsQuery) {
  const { page, limit, checkIn, checkOut, guests, city, hotelId, type, maxPrice, sort, order } = query;

  const hotelWhere: Prisma.HotelWhereInput = { isActive: true };

  if (city) {
    hotelWhere.city = { equals: city, mode: "insensitive" };
  }

  const where: Prisma.RoomWhereInput = {
    isActive: true,
    capacity: { gte: guests },
    hotel: hotelWhere,
    ...(hotelId && { hotelId }),
    bookings: {
      none: {
        ...activeStayBookings(new Date()),
        checkIn: { lt: checkOut },
        checkOut: { gt: checkIn },
      },
    },
  };

  if (type) {
    where.type = type;
  }

  if (maxPrice) {
    where.pricePerNight = { lte: maxPrice };
  }

  const primaryOrder: Prisma.RoomOrderByWithRelationInput =
    sort === "price"
      ? { pricePerNight: order }
      : sort === "capacity"
        ? { capacity: order }
        : { name: order };

  const { skip, take } = getPagination(page, limit);

  const [rooms, total] = await prisma.$transaction([
    prisma.room.findMany({
      where,
      select: availableRoomSelect,
      orderBy: [primaryOrder, { id: "asc" }],
      skip,
      take,
    }),
    prisma.room.count({ where }),
  ]);

  const nights = nightsBetween(checkIn, checkOut);

  const items = rooms.map((room) => ({
    ...room,
    nights,
    totalPrice: room.pricePerNight.mul(nights).toFixed(2),
  }));

  return { items, meta: buildMeta(page, limit, total) };
}
