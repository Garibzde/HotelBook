import { Router } from "express";
import { listManagerBookings } from "../controllers/booking.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";

const router = Router();

router.use(authenticate, authorize("MANAGER"));

router.get("/bookings", listManagerBookings);

export default router;