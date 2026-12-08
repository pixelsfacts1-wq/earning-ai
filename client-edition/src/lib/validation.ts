import { z } from "zod";

const pin = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter exactly 6 digits.");

/** A new PIN with its confirmation. */
const newPin = z
  .object({ pin, confirmPin: z.string().trim() })
  .refine((v) => v.pin === v.confirmPin, { path: ["confirmPin"], message: "The two PINs do not match." });

export const pinLoginSchema = z.object({ pin });

export const setupPinSchema = z.intersection(
  newPin,
  z.object({ ownerKey: z.string().trim().min(1, "Enter the owner key.").max(200) }),
);

export const recoverPinSchema = z.intersection(
  newPin,
  z.object({ code: z.string().trim().min(1, "Enter your recovery code or the owner key.").max(200) }),
);

export const changePinSchema = z.intersection(newPin, z.object({ currentPin: pin }));

export const confirmPinSchema = z.object({ currentPin: pin });

export type FieldErrors = Record<string, string[] | undefined>;
