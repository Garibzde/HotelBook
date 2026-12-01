import { Router } from "express";
import { createManager } from "../controllers/admin.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";

const router = Router();

router.use(authenticate, authorize("ADMIN"));

router.post("/managers", createManager);

export default router;