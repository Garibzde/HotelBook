import multer from "multer";
import { env } from "../config/env.js";
import { BadRequestError } from "../lib/errors.js";
import { MAX_IMAGES } from "../config/limits.js";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const uploadImages = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
    files: MAX_IMAGES,
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      callback(new BadRequestError("Only JPEG, PNG and WebP images are allowed"));
      return;
    }

    callback(null, true);
  },
}).array("images", MAX_IMAGES);