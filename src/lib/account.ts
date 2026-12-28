import { forget, leaving } from "./storage";
import { countUnsent } from "./sync";
import { useUi } from "./ui-store";

const plural = (count: number) => (count === 1 ? "1 change hasn’t" : `${count} changes haven’t`);

/** Gives sync a moment to send the last edits. Returns how many are still only here. */
async function lastChanges() {
  let left = await countUnsent();
  if (left) useUi.getState().notify("Saving your last changes first…");
  for (let tries = 0; left && tries < 16; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    left = await countUnsent();
  }
  useUi.getState().dismiss();
  return left;
}

/** Signing out removes the notes from this browser, so it first makes sure the account has them. */
export async function askToSignOut() {
  const left = await lastChanges();
  useUi.getState().ask({
    title: left ? "Sign out and lose changes?" : "Sign out?",
    detail: left
      ? `${plural(left)} reached your account and will be lost. This can be because you’re offline, or because a note is too large.`
      : "Your notes are saved in your account. They’ll be removed from this browser until you sign in again.",
    action: left ? "Sign out anyway" : "Sign out",
    onConfirm: () => void signOut(),
  });
}

async function signOut() {
  leaving.now = true;
  try {
    const response = await fetch("/api/session", { method: "DELETE" });
    if (!response.ok) throw new Error(String(response.status));
  } catch (error) {
    leaving.now = false;
    console.warn("Signing out failed.", String(error));
    useUi.getState().notify("Couldn’t sign out. Check your connection and try again.");
    return;
  }
  await forget();
  location.replace("/signin");
}
