import { z } from "zod";
import { normalizeUsPhone } from "@/lib/phone";

/** Empty form fields arrive as "" — treat them as "not given". */
const blankToUndefined = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value);

const optionalInt = (min: number, max: number, message: string) =>
  z.preprocess(blankToUndefined, z.coerce.number().int(message).min(min, message).max(max, message).optional());

const name = (label: string) =>
  z.string().trim().min(1, `Enter ${label}`).max(50, `${label[0].toUpperCase()}${label.slice(1)} is too long`);

const currentYear = new Date().getFullYear();

export const signUpSchema = z
  .object({
    firstName: name("first name"),
    lastName: name("last name"),
    phone: z.string().trim().min(1, "Enter your phone number"),
    email: z.preprocess(blankToUndefined, z.email("Enter a valid email").max(254).optional()),
    heightFeet: optionalInt(4, 7, "Pick feet"),
    heightInches: optionalInt(0, 11, "Pick inches"),
    weightLb: optionalInt(70, 450, "Weight should be 70–450 lb"),
    age: optionalInt(10, 100, "Age should be 10–100"),
    birthMonth: optionalInt(1, 12, "Pick a month"),
    birthYear: optionalInt(1920, currentYear, "Enter a 4-digit year"),
  })
  .superRefine((value, ctx) => {
    if (normalizeUsPhone(value.phone) === null) {
      ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter a valid US phone number" });
    }
    if (value.heightInches !== undefined && value.heightFeet === undefined) {
      ctx.addIssue({ code: "custom", path: ["heightFeet"], message: "Pick feet too" });
    }
  })
  .transform((value) => ({
    firstName: value.firstName,
    lastName: value.lastName,
    phoneE164: normalizeUsPhone(value.phone) as string,
    email: value.email?.toLowerCase(),
    heightIn: value.heightFeet === undefined ? undefined : value.heightFeet * 12 + (value.heightInches ?? 0),
    weightLb: value.weightLb,
    age: value.age,
    birthMonth: value.birthMonth,
    birthYear: value.birthYear,
  }));

export type SignUpInput = z.input<typeof signUpSchema>;
export type PlayerProfile = z.output<typeof signUpSchema>;

export const guestSchema = z.object({
  firstName: name("their first name"),
  lastName: name("their last name"),
});

export const returningSchema = z.object({
  phoneOrEmail: z.string().trim().min(3, "Enter your phone number or email"),
});
