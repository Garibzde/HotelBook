import type { Request, Response } from "express";
import { sendSuccess } from "../utils/response.js";
import { validate } from "../utils/validate.js";
import { createBookingSchema } from "../schemas/booking.schema.js";
import * as bookingService from "../services/booking.service.js";

export async function createBooking(req: Request, res: Response) {
  const input = validate(createBookingSchema, req.body);
  const booking = await bookingService.createBooking(req.user!.sub, input);
  sendSuccess(res, booking, "Booking created", 201);
}