"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { askToSignOut } from "@/lib/account";
import { useUi } from "@/lib/ui-store";
import { Menu } from "./menu";

/** Who is signed in, and the way out. Guests have neither. */
export function AccountMenu() {
  const person = useUi((state) => state.person);
  const [broken, setBroken] = useState(false);
  if (!person || person.guest) return null;
  const name = person.name || person.email || "Your account";
  return (
    <Menu
      label={`Account: ${person.email ?? name}`}
      className="flex min-h-11 w-full items-center gap-2 rounded-[6px] px-2 text-left hover:bg-hover active:bg-press"
      items={[{ label: "Sign out", icon: <LogOut size={16} />, onSelect: () => void askToSignOut() }]}
    >
      {person.image && !broken ? (
        // Google's own picture, already small. next/image would need the host allowed and gain nothing.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={person.image} alt="" width={24} height={24} referrerPolicy="no-referrer" onError={() => setBroken(true)} className="size-6 shrink-0 rounded-full" />
      ) : (
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-press text-xs font-semibold text-soft">
          {name[0].toUpperCase()}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium leading-tight">{name}</span>
        {person.name && person.email && <span className="block truncate text-xs text-soft">{person.email}</span>}
      </span>
    </Menu>
  );
}
