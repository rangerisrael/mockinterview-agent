/**
 * Keeps AI-written questions and answers on current versions of each technology.
 * Models drift toward older, more-documented APIs (e.g. the Next.js Pages Router), so the prompts
 * name the current approach explicitly for well-known skills.
 */

const NOTES: { match: RegExp; note: string }[] = [
  {
    match: /next\.?js|^next$/i,
    note: "Next.js: use the App Router only (the app/ directory, layouts, page/loading/error/not-found files, React Server Components by default, 'use client' Client Components, Server Functions/Server Actions, route handlers in route.ts, streaming with Suspense, fetch caching and revalidation, the Metadata API, proxy/middleware, next/image and next/font). Do NOT ask about Pages Router APIs (getServerSideProps, getStaticProps, getStaticPaths, getInitialProps, _app, _document, pages/api) unless the question is explicitly about migrating from them to the App Router.",
  },
  {
    match: /^react(\.?js)?$|react native/i,
    note: "React: React 19 with function components and hooks only (Actions, useActionState, useOptimistic, useTransition, use(), ref as a prop, Server Components, Suspense, the React Compiler). No class components or lifecycle methods unless the question is about migrating legacy code.",
  },
  { match: /redux/i, note: "Redux: Redux Toolkit (createSlice, configureStore, RTK Query), not hand-written action types or connect()." },
  { match: /node/i, note: "Node.js: current LTS with ES modules, async/await, built-in fetch, node:test, AbortController and worker threads; not callback-first APIs." },
  { match: /express/i, note: "Express: Express 5 (async handlers whose rejected promises reach error middleware)." },
  { match: /typescript|^ts$/i, note: "TypeScript: current TypeScript (strict mode, satisfies, const type parameters, utility and template literal types)." },
  { match: /angular/i, note: "Angular: standalone components, signals, the built-in control flow (@if, @for), inject(); not NgModules-first or AngularJS." },
  { match: /vue/i, note: "Vue: Vue 3 with the Composition API, <script setup> and Pinia; not the Vue 2 Options API or Vuex." },
  { match: /nuxt/i, note: "Nuxt: Nuxt 3+ (server/ routes, useFetch/useAsyncData, auto-imports)." },
  { match: /python|django|fastapi|flask/i, note: "Python: Python 3.12+ with type hints, dataclasses, async/await; FastAPI/Django on current major versions." },
  { match: /^java$|spring/i, note: "Java: Java 21+ (records, sealed types, pattern matching, virtual threads); Spring Boot 3." },
  { match: /php|laravel/i, note: "PHP: PHP 8.3+ (typed properties, enums, readonly, match); Laravel 11+." },
  { match: /tailwind/i, note: "Tailwind CSS: v4 (CSS-first @theme configuration, no tailwind.config.js required)." },
  { match: /mongo/i, note: "MongoDB: current driver with async/await and the aggregation pipeline." },
];

/** A prompt rule telling the AI to stay on current versions, with specific notes for the given skills. */
export function modernRule(skills: string[]): string {
  const notes = NOTES.filter((n) => skills.some((s) => n.match.test(s.trim()))).map((n) => `- ${n.note}`);
  return (
    "CURRENCY: ask about and answer with the current stable version and today's recommended practices of each technology; avoid deprecated or legacy APIs unless the question is explicitly about migrating away from them." +
    (notes.length ? `\n${notes.join("\n")}` : "")
  );
}
