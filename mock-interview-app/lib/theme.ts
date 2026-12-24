// Light / dark / system theme. The choice is kept in localStorage and applied as
// <html data-theme="light|dark">, which globals.css and Tailwind's `dark:` variant read.

import { useSyncExternalStore } from "react";
import { THEME_KEY as KEY } from "./themeScript";

export type ThemeMode = "light" | "dark" | "system";
export type Theme = "light" | "dark";

const EVENT = "themechange";

const systemDark = () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;

export function readMode(): ThemeMode {
  try {
    const m = localStorage.getItem(KEY);
    return m === "light" || m === "dark" ? m : "system";
  } catch {
    return "system";
  }
}

const resolve = (m: ThemeMode): Theme => (m === "system" ? (systemDark() ? "dark" : "light") : m);

function apply(m: ThemeMode) {
  const t = resolve(m);
  const root = document.documentElement;
  // Colours change at once instead of each element fading at its own speed.
  root.classList.add("theme-switching");
  root.dataset.theme = t;
  root.style.colorScheme = t;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
}

export function setMode(m: ThemeMode) {
  try {
    if (m === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, m);
  } catch {
    /* private mode: still applies for this visit */
  }
  apply(m);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  // In "system" mode, follow the OS when it switches (e.g. at sunset).
  const onSystem = () => {
    if (readMode() === "system") apply("system");
    cb();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      apply(readMode());
      cb();
    }
  };
  mq.addEventListener("change", onSystem);
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    mq.removeEventListener("change", onSystem);
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** The chosen mode and the theme actually shown. */
export function useTheme(): { mode: ThemeMode; theme: Theme } {
  const mode = useSyncExternalStore(subscribe, readMode, () => "system" as const);
  const theme = useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"),
    () => "light" as const,
  );
  return { mode, theme };
}
