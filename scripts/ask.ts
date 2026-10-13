/**
 * Talk to the concierge from the terminal, without the browser: prints the reply and the
 * validated actions for each turn, carrying the stage forward the way the showroom would.
 *
 *   npx tsx --conditions=react-server scripts/ask.ts "a gold necklace for my wife" "zoom into the pendant"
 */
import "dotenv/config";

import type { ChatMessage, StageContext, UIAction } from "../src/lib/concierge-protocol";
import { concierge } from "../src/server/concierge/agent";

const sid = `cli-${Math.random().toString(36).slice(2, 8)}`;

function applyAction(stage: StageContext, shown: string[], a: UIAction): StageContext {
  if (a.type === "product") {
    shown.push(a.slug);
    return { mode: "product", slug: a.slug, metal: a.metal };
  }
  if (a.type === "metal") return { ...stage, metal: a.metal };
  if (a.type === "compare") {
    shown.push(...a.slugs);
    return { mode: "compare", compare: a.slugs };
  }
  if (a.type === "collection") return { mode: "collection", category: a.filter.category };
  if (a.type === "view" && a.op === "focus") return { ...stage, focus: a.target };
  if (a.type === "checkout") return { mode: "checkout" };
  if (a.type === "home") return { mode: "home" };
  return stage;
}

async function main() {
  const messages: ChatMessage[] = [];
  let stage: StageContext = { mode: "home" };
  const shown: string[] = [];
  for (const text of process.argv.slice(2)) {
    messages.push({ role: "user", content: text });
    const t0 = Date.now();
    let reply = "";
    const actions: string[] = [];
    let provider = "";
    for await (const ev of concierge({ messages, context: { stage, shown: [...shown] } }, sid)) {
      if (ev.type === "text") reply += ev.delta;
      else if (ev.type === "replace") reply = ev.text;
      else if (ev.type === "action") {
        stage = applyAction(stage, shown, ev.action);
        const a = ev.action as Record<string, unknown>;
        actions.push([a.type, a.slug, a.op, a.target, a.metal, (a.slugs as string[] | undefined)?.join("+")].filter(Boolean).join(":"));
      } else if (ev.type === "done") provider = `${ev.provider}${ev.model ? `/${ev.model}` : ""}`;
      else if (ev.type === "error") reply += `[error ${ev.message}]`;
    }
    messages.push({ role: "assistant", content: reply.trim() });
    console.log(`\n> ${text}   (${((Date.now() - t0) / 1000).toFixed(1)}s, ${provider})\n  ${reply.trim()}\n  actions: ${actions.join(" | ") || "-"}`);
  }
  process.exit(0);
}

void main();
