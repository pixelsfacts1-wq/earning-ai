import { z } from "zod";

// Supabase hashes passwords with bcrypt, which only reads the first 72 bytes.
const password = z
  .string()
  .min(10, "Use at least 10 characters.")
  .refine((v) => new TextEncoder().encode(v).length <= 72, "Use at most 72 characters.");

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."))
  .pipe(z.string().max(254, "Use at most 254 characters."));

export const requestAccessSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(80, "Use at most 80 characters."),
  email,
  password,
  company: z
    .string()
    .trim()
    .max(120, "Use at most 120 characters.")
    .transform((v) => v || undefined),
  intendedUse: z
    .string()
    .trim()
    .min(10, "Tell us a little more (at least 10 characters).")
    .max(500, "Use at most 500 characters."),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(200),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords do not match.",
  });

export type FieldErrors = Record<string, string[] | undefined>;
