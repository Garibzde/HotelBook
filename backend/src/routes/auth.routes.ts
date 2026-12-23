import { Router } from "express";
import { forgotPassword, login, register, resetPassword, me } from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { forgotPasswordEmailLimiter, forgotPasswordLimiter, loginLimiter, registerLimiter, resetPasswordLimiter } from "../middleware/rateLimit.js";

const router = Router();

router.post("/register", registerLimiter, register);
router.post("/login", loginLimiter, login);
router.post("/forgot-password", forgotPasswordLimiter, forgotPasswordEmailLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);
router.get("/me", authenticate, me);

export default router;