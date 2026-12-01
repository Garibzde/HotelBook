import { prisma } from "../lib/prisma.js";
import { ConflictError, NotFoundError } from "../lib/errors.js";
import { hashPassword } from "../utils/password.js";
import { publicUserSelect } from "./auth.service.js";
import type { CreateManagerInput } from "../schemas/admin.schema.js";

export async function createManager(input: CreateManagerInput) {
  const hotel = await prisma.hotel.findUnique({
    where: { id: input.hotelId },
    select: { id: true },
  });

  if (!hotel) {
    throw new NotFoundError("Hotel not found");
  }

  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new ConflictError("Email is already registered");
  }

  const passwordHash = await hashPassword(input.password);

  return prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      role: "MANAGER",
      managedHotelId: input.hotelId,
    },
    select: publicUserSelect,
  });
}