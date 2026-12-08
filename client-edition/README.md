# Earning AI — client edition (6-digit PIN login)

A copy of Earning AI made to be deployed for a client. It contains **no keys and no account IDs**.
Every secret comes from environment variables you set on the client's own Vercel and Supabase.

How login works:

- **One owner per site.** There are no emails, passwords or access requests.
- **First visit:** `/setup` asks the owner to choose a 6-digit PIN. It also asks once for the
  **owner key**, so a stranger can't claim a newly deployed site first. The owner then gets a
  one-time **recovery code** (`XXXX-XXXX-XXXX`) to save.
- **Every visit after that:** `/login` asks for the PIN. It is asked again after the browser is
  closed, and after 12 hours at most.
- **Forgot PIN:** on `/forgot-pin`, enter the recovery code (or the owner key) and choose a new
  PIN. A new recovery code is shown.
- **Settings → "PIN & recovery":** change the PIN, or get a new recovery code.
- **Lockout:** 5 wrong PINs lock login for 15 minutes. Each further lockout doubles that, up to
  24 hours. Wrong recovery codes have their own separate lockout. The owner key is never locked.

Stack: Next.js 16 (App Router, Cache Components), Supabase (Postgres + Auth), Tailwind 4.
Read `AGENTS.md` and `node_modules/next/dist/docs/` before changing code.

---

## Deploy for a client (step by step — written so an AI agent can follow it)

> Agent rules: never print, log or commit secret values. Generate them, put them straight into
> Vercel/Supabase or `.env.local`, and tell the human where to find them, not what they are.
> Never commit `.env*` files (they are gitignored; only `.env.example` is committed).

### 1. Supabase (the client's account)
1. Create a new project. A free plan is fine; pick the region closest to the client.
2. Run every file in `supabase/migrations/`, **in filename order**, in the SQL editor
   (or with `supabase db push`). The last file (`…_pin_owner_mode.sql`) is required.
3. From **Project Settings → API**, copy:
   - the Project URL
   - the `anon` key
   - the `service_role` key

You don't need to set up anything in Supabase Auth: no email templates, SMTP or Site URL.

### 2. Vercel (the client's account)
1. Import this repository as a new project. If this folder sits inside a bigger repo, set
   **Root Directory = `client-edition`**. Framework preset: Next.js.
2. Add these environment variables (Production, and Preview if you want it):

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key (server only) |
| `SITE_URL` | The site's public URL, e.g. `https://client.example.com` |
| `INTEGRATIONS_ENCRYPTION_KEY` | `openssl rand -base64 32` |
| `PIN_SECRET` | `openssl rand -base64 48` |
| `OWNER_RESET_KEY` | `openssl rand -hex 12`. Give this to the owner privately. |

   Optional:
   - `OWNER_ACCOUNT_EMAIL`: the internal email of the owner account. The default is
     `owner@example.com`. It is never shown and nothing is ever sent to it.
   - `NEXT_PUBLIC_LINKEDIN_OS_URL` and `NEXT_PUBLIC_PROSPECT_OS_URL`: https links to those separate
     tools, once they are deployed for this client. Until then they show "Being set up".
3. Deploy.

### 3. First login
Open the site. It goes to `/setup`. Enter a 6-digit PIN twice and the `OWNER_RESET_KEY`. Save the
recovery code that appears. That's it. Next, add API keys in **API Integrations**.

### Things to keep in mind
- **Don't change `PIN_SECRET`** after setup. If you do, the PIN stops working until it is reset
  on `/forgot-pin` with the owner key.
- **Don't change `INTEGRATIONS_ENCRYPTION_KEY`** after keys are saved. Saved API keys would
  become unreadable.
- **To move the site to a new owner:** reset the PIN on `/forgot-pin` with the owner key, then
  change `OWNER_RESET_KEY` in Vercel and redeploy.

## Run locally
```bash
cp .env.example .env.local   # fill in the values (see the table above)
npm install
npm run dev                   # http://localhost:3000
```
Checks: `npx tsc --noEmit`, `npm run lint`, `npm test`.

## What differs from the main Earning AI
- `src/lib/auth/pin.ts` is the PIN logic: owner account, HMAC password, recovery code, lockout.
- `src/app/actions/auth.ts` has the actions for setup, login, recover, change PIN, new code and logout.
- The screens are `/setup`, `/login` and `/forgot-pin` (`src/components/auth/pin-forms.tsx`), and
  `/admin/settings` (`src/components/auth/pin-settings.tsx`).
- `src/lib/auth/dal.ts` accepts only the owner's session, and only if it is less than 12 hours old
  and newer than the last PIN change.
- Auth cookies are browser-session cookies (`src/lib/supabase/cookies.ts`).
- Removed: request access, email confirmation, password reset, the ADMIN_EMAILS sync, access
  requests, email templates and the owner's Vercel deploy script.
- External tool links come from env vars instead of hard-coded URLs.
