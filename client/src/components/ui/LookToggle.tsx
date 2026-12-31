import { BookOpen } from "lucide-react";
import { useAppearance } from "../../hooks/useAppearance";
import type { Look } from "../../context/appearance";

/** One tap in the header: the paper look on or off. */
export function LookToggle() {
  const { look, setLook } = useAppearance();
  const on = look === "ledger";
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label="Paper ledger look"
      title={on ? "Back to the classic look" : "Paper ledger look"}
      onClick={() => setLook(on ? "classic" : "ledger")}
      className={
        "flex size-8 items-center justify-center rounded-lg transition-[background-color,color,transform] " +
        "duration-150 ease-out-strong active:scale-90 active:duration-100 " +
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chama-500/40 " +
        (on ? "bg-chama-100 text-chama-800" : "text-ink-400 hover:bg-ink-100 hover:text-ink-700")
      }
    >
      <BookOpen size={15} strokeWidth={2.1} />
    </button>
  );
}

const LOOKS: { id: Look; name: string; about: string }[] = [
  { id: "classic", name: "Classic", about: "Cards, colours and a pattern for each chama." },
  { id: "ledger", name: "Paper ledger", about: "An account book: ruled lines, bigger words, the answer first." },
];

/** The same choice in words, for the account page. */
export function LookPicker() {
  const { look, setLook } = useAppearance();
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="sr-only">Look</legend>
      {LOOKS.map((option) => (
        <label
          key={option.id}
          className={
            "flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors duration-150 " +
            "has-focus-visible:ring-2 has-focus-visible:ring-chama-500/40 " +
            (look === option.id ? "border-chama-600 bg-chama-50" : "border-ink-200 hover:border-ink-300")
          }
        >
          <input
            type="radio"
            name="look"
            className="mt-0.5 size-4 accent-chama-600"
            checked={look === option.id}
            onChange={() => setLook(option.id)}
          />
          <span>
            <span className="block text-sm font-medium text-ink-900">{option.name}</span>
            <span className="mt-0.5 block text-sm text-ink-500">{option.about}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
