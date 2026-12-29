import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** wave: hello · think: working on it · cheer: great result · notes: getting ready · oops: nothing found · guard: locked */
export type MascotPose = "wave" | "think" | "cheer" | "notes" | "oops" | "guard";

const BODY =
  "M56 34H96A26 26 0 0 1 122 60V86A26 26 0 0 1 96 112H72L52 128A3 3 0 0 1 47 125.5V110.5A26 26 0 0 1 30 86V60A26 26 0 0 1 56 34Z";
const INK = "#0f1e3d";

const Arm = ({ d, x, y }: { d: string; x: number; y: number }) => (
  <>
    <path d={d} fill="none" strokeWidth="9" strokeLinecap="round" style={{ stroke: "color-mix(in oklab, var(--brand) 72%, black)" }} />
    <circle cx={x} cy={y} r="8" style={{ fill: "color-mix(in oklab, var(--brand) 78%, white)" }} />
  </>
);

const leftDown = <Arm d="M32 98Q17 106 19 118" x={19} y={121} />;
const rightUp = (
  <g className="mascot-wave">
    <Arm d="M121 98Q142 92 143 70" x={143} y={65} />
  </g>
);

/** Arms behind the body, then props and arms in front of it. */
const POSES: Record<MascotPose, { back?: ReactNode; front?: ReactNode }> = {
  wave: { back: <>{leftDown}{rightUp}</> },
  think: {
    back: leftDown,
    front: (
      <>
        <Arm d="M121 98Q134 122 101 109" x={97} y={106} />
        <g className="mascot-dots fill-brand">
          <circle cx="133" cy="38" r="3" />
          <circle cx="141" cy="27" r="4" />
          <circle cx="150" cy="13" r="5.5" />
        </g>
      </>
    ),
  },
  cheer: {
    back: (
      <>
        <Arm d="M32 98Q10 92 9 70" x={9} y={65} />
        {rightUp}
      </>
    ),
    front: (
      <g className="fill-amber">
        <path d="M22 18l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
        <path d="M131 8l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5z" />
        <circle cx="42" cy="12" r="3" />
        <circle cx="149" cy="36" r="3" />
      </g>
    ),
  },
  notes: {
    back: leftDown,
    front: (
      <>
        <g transform="rotate(8 122 112)">
          <rect x="103" y="88" width="38" height="48" rx="5" className="fill-amber" />
          <rect x="107" y="94" width="30" height="38" rx="2" fill="white" />
          <rect x="114" y="84" width="16" height="8" rx="3" fill={INK} />
          <path d="M112 103H132M112 111H132M112 119H124" stroke={INK} strokeOpacity="0.5" strokeWidth="3" strokeLinecap="round" />
        </g>
        <circle cx="102" cy="116" r="8" style={{ fill: "color-mix(in oklab, var(--brand) 78%, white)" }} />
      </>
    ),
  },
  oops: {
    back: (
      <>
        <Arm d="M32 98Q18 112 10 98" x={10} y={94} />
        <Arm d="M121 98Q138 112 146 98" x={146} y={94} />
      </>
    ),
    front: (
      <g fill="none" className="stroke-amber" strokeWidth="5" strokeLinecap="round">
        <path d="M133 21C133 9 150 10 149 20C148 27 141 27 141 34" />
        <path d="M141 43V43.1" strokeWidth="6" />
      </g>
    ),
  },
  guard: {
    front: (
      <>
        <Arm d="M121 98Q128 120 104 122" x={100} y={122} />
        <Arm d="M32 98Q26 120 50 122" x={54} y={122} />
        <path d="M67 112V106A10 10 0 0 1 87 106V112" fill="none" stroke={INK} strokeWidth="5" />
        <rect x="59" y="110" width="36" height="28" rx="6" className="fill-amber" />
        <path d="M77 121V127" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      </>
    ),
  },
};

const MOUTH: Record<MascotPose, string> = {
  wave: "M67 80Q76 90 85 80",
  think: "M74 84L82 82.5",
  cheer: "M65 79H87Q85 91 76 91Q67 91 65 79Z",
  notes: "M69 81Q76 87 83 81",
  oops: "M69 86Q76 79 83 86",
  guard: "M70 82Q76 86 82 82",
};

/** Where the eyes look. */
const GAZE: Partial<Record<MascotPose, [number, number]>> = { think: [3, -3], notes: [3, 2] };

/**
 * Mate, the MockMate mascot: the logo's speech bubble with a face and a headset.
 * Follows the theme's brand colour. Decorative, so hidden from screen readers; put any message in text beside it.
 */
export function Mascot({ pose = "wave", className }: { pose?: MascotPose; className?: string }) {
  const id = useId();
  const [gx, gy] = GAZE[pose] ?? [0, 0];
  const { back, front } = POSES[pose];
  return (
    <svg viewBox="0 0 160 160" className={cn("size-28 shrink-0 print:hidden", className)} aria-hidden="true" data-mascot={pose}>
      <defs>
        <linearGradient id={`${id}body`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" style={{ stopColor: "color-mix(in oklab, var(--brand) 68%, white)" }} />
          <stop offset="0.55" style={{ stopColor: "var(--brand)" }} />
          <stop offset="1" style={{ stopColor: "color-mix(in oklab, var(--brand) 88%, black)" }} />
        </linearGradient>
      </defs>
      <ellipse cx="78" cy="150" rx="34" ry="5" fill="black" opacity="0.14" />
      <g className="mascot-float">
        {back}
        <g style={{ fill: "color-mix(in oklab, var(--brand) 55%, black)" }}>
          {[6, 5, 4, 3, 2, 1].map((d) => (
            <path key={d} d={BODY} transform={`translate(${d * 0.8} ${d})`} />
          ))}
        </g>
        <path d={BODY} fill={`url(#${id}body)`} />
        <path d="M38 58A19 19 0 0 1 57 41H88" fill="none" stroke="white" strokeOpacity="0.5" strokeWidth="3" strokeLinecap="round" />

        {/* Face */}
        <rect x="42" y="50" width="68" height="46" rx="21" fill="white" />
        <g className="mascot-blink" fill={INK}>
          <ellipse cx={62 + gx} cy={69 + gy} rx="5" ry="6.5" />
          <ellipse cx={90 + gx} cy={69 + gy} rx="5" ry="6.5" />
          <g fill="white">
            <circle cx={64 + gx} cy={66.5 + gy} r="1.8" />
            <circle cx={92 + gx} cy={66.5 + gy} r="1.8" />
          </g>
        </g>
        <g fill="#ff9fa8" opacity="0.75">
          <ellipse cx="53" cy="80" rx="5" ry="3" />
          <ellipse cx="99" cy="80" rx="5" ry="3" />
        </g>
        <path d={MOUTH[pose]} fill={pose === "cheer" ? INK : "none"} stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />

        {/* Headset */}
        <g fill="none" style={{ stroke: "var(--mascot-headset)" }} strokeLinecap="round">
          <path d="M27 66C27 12 125 12 125 66" strokeWidth="6" />
          <path d="M27 86C27 104 40 103 54 103" strokeWidth="3.5" />
        </g>
        <g style={{ fill: "var(--mascot-headset)" }}>
          <rect x="19" y="60" width="15" height="28" rx="7" />
          <rect x="118" y="60" width="15" height="28" rx="7" />
          <rect x="51" y="99" width="13" height="8" rx="4" />
        </g>
        {front}
      </g>
    </svg>
  );
}

/** Mate beside a short line of speech. */
export function MascotSays({ pose, children, className }: { pose?: MascotPose; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Mascot pose={pose} className="size-24 sm:size-28" />
      <p className="glass relative rounded-2xl rounded-bl-sm px-4 py-3 text-sm font-medium text-fg print:hidden">{children}</p>
    </div>
  );
}
