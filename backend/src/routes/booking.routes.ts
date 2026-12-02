import { Router } from "express";
import { createBooking } from "../controllers/booking.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";

const router = Router();

router.post("/", authenticate, authorize("USER"), createBooking);

export default router;