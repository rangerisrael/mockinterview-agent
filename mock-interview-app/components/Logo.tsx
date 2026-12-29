import { useId } from "react";
import { cn } from "@/lib/utils";

const BUBBLE =
  "M17 4H43A13 13 0 0 1 56 17V34A13 13 0 0 1 43 47H29L18.5 55.5A1.8 1.8 0 0 1 15.5 54V47A12 12 0 0 1 4 35V17A13 13 0 0 1 17 4Z";
const LETTER = "M19 35V17L30 28.5L41 17V35";
const DEPTH = [6, 5, 4, 3, 2, 1];

/**
 * MockMate mark: a 3D speech bubble with a raised M. Follows the theme's brand colour.
 * app/icon.svg, app/apple-icon.png and app/favicon.ico are the same drawing in the light theme's blue.
 */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" className={cn("size-10 shrink-0", className)} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}face`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" style={{ stopColor: "color-mix(in oklab, var(--brand) 68%, white)" }} />
          <stop offset="0.55" style={{ stopColor: "var(--brand)" }} />
          <stop offset="1" style={{ stopColor: "color-mix(in oklab, var(--brand) 88%, black)" }} />
        </linearGradient>
      </defs>
      {/* Sides: the bubble repeated down and to the right. */}
      <g style={{ fill: "color-mix(in oklab, var(--brand) 55%, black)" }}>
        {DEPTH.map((d) => (
          <path key={d} d={BUBBLE} transform={`translate(${d * 0.8} ${d})`} />
        ))}
      </g>
      <path d={BUBBLE} fill={`url(#${id}face)`} />
      <path d="M8 18A10 10 0 0 1 18 7.5H42" fill="none" stroke="white" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" />
      <g fill="none" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round">
        <g style={{ stroke: "color-mix(in oklab, var(--brand) 45%, black)" }}>
          {[3, 2, 1].map((d) => (
            <path key={d} d={LETTER} transform={`translate(${d * 0.8} ${d})`} />
          ))}
        </g>
        <path d={LETTER} stroke="white" />
      </g>
    </svg>
  );
}
