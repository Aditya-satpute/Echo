import { Suspense } from "react";
import { Shell } from "@/components/shell";

/** Every page that shows notes. `src/proxy.ts` sends people who aren't signed in to /signin first. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
