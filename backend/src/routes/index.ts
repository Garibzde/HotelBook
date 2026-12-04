import { Router } from "express";
import authRoutes from "./auth.routes.js";
import hotelRoutes from "./hotel.routes.js";
import roomRoutes from "./room.routes.js";
import adminRoutes from "./admin.routes.js";
import bookingRoutes from "./booking.routes.js";
import managerRoutes from "./manager.routes.js";

const router = Router();

router.use("/auth", authRoutes);
router.use("/hotels", hotelRoutes);
router.use("/rooms", roomRoutes);
router.use("/admin", adminRoutes);
router.use("/bookings", bookingRoutes);
router.use("/manager", managerRoutes);


export default router;