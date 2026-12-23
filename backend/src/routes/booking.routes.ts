import { Router } from "express";
import {
  cancelBooking,
  createBooking,
  getBooking,
  listAllBookings,
  listMyBookings,
  payBookingWithCard,
  updateBookingStatus,
  startBookingPayment,
} from "../controllers/booking.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { createReview } from "../controllers/review.controller.js";

const router = Router();

router.post("/", authenticate, authorize("USER"), createBooking);
router.get("/", authenticate, authorize("ADMIN"), listAllBookings);
router.get("/my", authenticate, authorize("USER"), listMyBookings);
router.get("/:id", authenticate, getBooking);
router.patch("/:id/cancel", authenticate, authorize("USER"), cancelBooking);
router.patch("/:id/status", authenticate, authorize("MANAGER", "ADMIN"), updateBookingStatus);
router.post("/:id/review", authenticate, authorize("USER"), createReview);
router.post("/:id/pay", authenticate, authorize("USER"), startBookingPayment);
router.post("/:id/pay/card", authenticate, authorize("USER"), payBookingWithCard);

export default router;