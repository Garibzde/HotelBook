import { Router } from "express";
import { login, register, me } from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { loginLimiter, registerLimiter } from "../middleware/rateLimit.js";

const router = Router();

router.post("/register", registerLimiter, register);
router.post("/login", loginLimiter, login);
router.get("/me", authenticate, me);

export default router;