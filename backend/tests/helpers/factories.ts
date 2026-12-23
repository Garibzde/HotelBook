import { prisma } from "../../src/lib/prisma.js";
import { signToken } from "../../src/utils/jwt.js";
import { hashPassword } from "../../src/utils/password.js";
import type { BookingStatus, Role, RoomType } from "../../src/generated/prisma/client.js";

let counter = 0;
const nextId = () => ++counter;

export function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export function futureDate(daysFromToday: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
}

export async function createHotel(
  overrides: Partial<{ name: string; city: string; stars: number; isActive: boolean }> = {},
) {
  return prisma.hotel.create({
    data: {
      name: `Test Hotel ${nextId()}`,
      city: "Baku",
      address: "Test Street 1",
      stars: 4,
      ...overrides,
    },
  });
}

export async function createRoom(
  hotelId: number,
  overrides: Partial<{
    roomNumber: string;
    name: string;
    type: RoomType;
    pricePerNight: number;
    capacity: number;
    isActive: boolean;
  }> = {},
) {
  return prisma.room.create({
    data: {
      hotelId,
      roomNumber: `R${nextId()}`,
      name: "Test Room",
      type: "DOUBLE",
      pricePerNight: 100,
      capacity: 2,
      ...overrides,
    },
  });
}

export async function createUser(
  role: Role = "USER",
  options: { hotelId?: number; password?: string; email?: string; name?: string } = {},
) {
  const id = nextId();

  const user = await prisma.user.create({
    data: {
      name: options.name ?? `Test User ${id}`,
      email: options.email ?? `user${id}@test.local`,
      passwordHash: options.password ? await hashPassword(options.password) : "not-a-real-hash",
      role,
      managedHotelId: role === "MANAGER" ? (options.hotelId ?? null) : null,
    },
  });

  return { user, token: signToken(user.id, user.passwordHash) };
}

export async function createBookingRecord(data: {
  userId: number;
  roomId: number;
  checkIn: string;
  checkOut: string;
  status?: BookingStatus;
  guests?: number;
  totalPrice?: number;
}) {
  return prisma.booking.create({
    data: {
      userId: data.userId,
      roomId: data.roomId,
      checkIn: new Date(data.checkIn),
      checkOut: new Date(data.checkOut),
      guests: data.guests ?? 1,
      totalPrice: data.totalPrice ?? 100,
      status: data.status ?? "PENDING",
    },
  });
}