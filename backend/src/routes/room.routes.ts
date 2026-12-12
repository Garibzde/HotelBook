import { Router } from "express";
import { getRoom, listAvailableRooms, setRoomStatus, updateRoom } from "../controllers/room.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { uploadRoomImages } from "../controllers/image.controller.js";
import { uploadImages } from "../middleware/upload.js";
import { uploadLimiter } from "../middleware/rateLimit.js";


const router = Router();

router.get("/available", listAvailableRooms);
router.get("/:id", getRoom);
router.put("/:id", authenticate, authorize("ADMIN", "MANAGER"), updateRoom);
router.patch("/:id/status", authenticate, authorize("ADMIN", "MANAGER"), setRoomStatus);
router.post("/:id/images", authenticate, authorize("ADMIN", "MANAGER"), uploadLimiter, uploadImages, uploadRoomImages);

export default router;