import { z } from "zod";
import { dateOnlySchema } from "./common.schema.js";
import { startOfTodayUtc } from "../utils/dates.js";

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

export type CreateBookingInput = z.infer<typeof createBookingSchema>;