import { createElement, useEffect, useState, type ElementType } from "react";

/**
 * Text that resolves from random glyphs into its final value, left to right.
 * Every instance shares one requestAnimationFrame loop that rewrites text at
 * most 20 times per second and stops as soon as nothing is decoding.
 */
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<>/\\|=+*#%";
const TICK_MS = 50;
const DURATION_MS = 420;

type Job = { text: string; start: number; set: (value: string) => void };
const jobs = new Set<Job>();
let frame = 0;
let lastTick = 0;

const scramble = (text: string, progress: number) => {
  const resolved = Math.floor(text.length * progress);
  let output = text.slice(0, resolved);
  for (let index = resolved; index < text.length; index++) {
    const char = text[index];
    output += char.trim() ? GLYPHS[(Math.random() * GLYPHS.length) | 0] : char;
  }
  return output;
};

const loop = (now: number) => {
  if (now - lastTick >= TICK_MS || now < lastTick) {
    lastTick = now;
    for (const job of jobs) {
      if (job.start < 0) job.start = now;
      const progress = Math.min(1, (now - job.start) / DURATION_MS);
      job.set(progress >= 1 ? job.text : scramble(job.text, progress));
      if (progress >= 1) jobs.delete(job);
    }
  }
  frame = jobs.size ? requestAnimationFrame(loop) : 0;
};

const reducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useDecrypt(text: string) {
  const [value, setValue] = useState(text);
  useEffect(() => {
    if (reducedMotion() || !text) {
      setValue(text);
      return;
    }
    // Timed from its first frame, on the frame clock.
    const job: Job = { text, start: -1, set: setValue };
    setValue(scramble(text, 0));
    jobs.add(job);
    if (!frame) frame = requestAnimationFrame(loop);
    return () => {
      jobs.delete(job);
      if (!jobs.size && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
  }, [text]);
  return value;
}

export function Decrypt({ text, as = "span", className }: { text: string; as?: ElementType; className?: string }) {
  const value = useDecrypt(text);
  // Screen readers get the final text, never the glyph noise.
  return createElement(as, { className, "aria-label": text },
    createElement("span", { "aria-hidden": true }, value));
}
