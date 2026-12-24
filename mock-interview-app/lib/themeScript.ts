// Server-safe: the pre-paint theme script for <head> (see lib/theme.ts for the rest).

export const THEME_KEY = "theme";

/**
 * Runs in <head> before the page paints, so there is no flash of the wrong theme.
 * Keep in sync with apply() in lib/theme.ts.
 */
export const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem("${THEME_KEY}");var d=m==="dark"||(m!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.dataset.theme=d?"dark":"light";r.style.colorScheme=d?"dark":"light";}catch(e){}})();`;
