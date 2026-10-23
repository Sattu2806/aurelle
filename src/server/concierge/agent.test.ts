import type OpenAI from "openai";
import { describe, expect, it } from "vitest";

import type { ConciergeEvent } from "@/lib/concierge-protocol";

import { turnState } from "../../../test/helpers";
import { llmTurn } from "./agent";

type Chunk = { choices: { delta: Record<string, unknown> }[]; usage?: { prompt_tokens: number; completion_tokens: number } };

/** A scripted OpenAI-compatible client: one list of stream chunks per request. */
function fakeClient(script: Chunk[][]) {
  const requests: unknown[] = [];
  const client = {
    chat: {
      completions: {
        create: async (body: unknown) => {
          requests.push(JSON.parse(JSON.stringify(body)));
          const chunks = script.shift() ?? [];
          return (async function* () {
            for (const c of chunks) yield c;
          })();
        },
      },
    },
  } as unknown as OpenAI;
  return { client, requests };
}

const call = (id: string, name: string, args: object, extra?: object) => ({
  choices: [{ delta: { tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) }, ...(extra ? { extra_content: extra } : {}) }] } }],
});

describe("the tool loop", () => {
  it("never lets words stand in for an action: a request answered without a tool is asked again with one required", async () => {
    const { client, requests } = fakeClient([
      [{ choices: [{ delta: { content: "Here they are, side by side." } }] }],
      [call("c1", "compare_products", { slugs: ["aurora-necklace", "celestine-necklace"] })],
      [{ choices: [{ delta: { content: "Here they are, side by side." } }] }],
    ]);
    const state = await turnState();
    const events: ConciergeEvent[] = [];
    for await (const ev of llmTurn({ name: "gemini", client, model: "fake" }, state, { messages: [{ role: "user", content: "Show me both together." }], context: { stage: { mode: "product", slug: "celestine-necklace" }, shown: ["aurora-necklace", "celestine-necklace"] } })) {
      if (ev.type !== "usage") events.push(ev);
    }
    expect(requests.map((r) => (r as { tool_choice: string }).tool_choice)).toEqual(["auto", "required", "auto"]);
    expect(events.filter((e) => e.type === "action").map((e) => (e as { action: { type: string } }).action.type)).toEqual(["compare"]);
    // the unbacked first answer was never shown
    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toBe("Here they are, side by side.");
  });

  it("passes a plain question straight through", async () => {
    const { client, requests } = fakeClient([[{ choices: [{ delta: { content: "It is 18 carat gold." } }] }]]);
    const state = await turnState();
    const out: string[] = [];
    for await (const ev of llmTurn({ name: "gemini", client, model: "fake" }, state, { messages: [{ role: "user", content: "What is it made of?" }], context: { stage: { mode: "home" }, shown: [] } })) {
      if (ev.type === "text") out.push(ev.delta);
    }
    expect(requests).toHaveLength(1);
    expect(out.join("")).toBe("It is 18 carat gold.");
  });

  it("keeps Gemini's parallel calls apart (they arrive without an index) and echoes thought signatures", async () => {
    const sig = { google: { thought_signature: "abc" } };
    const { client, requests } = fakeClient([
      [call("c1", "show_collection", { category: "necklaces" }, sig), call("c2", "show_product", { slug: "aurora-necklace" })],
      [{ choices: [{ delta: { content: "Here is the Aurora." } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }],
    ]);
    const state = await turnState();
    const events: ConciergeEvent[] = [];
    for await (const ev of llmTurn({ name: "gemini", client, model: "fake" }, state, { messages: [{ role: "user", content: "a gold necklace" }], context: { stage: { mode: "home" }, shown: [] } })) {
      if (ev.type !== "usage") events.push(ev);
    }
    expect(events.filter((e) => e.type === "action").map((e) => (e as { action: { type: string } }).action.type)).toEqual(["collection", "product"]);
    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toBe("Here is the Aurora.");
    const second = requests[1] as { messages: { role: string; tool_calls?: { id: string; extra_content?: unknown }[]; tool_call_id?: string }[] };
    const assistant = second.messages.find((m) => m.role === "assistant")!;
    expect(assistant.tool_calls?.map((t) => t.id)).toEqual(["c1", "c2"]);
    expect(assistant.tool_calls?.[0].extra_content).toEqual(sig);
    expect(second.messages.filter((m) => m.role === "tool").map((m) => m.tool_call_id)).toEqual(["c1", "c2"]);
  });

  it("returns validation errors to the model instead of acting", async () => {
    const { client, requests } = fakeClient([
      [call("c1", "show_product", { slug: "emerald-tiara" })],
      [{ choices: [{ delta: { content: "We don't have a tiara." } }] }],
    ]);
    const state = await turnState();
    for await (const ev of llmTurn({ name: "openai", client, model: "fake" }, state, { messages: [{ role: "user", content: "a tiara" }], context: { stage: { mode: "home" }, shown: [] } })) void ev;
    expect(state.actions).toHaveLength(0);
    const toolMsg = (requests[1] as { messages: { role: string; content: string }[] }).messages.find((m) => m.role === "tool")!;
    expect(JSON.parse(toolMsg.content).error).toMatch(/No piece "emerald-tiara"/);
  });

  it("stops after a bounded number of steps", async () => {
    const loop = Array.from({ length: 10 }, (_, i) => [call(`c${i}`, "search_catalogue", {})]);
    const { client, requests } = fakeClient(loop);
    const state = await turnState();
    for await (const ev of llmTurn({ name: "openai", client, model: "fake" }, state, { messages: [{ role: "user", content: "hi" }], context: { stage: { mode: "home" }, shown: [] } })) void ev;
    expect(requests.length).toBe(6);
  });
});
