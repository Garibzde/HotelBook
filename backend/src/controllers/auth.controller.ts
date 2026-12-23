import type { Request, Response } from "express";
import { sendSuccess } from "../utils/response.js";
import { validate } from "../utils/validate.js";
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from "../schemas/auth.schema.js";
import * as authService from "../services/auth.service.js";
import * as passwordResetService from "../services/password-reset.service.js";

export async function register(req: Request, res: Response) {
  const input = validate(registerSchema, req.body);
  const result = await authService.register(input);
  sendSuccess(res, result, "Registration successful", 201);
}

export async function login(req: Request, res: Response) {
  const input = validate(loginSchema, req.body);
  const result = await authService.login(input);
  sendSuccess(res, result, "Login successful");
}

export async function forgotPassword(req: Request, res: Response) {
  const input = validate(forgotPasswordSchema, req.body);
  await passwordResetService.requestPasswordReset(input);
  sendSuccess(res, null, "If the account exists, a password reset link has been sent");
}

export async function resetPassword(req: Request, res: Response) {
  const input = validate(resetPasswordSchema, req.body);
  await passwordResetService.resetPassword(input);
  sendSuccess(res, null, "Password changed");
}

export async function me(req: Request, res: Response) {
  const user = await authService.getProfile(req.user!.sub);
  sendSuccess(res, user);
}
