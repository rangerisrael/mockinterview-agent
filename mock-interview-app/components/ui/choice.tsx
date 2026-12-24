import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shared look for selectable cards (radio or checkbox). Focus ring follows the hidden input inside. */
export function choiceCard(on: boolean, className?: string) {
  return cn(
    "relative flex min-h-11 cursor-pointer gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition-[background-color,border-color,box-shadow] duration-150 ease-out",
    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ring)]",
    on ? "border-brand bg-brand-soft shadow-[inset_0_0_0_1px_var(--brand)]" : "border-border bg-surface hover:border-fg/25 hover:bg-surface-2/60",
    className,
  );
}

/** Visual radio dot (decorative; the real input is visually hidden next to it). */
export function RadioDot({ on, className }: { on: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-[18px] shrink-0 place-items-center rounded-full border-2 bg-surface transition-colors duration-150",
        on ? "border-brand" : "border-input",
        className,
      )}
    >
      <span className={cn("size-2 rounded-full bg-brand transition-transform duration-150 ease-out", on ? "scale-100" : "scale-0")} />
    </span>
  );
}

/** Visual checkbox (decorative; the real input is visually hidden next to it). */
export function CheckBox({ on, className }: { on: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-[18px] shrink-0 place-items-center rounded-[5px] border-2 transition-colors duration-150",
        on ? "border-brand bg-brand text-on-brand" : "border-input bg-surface",
        className,
      )}
    >
      {on && <Check className="size-3" strokeWidth={3.5} />}
    </span>
  );
}
