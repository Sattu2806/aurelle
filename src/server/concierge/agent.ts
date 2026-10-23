import "server-only";

import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

import type { ConciergeEvent, ConciergeRequest, UIAction } from "@/lib/concierge-protocol";

import { getCartView } from "../cart";
import { getCatalogue } from "../catalogue";
import { db } from "../db";
import { SHIPPING, SHIPPING_FREE_FROM } from "../orders";
import { localConcierge, narrate } from "./local";
import { allowedAmounts, systemPrompt, unknownAmounts } from "./prompt";
import { runTool, toolDefinitions, type TurnState } from "./tools";

const MAX_STEPS = 6;

/**
 * A request for the room to do something: show, compare, zoom, change, add, buy. If the model
 * answers one of these in words alone ("here they are side by side") it is describing an action
 * it never took, so that first answer is held back and the model is asked again, required to
 * call a tool.
 */
const ASKS_FOR_ACTION =
  /\b(show|see|compare|both|together|side by side|zoom|closer|rotate|turn|spin|change|switch|swap|add|bag|checkout|check out|buy|open|bring|take me)\b|\bin (rose|white|yellow)\b/i;
export const asksForAction = (text: string) => ASKS_FOR_ACTION.test(text);
const HISTORY = 14;

type Provider =
  | { name: "openai" | "gemini"; client: OpenAI; model: string; effort?: string }
  | { name: "local"; model?: undefined };

/**
 * OpenAI by default; Gemini through its OpenAI-compatible endpoint when only a Gemini key
 * is set (same code path, same function calling); a rule-based concierge with no key.
 */
export function provider(): Provider {
  const wanted = process.env.CONCIERGE_PROVIDER;
  if ((wanted === "openai" || !wanted) && process.env.OPENAI_API_KEY) {
    return {
      name: "openai",
      client: new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.OPENAI_BASE_URL || undefined }),
      model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
      effort: process.env.OPENAI_REASONING_EFFORT || "low",
    };
  }
  if ((wanted === "gemini" || !wanted) && process.env.GEMINI_API_KEY) {
    return {
      name: "gemini",
      client: new OpenAI({ apiKey: process.env.GEMINI_API_KEY, baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/" }),
      model: process.env.GEMINI_MODEL || "gemini-flash-lite-latest",
      effort: process.env.GEMINI_REASONING_EFFORT || "low",
    };
  }
  return { name: "local" };
}

type Usage = { input: number; output: number };

export async function* concierge(req: ConciergeRequest, sid: string): AsyncGenerator<ConciergeEvent> {
  const started = Date.now();
  const catalogue = await getCatalogue();
  const state: TurnState = {
    sid,
    catalogue,
    stage: req.context.stage,
    shown: req.context.shown.filter((s) => catalogue.some((p) => p.slug === s)).slice(-8),
    actions: [],
  };
  const lastUser = [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const p = provider();
  let reply = "";
  let usage: Usage | null = null;
  let used: string = p.name;

  if (p.name === "local") {
    for await (const ev of localConcierge(state, lastUser)) {
      if (ev.type === "text") reply += ev.delta;
      yield ev;
    }
  } else {
    try {
      for await (const ev of llmTurn(p, state, req)) {
        if (ev.type === "usage") {
          usage = ev.usage;
          continue;
        }
        if (ev.type === "text") reply += ev.delta;
        yield ev;
      }
    } catch (e) {
      // a quota or network failure must not leave the customer talking to nobody
      console.error("[concierge]", p.name, e instanceof Error ? e.message : e);
      if (reply) {
        yield { type: "text", delta: " Forgive me, I lost my thread for a moment." };
      } else if (state.actions.length) {
        // the model already moved the showroom; say what is on screen rather than redo it
        used = `${p.name}->local`;
        const line = narrate(state);
        reply = line;
        yield { type: "text", delta: line };
      } else {
        used = `${p.name}->local`;
        for await (const ev of localConcierge(state, lastUser)) {
          if (ev.type === "text") reply += ev.delta;
          yield ev;
        }
      }
    }
    // the price guard: every rupee figure must be a real price, a bag total or the customer's own budget
    if (reply) {
      const cart = await getCartView(sid);
      const allowed = allowedAmounts(catalogue, cart, req.messages.map((m) => m.content).join(" "));
      allowed.add(SHIPPING);
      allowed.add(SHIPPING_FREE_FROM);
      const prices = catalogue.flatMap((x) => x.variants.map((v) => v.price));
      for (const a of prices) for (const b of prices) allowed.add(a + b);
      const bad = unknownAmounts(reply, allowed);
      if (bad.length) {
        console.warn("[concierge] price guard caught", bad);
        const fixed = await rewritePrices(p, reply, catalogue).catch(() => null);
        if (fixed && unknownAmounts(fixed, allowed).length === 0) {
          reply = fixed;
          yield { type: "replace", text: fixed };
        } else {
          reply = reply.replace(/(?:₹|rs\.?\s|inr\s)\s*[\d,]+/gi, (m) => (bad.includes(Number(m.replace(/[^\d]/g, ""))) ? "(see the price on screen)" : m));
          yield { type: "replace", text: reply };
        }
      }
    }
  }

  if (!reply.trim()) {
    const fallback = state.actions.length ? "Here you are." : "Could you tell me a little more about what you have in mind?";
    reply = fallback;
    yield { type: "text", delta: fallback };
  }
  yield { type: "done", provider: used, model: p.model };

  await db.conciergeTurn
    .create({
      data: {
        sid,
        message: lastUser.slice(0, 2000),
        reply: reply.slice(0, 4000),
        actions: state.actions.map(describe),
        provider: used,
        model: p.model ?? null,
        latencyMs: Date.now() - started,
        inputTokens: usage?.input ?? null,
        outputTokens: usage?.output ?? null,
      },
    })
    .catch((e) => console.error("[concierge] log", e));
}

function describe(a: UIAction) {
  if (a.type === "bag") return { type: a.type, count: a.cart.count, subtotal: a.cart.subtotal };
  return a;
}

type LlmEvent = ConciergeEvent | { type: "usage"; usage: Usage };

type CallAcc = { id: string; name: string; args: string; extra?: unknown };

export async function* llmTurn(p: Extract<Provider, { client: OpenAI }>, state: TurnState, req: ConciergeRequest): AsyncGenerator<LlmEvent> {
  const cart = await getCartView(state.sid);
  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt({ catalogue: state.catalogue, stage: state.stage, shown: state.shown, cart }) },
    ...req.messages.slice(-HISTORY).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }) as ChatCompletionMessageParam),
  ];
  const tools = toolDefinitions(state.catalogue.map((x) => x.slug));
  const usage: Usage = { input: 0, output: 0 };
  let said = "";
  const lastUser = [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  let hold = asksForAction(lastUser); // the first answer waits until we know it acted
  let forced = false;

  for (let step = 0; step < MAX_STEPS; step++) {
    const request = (effort?: string) =>
      p.client.chat.completions.create({
        model: p.model,
        messages,
        tools,
        tool_choice: forced ? "required" : "auto",
        stream: true,
        stream_options: { include_usage: true },
        ...(effort ? { reasoning_effort: effort as "low" } : {}),
      });
    let stream;
    try {
      stream = await request(p.effort);
    } catch (e) {
      // some models reject a reasoning setting: ask again without it
      if (!p.effort || (e as { status?: number }).status !== 400) throw e;
      p.effort = undefined;
      stream = await request();
    }
    let text = "";
    const held: string[] = [];
    const calls = new Map<number, CallAcc>();
    for await (const chunk of stream) {
      if (chunk.usage) {
        usage.input += chunk.usage.prompt_tokens ?? 0;
        usage.output += chunk.usage.completion_tokens ?? 0;
      }
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;
      if (delta.content) {
        // keep sentences from separate steps apart
        const piece = text === "" && said && !/\s$/.test(said) ? ` ${delta.content}` : delta.content;
        text += delta.content;
        if (hold) {
          held.push(piece);
          continue;
        }
        said += piece;
        yield { type: "text", delta: piece };
      }
      for (const tc of delta.tool_calls ?? []) {
        // OpenAI numbers parallel calls with `index`; Gemini's compatible endpoint leaves it out
        // and sends each call whole, so fall back to the call id
        let key: number;
        if (typeof tc.index === "number") key = tc.index;
        else if (tc.id && ![...calls.values()].some((c) => c.id === tc.id)) key = calls.size;
        else key = Math.max(0, calls.size - 1);
        const acc = calls.get(key) ?? { id: "", name: "", args: "" };
        if (tc.id) acc.id = tc.id;
        if (tc.function?.name) acc.name += tc.function.name;
        if (tc.function?.arguments) acc.args += tc.function.arguments;
        // Gemini attaches thought signatures here and expects them back on the next request
        const extra = (tc as unknown as { extra_content?: unknown }).extra_content;
        if (extra) acc.extra = extra;
        calls.set(key, acc);
      }
    }
    if (hold) {
      hold = false;
      if (calls.size === 0 && !forced) {
        // words without an action: ask again, this time a tool call is required
        forced = true;
        step--;
        continue;
      }
      for (const piece of held) {
        said += piece;
        yield { type: "text", delta: piece };
      }
    }
    forced = false;
    if (calls.size === 0) break;
    const list = [...calls.values()].map((c, i) => ({ ...c, id: c.id || `call_${step}_${i}` }));
    messages.push({
      role: "assistant",
      content: text || null,
      tool_calls: list.map((c) => ({
        id: c.id,
        type: "function" as const,
        function: { name: c.name, arguments: c.args || "{}" },
        ...(c.extra ? { extra_content: c.extra } : {}),
      })),
    } as ChatCompletionMessageParam);
    for (const c of list) {
      const before = state.actions.length;
      const result = await runTool(state, c.name, c.args);
      for (const action of state.actions.slice(before)) yield { type: "action", action };
      messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(result) });
    }
  }
  yield { type: "usage", usage };
}

async function rewritePrices(p: Extract<Provider, { client: OpenAI }>, reply: string, catalogue: Awaited<ReturnType<typeof getCatalogue>>) {
  const prices = catalogue.map((x) => `${x.name}: ${x.variants.map((v) => `${v.metal} ₹${v.price.toLocaleString("en-IN")}`).join(", ")}`).join("\n");
  const res = await p.client.chat.completions.create({
    model: p.model,
    messages: [
      { role: "system", content: "Correct the rupee figures in the text so every price matches the price list exactly. Change nothing else. Reply with the corrected text only." },
      { role: "user", content: `Price list:\n${prices}\n\nText:\n${reply}` },
    ],
  });
  return res.choices[0]?.message?.content?.trim() || null;
}
