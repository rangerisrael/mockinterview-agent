"use client";

import { motion } from "framer-motion";
import { ClipboardCheck, FileText, Lightbulb, Timer } from "lucide-react";
import { MascotSays } from "@/components/Mascot";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { DISTANCE, fadeUp, staggerContainer, transition, useReduceMotion } from "@/lib/motion";

/**
 * A fictional resume for "Try sample resume". Every detail is a placeholder: no real person or company.
 * The 555-01xx phone range and example.com domain are reserved for fiction and documentation.
 */
export const SAMPLE_RESUME = `Sam Taylor
Full-Stack Engineer (Node.js, React, TypeScript)
sam.taylor@example.com | (555) 010-0142 | Remote

SUMMARY
Full-stack engineer with 5 years of experience building data-heavy web products. Comfortable owning features from the database to the UI, with a focus on Node.js services, React front ends and reliable event pipelines.

SKILLS
TypeScript, JavaScript, Node.js, Express, React, Next.js, PostgreSQL, MongoDB, Redis, Kafka, REST, GraphQL, Docker, AWS (ECS, S3, SQS), Jest, Playwright, CI/CD with GitHub Actions

EXPERIENCE
Software Engineer II, Example Logistics Co. (fictional) | 2022 - Present
- Rebuilt the shipment-event ingestion service in Node.js with Kafka, raising throughput from 6k to 25k events/sec and cutting p95 latency by 40%.
- Led the move of a legacy jQuery dashboard to React and TypeScript; page load time dropped from 4.1s to 1.6s.
- Introduced contract tests between 6 services, reducing integration incidents by about a third.
- Mentored 2 junior engineers and ran the team's weekly code review session.

Software Engineer, Sample Retail Inc. (fictional) | 2020 - 2022
- Built the checkout API in Express and PostgreSQL handling 1.2M orders a month.
- Added Redis caching to the product catalog, cutting database load by 55% during sales.
- Shipped an accessible design-system component library used by 4 product teams.

EDUCATION
B.S. Computer Science, State University (placeholder) | 2020

PROJECTS
- Open-source CLI that converts OpenAPI specs into typed API clients (TypeScript).`;

const heroContainer = staggerContainer(0.06, 0.02);
const heroItem = fadeUp;

const TRUST = [
  { icon: Timer, label: "45-sec setup" },
  { icon: FileText, label: "Tailored to your resume" },
  { icon: ClipboardCheck, label: "STAR rubric scoring" },
];

/** Large display heading, subcopy and trust chips for the upload step. */
export function Hero() {
  return (
    <motion.div variants={heroContainer} initial="hidden" animate="show" className="space-y-5">
      <motion.div variants={heroItem}>
        <MascotSays pose="wave">Hi, I&apos;m Mate! Ready to practice?</MascotSays>
      </motion.div>
      <motion.h1
        variants={heroItem}
        className="font-display text-[2.35rem] font-semibold leading-[1.05] tracking-[-0.025em] text-fg sm:text-5xl lg:text-[3.5rem]"
      >
        Practice the interview <span className="text-brand">before the real one</span>
      </motion.h1>
      <motion.p variants={heroItem} className="max-w-xl text-base text-muted-foreground sm:text-lg">
        Upload your resume and get technical and behavioral questions based on your own experience, with scored feedback.
      </motion.p>
      <motion.ul variants={heroItem} className="flex flex-wrap gap-2" aria-label="Highlights">
        {TRUST.map(({ icon: Icon, label }) => (
          <li key={label}>
            <Badge variant="outline" className="h-8 gap-1.5 bg-surface px-3 text-[13px] font-medium text-fg shadow-xs">
              <Icon className="size-3.5! text-brand" aria-hidden="true" />
              {label}
            </Badge>
          </li>
        ))}
      </motion.ul>
    </motion.div>
  );
}

const SCORES = [
  { label: "Clarity & Structure", value: 92 },
  { label: "Technical Depth", value: 85 },
  { label: "Quantified Impact", value: 78 },
];

function ScoreBar({ label, value, delay }: { label: string; value: number; delay: number }) {
  const reduce = useReduceMotion();
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="text-fg">{label}</span>
        <span className="font-mono text-xs font-semibold tabular-nums text-warning">{value}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-amber-soft ring-1 ring-amber/15 ring-inset" aria-hidden="true">
        <motion.div
          className="h-full rounded-full bg-amber"
          initial={reduce ? false : { width: 0 }}
          animate={{ width: `${value}%` }}
          transition={{ ...transition.slow, delay }}
          style={reduce ? { width: `${value}%` } : undefined}
        />
      </div>
    </div>
  );
}

/**
 * Sample of what a session looks like: a question, scored feedback and a coach note.
 * Static product-UI preview (not real data), labeled as a sample.
 */
export function SessionPreview() {
  return (
    <motion.section
      aria-labelledby="preview-title"
      initial={{ opacity: 0, y: DISTANCE.md }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...transition.slow, delay: 0.12 }}
    >
      <Card className="gap-0 overflow-hidden py-0 shadow-[var(--card-shadow)]">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <h2 id="preview-title" className="font-display text-base font-semibold tracking-tight">
              Your session preview
            </h2>
            <p className="text-xs text-muted-foreground">What you get after setup</p>
          </div>
          <Badge variant="outline" className="border-amber/40 bg-amber-soft text-warning">
            Sample
          </Badge>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {/* Question */}
          <div className="rounded-xl border border-border bg-surface-2/60 p-4">
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="text-brand">Technical · System design</span>
              <span className="text-muted-foreground normal-case tracking-normal">Q1 of 5</span>
            </div>
            <Progress value={20} className="mt-2.5 h-1 bg-border" aria-label="Question 1 of 5" />
            <blockquote className="mt-3 font-display text-[1.05rem] font-medium leading-snug text-fg sm:text-lg">
              &ldquo;How would you scale a Node.js ingestion pipeline to 40k events/sec, and how would you handle backpressure when
              downstream consumers fall behind?&rdquo;
            </blockquote>
          </div>

          {/* Scored feedback */}
          <div>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Scored feedback</p>
                <p className="mt-0.5 font-display text-4xl font-semibold leading-none tracking-tight text-fg">
                  8.6<span className="ml-1 text-base font-medium text-muted-foreground">/ 10</span>
                </p>
              </div>
              <Badge variant="outline" className="border-success/30 bg-success/10 text-success">
                Strong answer
              </Badge>
            </div>
            <div className="mt-4 space-y-3">
              {SCORES.map((s, i) => (
                <ScoreBar key={s.label} {...s} delay={0.25 + i * 0.08} />
              ))}
            </div>
          </div>

          {/* Coach note (left out of the condensed mobile preview) */}
          <div className="hidden gap-3 rounded-xl border border-amber/25 bg-amber-soft p-4 text-sm sm:flex">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-amber shadow-xs" aria-hidden="true">
              <Lightbulb className="size-4" />
            </span>
            <p className="text-fg">
              <span className="font-semibold">Coach note.</span> Clear structure and a solid queueing plan. Add one number: how much
              did p95 latency drop once you introduced the buffer?
            </p>
          </div>

          <p className="text-center text-xs text-muted-foreground">Sample preview. Your questions come from your own resume.</p>
        </div>
      </Card>
    </motion.section>
  );
}
