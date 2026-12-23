import { z } from "zod";
import { dateOnlySchema ,paginationQuerySchema } from "./common.schema.js";
import { startOfTodayUtc } from "../utils/dates.js";

const roomTypes = ["SINGLE", "DOUBLE", "TWIN", "SUITE", "FAMILY"] as const;

export const hotelIdParamSchema = z.object({
  hotelId: z.coerce.number().int().positive(),
});

export const createRoomSchema = z.object({
  roomNumber: z.string().trim().min(1, "Room number is required").max(10),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  type: z.enum(roomTypes),
  pricePerNight: z
    .number()
    .positive("Price must be greater than 0")
    .max(100000)
    .refine((value) => Number(value.toFixed(2)) === value, {
      message: "Price can have at most 2 decimal places",
    }),
  capacity: z.number().int().min(1, "Capacity must be at least 1").max(10),
  description: z.string().trim().max(1000).optional(),
});

export const updateRoomSchema = createRoomSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field is required",
  });

export const roomStatusSchema = z.object({
  isActive: z.boolean(),
});

export const listRoomsQuerySchema = paginationQuerySchema.extend({
  type: z.enum(roomTypes).optional(),
  maxPrice: z.coerce.number().positive().optional(),
  capacity: z.coerce.number().int().min(1).optional(),
  sort: z.enum(["price", "capacity", "name"]).default("price"),
  order: z.enum(["asc", "desc"]).default("asc"),
});
export const availableRoomsQuerySchema = paginationQuerySchema
  .extend({
    checkIn: dateOnlySchema,
    checkOut: dateOnlySchema,
    guests: z.coerce.number().int().min(1).max(10),
    city: z.string().trim().min(1).optional(),
    hotelId: z.coerce.number().int().positive().max(2_147_483_647).optional(),
    type: z.enum(roomTypes).optional(),
    maxPrice: z.coerce.number().positive().optional(),
    sort: z.enum(["price", "capacity", "name"]).default("price"),
    order: z.enum(["asc", "desc"]).default("asc"),
  })
  .refine((data) => data.checkOut > data.checkIn, {
    message: "checkOut must be after checkIn",
    path: ["checkOut"],
  })
  .refine((data) => data.checkIn >= startOfTodayUtc(), {
    message: "checkIn cannot be in the past",
    path: ["checkIn"],
  });

  
  export type CreateRoomInput = z.infer<typeof createRoomSchema>;
  export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
  export type ListRoomsQuery = z.infer<typeof listRoomsQuerySchema>;
  export type AvailableRoomsQuery = z.infer<typeof availableRoomsQuerySchema>;