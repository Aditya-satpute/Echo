import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { EchoClip } from "@/components/echo";
import { GoogleMark } from "@/components/google-mark";
import { pathWithin } from "@/server/google";
import { currentPerson } from "@/server/session";

export const metadata: Metadata = { title: "Sign in · Personal Space" };

const NOTICES: Record<string, string> = {
  guest: "",
  ended: "You’ve been signed out. Sign in to get back to your notes.",
  cancelled: "Sign-in was cancelled. You can try again whenever you like.",
  failed: "That didn’t work. Please try again.",
  offline: "Your account can’t be reached right now. Please try again in a minute.",
};

export default function Page({ searchParams }: PageProps<"/signin">) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 py-12">
      <div className="flex w-full max-w-[320px] animate-rise flex-col items-center text-center">
        <EchoClip clip="hello" className="w-44" />
        <h1 className="mt-5 text-[26px] font-bold leading-[1.23] tracking-[-0.625px]">Hi, I’m Echo</h1>
        <p className="mt-2 text-balance text-[16px] leading-normal text-soft">
          Write down what’s on your mind. I’ll help you find what you never knew you knew.
        </p>
        <Suspense fallback={<GoogleButton to="/" />}>
          <Choice searchParams={searchParams} />
        </Suspense>
        <p className="mt-4 text-balance text-xs text-soft">
          Google shares only your name, email address and picture with Personal Space.
        </p>
      </div>
      <Suspense>
        <AlreadySignedIn searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type Search = Pick<PageProps<"/signin">, "searchParams">;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function Choice({ searchParams }: Search) {
  const { to, notice } = await searchParams;
  const words = NOTICES[first(notice) ?? ""];
  return (
    <>
      <GoogleButton to={pathWithin(first(to))} />
      {words && <p role="status" className="order-first mb-6 w-full rounded-md bg-side px-3 py-2">{words}</p>}
    </>
  );
}

function GoogleButton({ to }: { to: string }) {
  return (
    // Not a Link: this leaves the app, and must not be fetched ahead of time.
    <a href={`/api/auth/google${to === "/" ? "" : `?${new URLSearchParams({ to })}`}`} className="btn btn-secondary mt-6 h-10! w-full gap-2.5!">
      <GoogleMark /> Continue with Google
    </a>
  );
}

async function AlreadySignedIn({ searchParams }: Search) {
  await connection(); // Sessions are checked against the clock, which can't be prerendered.
  const { to } = await searchParams;
  const person = await currentPerson().catch(() => null);
  if (person) redirect(pathWithin(first(to)));
  return null;
}
