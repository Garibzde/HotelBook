import type { Request, Response } from "express";
import { sendSuccess } from "../utils/response.js";
import { validate } from "../utils/validate.js";
import { idParamSchema } from "../schemas/common.schema.js";
import {
  adminListBookingsQuerySchema,
  bookingStatusUpdateSchema,
  createBookingSchema,
  listBookingsQuerySchema,
} from "../schemas/booking.schema.js";
import { cardPaymentSchema } from "../schemas/card-payment.schema.js";
import * as bookingService from "../services/booking.service.js";
import * as paymentService from "../services/payment.service.js";

export async function createBooking(req: Request, res: Response) {
  const input = validate(createBookingSchema, req.body);
  const booking = await bookingService.createBooking(req.user!.sub, input);
  sendSuccess(res, booking, "Booking created", 201);
}

export async function listMyBookings(req: Request, res: Response) {
  const query = validate(listBookingsQuerySchema, req.query);
  const { items, meta } = await bookingService.listMyBookings(req.user!.sub, query);
  sendSuccess(res, items, "OK", 200, meta);
}

export async function listManagerBookings(req: Request, res: Response) {
  const query = validate(listBookingsQuerySchema, req.query);
  const { items, meta } = await bookingService.listManagerBookings(req.user!, query);
  sendSuccess(res, items, "OK", 200, meta);
}

export async function listAllBookings(req: Request, res: Response) {
  const query = validate(adminListBookingsQuerySchema, req.query);
  const { items, meta } = await bookingService.listAllBookings(query);
  sendSuccess(res, items, "OK", 200, meta);
}

export async function getBooking(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const booking = await bookingService.getBooking(req.user!, id);
  sendSuccess(res, booking);
}

export async function cancelBooking(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const booking = await bookingService.cancelBooking(req.user!.sub, id);
  sendSuccess(res, booking, "Booking cancelled");
}

export async function updateBookingStatus(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const { status } = validate(bookingStatusUpdateSchema, req.body);
  const booking = await bookingService.updateBookingStatus(req.user!, id, status);
  sendSuccess(res, booking, `Booking status changed to ${status}`);
}

export async function payBookingWithCard(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const card = validate(cardPaymentSchema, req.body);
  const payment = await paymentService.payWithTestCard(req.user!.sub, id, card);
  sendSuccess(res, payment, "Payment successful");
}

export async function startBookingPayment(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const { payment, created } = await paymentService.startPayment(req.user!.sub, id);

  sendSuccess(
    res,
    payment,
    created ? "Payment started" : "Payment already pending",
    created ? 201 : 200,
  );
}