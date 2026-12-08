import { z } from "zod";
import { APP_SLUGS, BUILTIN_PROVIDERS, CATEGORIES, CONNECTION_TYPES } from "./catalog";
import { MCP_TOOL_RE, isAllowedAuthHeader, stripBearer } from "./connection";
import { keyShapeProblem } from "./key-check";

/** Input validation for the API Integrations server actions (re-run on the server). */

export const apiKey = z
  .string()
  .trim()
  // "Bearer sk_…" pasted whole: keep the key ("Authorization" adds "Bearer " when it is sent).
  .transform(stripBearer)
  .pipe(z.string()
  .min(8, "That key looks too short.")
  .max(500, "That key is too long.")
  .regex(/^[\x21-\x7E]+$/, "Keys can't contain spaces or special characters."));

/** API | MCP (Add API › Connection type). */
export const connection = z.enum(CONNECTION_TYPES).default("api");

/** Header that carries the key; empty = the provider's own. */
export const authHeader = z
  .string()
  .trim()
  .max(40, "Use at most 40 characters.")
  .refine((v) => !v || isAllowedAuthHeader(v), "Use a header name like Authorization or X-API-KEY.")
  .transform((v) => (v ? v : null))
  .default("");

/** MCP tool for lead search; empty = none chosen yet. */
export const mcpTool = z
  .string()
  .trim()
  .refine((v) => !v || MCP_TOOL_RE.test(v), "Pick a tool from the list.")
  .transform((v) => (v ? v : null))
  .default("");

const httpsUrl = z
  .string()
  .trim()
  .max(300, "Use at most 300 characters.")
  .transform((v) => (v && !/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? `https://${v}` : v))
  .pipe(
    z
      .string()
      .refine((v) => {
        if (!v) return true;
        try {
          const u = new URL(v);
          return u.protocol === "https:" && !u.username && !u.password && !u.hash;
        } catch {
          return false;
        }
      }, "Use a full https:// URL."),
  );

export const optionalBaseUrl = httpsUrl.transform((v) => (v ? v : null));

export const defaultModel = z
  .string()
  .trim()
  .max(100)
  .regex(/^[A-Za-z0-9._:/@-]*$/, "Use the model id, e.g. gpt-4o-mini.")
  .transform((v) => (v ? v : null));

export const usedBy = z.array(z.enum(APP_SLUGS)).max(APP_SLUGS.length).transform((v) => [...new Set(v)]);

export const target = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("builtin"), provider: z.enum(BUILTIN_PROVIDERS) }),
  z.object({ kind: z.literal("custom"), id: z.uuid() }),
]);
export type IntegrationTarget = z.infer<typeof target>;

/** A key that clearly belongs to another provider, or two keys run together (key-check.ts). */
function checkKeyShape(v: { target: IntegrationTarget; key: string }, ctx: z.RefinementCtx) {
  if (v.target.kind !== "builtin" || !v.key) return;
  const message = keyShapeProblem(v.target.provider, v.key);
  if (message) ctx.addIssue({ code: "custom", path: ["key"], message });
}

export const saveSchema = z
  .object({
    target,
    /** Empty = keep the saved key. */
    key: z.union([z.literal(""), apiKey]),
    defaultModel,
    baseUrl: optionalBaseUrl,
    usedBy,
    connection,
    header: authHeader,
    tool: mcpTool,
  })
  .superRefine(checkKeyShape);

export const testSchema = z
  .object({
    target,
    /** Empty = test the saved key. */
    key: z.union([z.literal(""), apiKey]),
    baseUrl: optionalBaseUrl,
    connection,
    header: authHeader,
    tool: mcpTool,
  })
  .superRefine(checkKeyShape);

export const disconnectSchema = z.object({ target });

export const customSchema = z.object({
  name: z.string().trim().min(2, "Name it (at least 2 characters).").max(60, "Use at most 60 characters."),
  category: z.enum(CATEGORIES),
  key: apiKey,
  baseUrl: httpsUrl.pipe(z.string().min(1, "Add the API's base URL.")),
  connection,
  header: authHeader,
  tool: mcpTool,
  usedBy: usedBy.default([]),
  /** true = "Test connection" only, false = "Test and save". */
  testOnly: z.boolean(),
});
