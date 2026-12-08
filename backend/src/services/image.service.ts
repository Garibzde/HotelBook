import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env.js";
import { MAX_IMAGES } from "../config/limits.js";
import { prisma } from "../lib/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../lib/errors.js";
import { canManageHotel } from "../utils/access.js";
import { getManageableRoom } from "./room.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { AuthUser } from "../types/auth.js";

const imageSelect = {
  id: true,
  url: true,
  hotelId: true,
  roomId: true,
  createdAt: true,
} as const;

function detectImageType(buffer: Buffer): "jpg" | "png" | "webp" | null {
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

  if (isJpeg) {
    return "jpg";
  }

  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(pngSignature)) {
    return "png";
  }

  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";

  if (isWebp) {
    return "webp";
  }

  return null;
}

async function removeStoredImage(filename: string) {
  await unlink(path.join(path.resolve(env.UPLOAD_DIR), filename)).catch(() => undefined);
}

async function saveImages(
  files: Express.Multer.File[],
  ownerKey: { hotelId: number } | { roomId: number },
  lockOwner: (tx: Prisma.TransactionClient) => Promise<unknown>,
) {
  const prepared = files.map((file, index) => {
    const extension = detectImageType(file.buffer);

    if (!extension) {
      throw new BadRequestError(`File ${index + 1} is not a valid JPEG, PNG or WebP image`);
    }

    return { buffer: file.buffer, filename: `${randomUUID()}.${extension}` };
  });

  const writtenFilenames: string[] = [];

  try {
    return await prisma.$transaction(async (tx) => {
      await lockOwner(tx);

      const existingCount = await tx.image.count({ where: ownerKey });

      if (existingCount + prepared.length > MAX_IMAGES) {
        throw new ConflictError(
          `Image limit exceeded: at most ${MAX_IMAGES} images are allowed, ${existingCount} already uploaded`,
        );
      }

      const directory = path.resolve(env.UPLOAD_DIR);
      await mkdir(directory, { recursive: true });

      for (const item of prepared) {
        await writeFile(path.join(directory, item.filename), item.buffer);
        writtenFilenames.push(item.filename);
      }

      return tx.image.createManyAndReturn({
        data: prepared.map((item) => ({ url: `/uploads/${item.filename}`, ...ownerKey })),
        select: imageSelect,
      });
    });
  } catch (error) {
    await Promise.all(writtenFilenames.map(removeStoredImage));
    throw error;
  }
}

export async function addHotelImages(user: AuthUser, hotelId: number, files: Express.Multer.File[]) {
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

  return saveImages(files, { hotelId }, (tx) => tx.$queryRaw`SELECT "id" FROM "Hotel" WHERE "id" = ${hotelId} FOR UPDATE`);
}

export async function addRoomImages(user: AuthUser, roomId: number, files: Express.Multer.File[]) {
  await getManageableRoom(user, roomId);

  return saveImages(files, { roomId }, (tx) => tx.$queryRaw`SELECT "id" FROM "Room" WHERE "id" = ${roomId} FOR UPDATE`);
}