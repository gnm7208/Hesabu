import type { HTMLAttributes } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Lifts on hover. Only for cards that are themselves a link or button. */
  interactive?: boolean;
}

export function Card({ className = "", interactive = false, ...props }: CardProps) {
  return (
    <div
      className={
        // `card` and `card-list` carry no style here; the ledger look hangs its own on them.
        (/(^|\s)p-0/.test(className) ? "card card-list " : "card ") +
        "rounded-xl border border-ink-200/70 bg-surface shadow-card " +
        // p-4 comes after p-0 in the stylesheet and would beat it, whatever the order here.
        (/(^|\s)p-\d/.test(className) ? "" : "p-4 ") +
        // Tailwind v4 already scopes hover: to (hover: hover), so touch devices
        // won't get stuck in the lifted state after a tap.
        (interactive
          ? "transition-[transform,box-shadow,border-color] duration-200 ease-out-strong " +
            "hover:-translate-y-0.5 hover:border-ink-300 hover:shadow-card-lift " +
            "active:translate-y-0 active:shadow-card active:duration-100"
          : "") +
        ` ${className}`
      }
      {...props}
    />
  );
}
