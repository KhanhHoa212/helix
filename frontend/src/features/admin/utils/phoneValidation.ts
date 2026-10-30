import { z } from "zod";

const PHONE_REGEX =
  /^(?:(?:\+84|0)(?:3[2-9]|5[2689]|7[06-9]|8[1-9]|9[0-9])\d{7}|\+?[1-9]\d{8,14})$/;

export function isValidPhoneNumber(phone?: string | null): boolean {
  if (!phone || !phone.trim()) return true;
  const clean = phone.trim().replace(/[\s\-().]/g, "");
  return PHONE_REGEX.test(clean);
}

export const phoneSchema = z
  .string()
  .trim()
  .max(20, "Phone number cannot exceed 20 characters.")
  .refine(isValidPhoneNumber, {
    message:
      "Invalid phone number. Enter a valid 10-digit Vietnamese number (e.g. 0901234567) or international format.",
  })
  .optional()
  .or(z.literal(""))
  .nullable();
