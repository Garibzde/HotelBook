import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AppError } from "../lib/errors.js";
import { formatZodError } from "../utils/validate.js";
import { Prisma } from "../generated/prisma/client.js";
import { logger } from "../lib/logger.js";
import { env } from "../config/env.js";
import multer from "multer";
import { MAX_IMAGES } from "../config/limits.js";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  let statusCode = 500;
  let code = "INTERNAL_ERROR";
  let message = "Internal server error";
  let details: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err instanceof multer.MulterError) {
    statusCode = 400;
    code = "UPLOAD_ERROR";
    message = "File upload failed";

    if (err.code === "LIMIT_FILE_SIZE") {
      statusCode = 413;
      code = "FILE_TOO_LARGE";
      message = `Image is too large (maximum ${env.MAX_UPLOAD_SIZE_MB} MB)`;
    } else if (
      err.code === "LIMIT_FILE_COUNT" ||
      (err.code === "LIMIT_UNEXPECTED_FILE" && err.field === "images")
    ) {
      message = `Too many images in one request (maximum ${MAX_IMAGES})`;
    } else if (err.code === "LIMIT_UNEXPECTED_FILE") {
      message = "Unexpected file field, use the field name 'images'";
    }
  } else if (err instanceof z.ZodError) {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = "Validation failed";
    details = formatZodError(err);
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      statusCode = 409;
      code = "DUPLICATE_ENTRY";
      message = "A record with this value already exists";
    } else if (err.code === "P2025") {
      statusCode = 404;
      code = "NOT_FOUND";
      message = "Record not found";
    } else if (err.code === "P2003") {
      statusCode = 409;
      code = "RELATED_RECORD_CONFLICT";
      message = "Operation conflicts with related records";
    }
  } else if (err instanceof SyntaxError && "body" in err) {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "Request body contains invalid JSON";
  } else if (err instanceof Error && "type" in err && err.type === "entity.too.large") {
    statusCode = 413;
    code = "PAYLOAD_TOO_LARGE";
    message = "Request body exceeds the allowed size";
  }

  if (statusCode >= 500) {
    logger.error({ err }, "Unhandled error");
  }

  const isDev = env.NODE_ENV !== "production";

  res.status(statusCode).json({
    success: false,
    message,
    code,
    ...(details !== undefined && { details }),
    ...(isDev && err instanceof Error && { stack: err.stack }),
  });
}
