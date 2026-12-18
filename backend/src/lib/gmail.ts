import nodemailer from "nodemailer";
import { env } from "../config/env.js";
import type { SendBookingEmail } from "../services/booking-email.service.js";

export function createGmailSender(): SendBookingEmail {
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: env.GMAIL_ADDRESS, pass: env.GMAIL_APP_PASSWORD },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });

  return async (message) => {
    const result = await transport.sendMail({ from: { name: "HotelBook", address: env.GMAIL_ADDRESS }, ...message });
    if (result.accepted.length === 0 || result.rejected.length > 0) {
      throw new Error("Gmail did not accept the booking confirmation");
    }
  };
}
