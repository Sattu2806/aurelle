import { WPM } from "./beats.mjs";

/** How long a beat runs: its words at WPM, a breath after, never shorter than 3 s. */
export function seconds(b) {
  const words = b.say.trim() ? b.say.trim().split(/\s+/).length : 0;
  return Math.max(b.min ?? 3, words ? (words / WPM) * 60 + 0.9 : 0);
}
