"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { Toaster } from "sonner";
import { setMode, useTheme, type ThemeMode } from "@/lib/theme";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const NEXT: Record<ThemeMode, ThemeMode> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<ThemeMode, string> = { light: "Light", dark: "Dark", system: "System" };

/** Header button: cycles Light → Dark → System (follow the device). */
export function ThemeToggle() {
  const { mode, theme } = useTheme();
  const Icon = mode === "system" ? Monitor : mode === "dark" ? Moon : Sun;
  const label = `Theme: ${LABEL[mode]}${mode === "system" ? ` (${theme})` : ""}. Switch to ${LABEL[NEXT[mode]]}.`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="btn-secondary min-w-11 px-3!" onClick={() => setMode(NEXT[mode])} aria-label={label}>
          <Icon className="size-4" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent sideOffset={6}>
        {LABEL[mode]} theme{mode === "system" ? ` (${theme})` : ""}
      </TooltipContent>
    </Tooltip>
  );
}

/** Toasts in the same theme as the page. */
export function ThemedToaster() {
  const { theme } = useTheme();
  return <Toaster position="bottom-right" mobileOffset={{ bottom: 88, left: 12, right: 12 }} theme={theme} richColors closeButton visibleToasts={3} />;
}
