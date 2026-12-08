import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { LOGIN_FORM_ID } from "@/components/auth/login-form-id";
import { NoticeAlert } from "@/components/auth/notice-alert";
import { parseNotice } from "@/lib/auth/notices";
import { safeNext } from "@/lib/sso/validate";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  // The form is part of the static shell; only the ?notice= alert streams in.
  return (
    <LoginForm
      urlNotice={
        <Suspense fallback={null}>
          <UrlNotice searchParams={searchParams} />
        </Suspense>
      }
      nextField={
        <Suspense fallback={null}>
          <NextField searchParams={searchParams} />
        </Suspense>
      }
    />
  );
}

async function UrlNotice({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { notice } = await searchParams;
  return <NoticeAlert notice={parseNotice(notice)} />;
}

/** Single login: where to continue after logging in (only /sso/authorize, see safeNext). */
async function NextField({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next } = await searchParams;
  const value = safeNext(Array.isArray(next) ? next[0] : next);
  return value ? <input type="hidden" name="next" value={value} form={LOGIN_FORM_ID} /> : null;
}
