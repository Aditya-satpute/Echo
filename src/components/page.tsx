"use client";

import { Menu as MenuIcon } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { useUi } from "@/lib/ui-store";

export interface Crumb {
  label: string;
  icon?: ReactNode;
  href?: string;
}

const crumbStyle = "flex h-6 min-w-0 items-center gap-1.5 rounded-[6px] px-1.5";

/** Every screen: a 44px top bar that stays put, and the content scrolling beneath it. */
export function Page(props: {
  crumbs: Crumb[];
  actions?: ReactNode;
  /** Fades the bar away, for when the person is writing. */
  quiet?: boolean;
  /** Fixed between the bar and the content. */
  notice?: ReactNode;
  /** Set when the content manages its own scrolling. */
  fixed?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const { sidebarHidden, set } = useUi();
  return (
    <div className={`flex h-full flex-col ${props.className ?? ""}`}>
      <header
        className={`flex h-11 shrink-0 items-center gap-1 pl-3 pr-2.5 transition-opacity duration-700 focus-within:opacity-100 ${
          props.quiet ? "opacity-0" : ""
        }`}
      >
        <button
          aria-label="Open menu"
          title="Open sidebar (Ctrl+\)"
          className={`btn-icon ${sidebarHidden ? "" : "md:hidden"}`}
          onClick={() => set({ sidebarOpen: true, sidebarHidden: false })}
        >
          <MenuIcon size={18} />
        </button>
        <ol className="flex min-w-0 flex-1 items-center">
          {props.crumbs.map(({ label, icon, href }, index) => (
            <Fragment key={index}>
              {index > 0 && <li aria-hidden className="mx-0.5 text-faint">/</li>}
              <li className="flex min-w-0">
                {href ? (
                  <Link href={href} className={`${crumbStyle} hover:bg-hover`}>{icon}<span className="truncate">{label}</span></Link>
                ) : (
                  <span className={crumbStyle}>{icon}<span className="truncate">{label}</span></span>
                )}
              </li>
            </Fragment>
          ))}
        </ol>
        {props.actions}
      </header>
      {props.notice}
      {props.fixed ? <div className="min-h-0 flex-1">{props.children}</div> : <div className="min-h-0 flex-1 overflow-y-auto">{props.children}</div>}
    </div>
  );
}
