export type Role = "user" | "admin";
export type AccessStatus = "pending" | "approved" | "rejected";

/** The profile fields the app reads. Mirrors public.profiles. */
export type Profile = {
  id: string;
  email: string;
  full_name: string;
  company: string | null;
  intended_use: string;
  role: Role;
  status: AccessStatus;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
};

export const PROFILE_COLUMNS =
  "id, email, full_name, company, intended_use, role, status, created_at, decided_at, decided_by";

/** Where a signed-in, approved account lands after logging in. */
export function homeFor(profile: Pick<Profile, "role" | "status">): string | null {
  if (profile.status !== "approved") return null;
  return profile.role === "admin" ? "/admin" : "/app";
}
