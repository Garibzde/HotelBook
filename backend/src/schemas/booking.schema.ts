import { z } from "zod";
import { dateOnlySchema, paginationQuerySchema } from "./common.schema.js";
import { startOfTodayUtc } from "../utils/dates.js";

const bookingStatuses = ["PENDING", "CONFIRMED", "CANCELLED", "CHECKED_IN", "COMPLETED"] as const;

export const createBookingSchema = z
  .object({
    roomId: z.number().int().positive(),
    checkIn: dateOnlySchema,
    checkOut: dateOnlySchema,
    guests: z.number().int().min(1, "At least 1 guest is required").max(10),
  })
  .refine((data) => data.checkOut > data.checkIn, {
    message: "checkOut must be after checkIn",
    path: ["checkOut"],
  })
  .refine((data) => data.checkIn >= startOfTodayUtc(), {
    message: "checkIn cannot be in the past",
    path: ["checkIn"],
  });

const bookingFilterShape = {
  status: z.enum(bookingStatuses).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  sort: z.enum(["createdAt", "checkIn"]).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
};

const fromBeforeTo = (data: { from?: Date; to?: Date }) =>
  !data.from || !data.to || data.from <= data.to;

const fromBeforeToIssue = { message: "from must not be after to", path: ["to"] };

export const listBookingsQuerySchema = paginationQuerySchema
  .extend(bookingFilterShape)
  .refine(fromBeforeTo, fromBeforeToIssue);

export const adminListBookingsQuerySchema = paginationQuerySchema
  .extend({
    ...bookingFilterShape,
    hotelId: z.coerce.number().int().positive().optional(),
    userId: z.coerce.number().int().positive().optional(),
  })
  .refine(fromBeforeTo, fromBeforeToIssue);

export const bookingStatusUpdateSchema = z.object({
  status: z.enum(["CONFIRMED", "CHECKED_IN", "COMPLETED"]),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
export type AdminListBookingsQuery = z.infer<typeof adminListBookingsQuerySchema>;
export type ManageableBookingStatus = z.infer<typeof bookingStatusUpdateSchema>["status"];