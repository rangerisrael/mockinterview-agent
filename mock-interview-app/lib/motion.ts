"use client";

/**
 * Shared motion presets: one set of durations, easing and variants for every screen.
 *
 * Reduced motion: <MotionConfig reducedMotion="user"> (components/Providers.tsx) turns transform and layout
 * animations off for people who ask the OS for less motion, so these presets fall back to opacity only.
 * Values it does not cover (width, height, SVG strokes, counters) check `useReduceMotion()` and jump instead.
 */
import { useReducedMotionConfig, type Transition, type Variants } from "framer-motion";

/** Ease-out for entrances and value changes; ease-in for exits. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const EASE_IN = [0.4, 0, 1, 1] as const;

/** Seconds. Keep everything inside 0.15-0.35s; `reveal` (0.5s) is only for the one-time report score count-up. */
export const DURATION = { fast: 0.15, base: 0.22, slow: 0.32, reveal: 0.5 } as const;

/** Distance (px) content travels on entrance. */
export const DISTANCE = { sm: 8, md: 12 } as const;

export const transition = {
  fast: { duration: DURATION.fast, ease: EASE_OUT },
  base: { duration: DURATION.base, ease: EASE_OUT },
  slow: { duration: DURATION.slow, ease: EASE_OUT },
  exit: { duration: DURATION.fast, ease: EASE_IN },
  /** Layout moves (chips reflowing, list items closing gaps, the stepper pill). */
  layout: { duration: DURATION.base, ease: EASE_OUT },
  /** Report score: ring fill + count-up. */
  reveal: { duration: DURATION.reveal, ease: EASE_OUT, delay: 0.1 },
} satisfies Record<string, Transition>;

/** Fade up into place. Use with initial="hidden" animate="show" (exit="exit" inside AnimatePresence). */
export const fadeUp: Variants = {
  hidden: { opacity: 0, y: DISTANCE.sm },
  show: { opacity: 1, y: 0, transition: transition.base },
  exit: { opacity: 0, y: -4, transition: transition.exit },
};

/** Plain fade, for small labels and values. */
export const fade: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: transition.fast },
  exit: { opacity: 0, transition: transition.exit },
};

/** Parent that staggers its children's "show" (children use fadeUp / fade or their own hidden/show variants). */
export const staggerContainer = (step = 0.05, delay = 0): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: step, delayChildren: delay } },
  exit: {},
});

/** Step / view changes in the main area (InterviewApp's AnimatePresence mode="wait"). */
export const pageTransition = {
  initial: { opacity: 0, y: DISTANCE.sm },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4, transition: transition.exit },
  transition: transition.base,
} as const;

/** Slide in from the side, for one question replacing the next. `dir` 1 = forward, -1 = back. */
export const slideIn = (dir: 1 | -1 = 1) =>
  ({
    initial: { opacity: 0, x: DISTANCE.md * dir },
    animate: { opacity: 1, x: 0 },
    transition: transition.base,
  }) as const;

/** Stagger delay for item `i`, capped so long lists (50 questions) never keep the last rows waiting. */
export const staggerDelay = (i: number, step = 0.04, maxSteps = 8) => Math.min(i, maxSteps) * step;

/** Like fadeUp, but each item passes its index as `custom` for a capped stagger; exits shrink slightly (list deletes). */
export const fadeUpIndexed: Variants = {
  hidden: { opacity: 0, y: DISTANCE.sm },
  show: (i: number = 0) => ({ opacity: 1, y: 0, transition: { ...transition.base, delay: staggerDelay(i) } }),
  exit: { opacity: 0, scale: 0.98, transition: transition.exit },
};

/** Subtle press feedback for primary actions only. */
export const press = {
  whileTap: { scale: 0.97 },
  transition: transition.fast,
} as const;

/** True when the user asked for reduced motion (respecting the app's MotionConfig). */
export function useReduceMotion(): boolean {
  return !!useReducedMotionConfig();
}
