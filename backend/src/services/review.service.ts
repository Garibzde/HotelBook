import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { ConflictError, NotFoundError } from "../lib/errors.js";
import { buildMeta, getPagination } from "../utils/pagination.js";
import type { CreateReviewInput, ListReviewsQuery } from "../schemas/review.schema.js";

const ownReviewSelect = {
  id: true,
  bookingId: true,
  rating: true,
  comment: true,
  createdAt: true,
} as const;

const publicReviewSelect = {
  id: true,
  rating: true,
  comment: true,
  createdAt: true,
  booking: { select: { user: { select: { name: true } } } },
} as const;

function handleReviewWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new ConflictError("This booking has already been reviewed");
  }

  throw error;
}

export async function createReview(userId: number, bookingId: number, input: CreateReviewInput) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: { id: true, status: true, review: { select: { id: true } } },
  });

  if (!booking) {
    throw new NotFoundError("Booking not found");
  }

  if (booking.status !== "COMPLETED") {
    throw new ConflictError("You can only review a completed booking");
  }

  if (booking.review) {
    throw new ConflictError("This booking has already been reviewed");
  }

  return prisma.review
    .create({
      data: { bookingId, rating: input.rating, comment: input.comment },
      select: ownReviewSelect,
    })
    .catch(handleReviewWriteError);
}

export async function listHotelReviews(hotelId: number, query: ListReviewsQuery) {
  const hotel = await prisma.hotel.findFirst({
    where: { id: hotelId, isActive: true },
    select: { id: true },
  });

  if (!hotel) {
    throw new NotFoundError("Hotel not found");
  }

  const where: Prisma.ReviewWhereInput = { booking: { room: { hotelId } } };
  const { skip, take } = getPagination(query.page, query.limit);

  const [rows, total] = await prisma.$transaction([
    prisma.review.findMany({
      where,
      select: publicReviewSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take,
    }),
    prisma.review.count({ where }),
  ]);

  const items = rows.map(({ booking, ...review }) => ({
    ...review,
    author: booking.user.name,
  }));

  return { items, meta: buildMeta(query.page, query.limit, total) };
}