import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Space_Grotesk, Space_Mono } from "next/font/google";
import Providers from "@/components/Providers";
import { ThemedToaster } from "@/components/ThemeToggle";
import { THEME_SCRIPT } from "@/lib/themeScript";
import "./globals.css";

/* Editorial design system type. */
/** Body text. */
const instrument = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin"],
});

/** Headings (font-display utility). */
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

/** Labels, timers and code (font-mono utility). Not a variable font, so the weights are listed. */
const spaceMono = Space_Mono({
  variable: "--font-space-mono",
  subsets: ["latin"],
  weight: ["400", "700"],
});

export const metadata: Metadata = {
  title: { default: "MockMate", template: "%s | MockMate" },
  description: "MockMate: resume-based mock interviews with technical and behavioral questions",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafd" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1411" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${instrument.variable} ${spaceGrotesk.variable} ${spaceMono.variable} h-full antialiased`}
      // The theme script sets data-theme before React loads.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <a
          href="#main"
          className="sr-only z-50 rounded-control bg-brand px-4 py-2 text-on-brand focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to content
        </a>
        <Providers>{children}</Providers>
        {/* Toasts bottom-right (never over the header or step indicator), in the page's theme. */}
        <ThemedToaster />
      </body>
    </html>
  );
}
