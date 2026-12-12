import { Router } from "express";
import {
  createHotel,
  getHotel,
  listHotels,
  setHotelStatus,
  updateHotel,
} from "../controllers/hotel.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { createRoom, listRoomsByHotel } from "../controllers/room.controller.js";
import { listHotelReviews } from "../controllers/review.controller.js";
import { uploadHotelImages } from "../controllers/image.controller.js";
import { uploadImages } from "../middleware/upload.js";
import { uploadLimiter } from "../middleware/rateLimit.js";

const router = Router();

router.get("/", listHotels);
router.get("/:id", getHotel);
router.post("/", authenticate, authorize("ADMIN"), createHotel);
router.put("/:id", authenticate, authorize("ADMIN", "MANAGER"), updateHotel);
router.patch("/:id/status", authenticate, authorize("ADMIN"), setHotelStatus);
router.get("/:hotelId/rooms", listRoomsByHotel);
router.post("/:hotelId/rooms", authenticate, authorize("ADMIN", "MANAGER"), createRoom);
router.get("/:id/reviews", listHotelReviews);
router.post("/:id/images", authenticate, authorize("ADMIN", "MANAGER"), uploadLimiter, uploadImages, uploadHotelImages);

export default router;