import { describe, expect, it } from "vitest";

import type { UIAction } from "@/lib/concierge-protocol";

import { turnState } from "../../../test/helpers";
import { getCartView } from "../cart";
import { localConcierge } from "./local";
import type { TurnState } from "./tools";

async function turn(state: TurnState, text: string) {
  const before = state.actions.length;
  let reply = "";
  for await (const ev of localConcierge(state, text)) if (ev.type === "text") reply += ev.delta;
  return { reply: reply.trim(), actions: state.actions.slice(before) as UIAction[] };
}

describe("the offline concierge plays the showroom script", () => {
  it("from a gold necklace to checkout", async () => {
    const s = await turnState();

    let t = await turn(s, "I'm looking for a gold necklace for my wife.");
    expect(t.actions.map((a) => a.type)).toEqual(["collection", "product"]);
    expect(t.actions[1]).toMatchObject({ slug: "aurora-necklace", metal: "yellow" });
    expect(t.reply).toContain("₹48,500");
    expect(t.reply).toContain("for your wife");

    t = await turn(s, "Can you zoom into the pendant?");
    expect(t.actions).toEqual([{ type: "view", slug: "aurora-necklace", op: "focus", target: "pendant" }]);

    t = await turn(s, "Do you have something with diamonds?");
    expect(t.actions.at(-1)).toMatchObject({ type: "product", slug: "celestine-necklace" });
    expect(t.reply).toContain("₹2,85,000");

    t = await turn(s, "Show me both together.");
    expect(t.actions).toEqual([{ type: "compare", slugs: ["aurora-necklace", "celestine-necklace"] }]);

    t = await turn(s, "Show me the Aurora in rose gold");
    expect(t.actions.at(-1)).toMatchObject({ type: "product", slug: "aurora-necklace", metal: "rose" });

    t = await turn(s, "Add this to my cart");
    expect(t.actions[0]).toMatchObject({ type: "bag" });
    const bag = await getCartView(s.sid);
    expect(bag.lines.map((l) => [l.slug, l.metal])).toEqual([["aurora-necklace", "rose"]]);

    t = await turn(s, "I'm ready to buy");
    expect(t.actions).toEqual([{ type: "checkout" }]);
    expect(t.reply).toMatch(/confirm the payment yourself/);
  });

  it("filters by budget", async () => {
    const s = await turnState();
    const t = await turn(s, "something under ₹50,000");
    expect(t.actions[0]).toMatchObject({ type: "collection", filter: { maxPrice: 50000 } });
  });

  it("turns, spins and resets the piece on stage", async () => {
    const s = await turnState({ mode: "product", slug: "heure-watch", metal: "yellow" });
    expect((await turn(s, "rotate it")).actions[0]).toMatchObject({ op: "rotate", direction: "right", degrees: 90 });
    expect((await turn(s, "show me the back")).actions[0]).toMatchObject({ op: "rotate", degrees: 180 });
    expect((await turn(s, "zoom into the dial")).actions[0]).toMatchObject({ op: "focus", target: "dial" });
    expect((await turn(s, "spin it")).actions[0]).toMatchObject({ op: "spin" });
    expect((await turn(s, "reset the view")).actions[0]).toMatchObject({ op: "reset" });
  });

  it("offers white gold when asked for silver", async () => {
    const s = await turnState({ mode: "product", slug: "aurora-necklace", metal: "yellow" });
    const t = await turn(s, "do you have it in silver?");
    expect(t.actions[0]).toMatchObject({ type: "metal", metal: "white" });
    expect(t.reply).toMatch(/don't work in silver/);
  });

  it("suggests something not yet seen", async () => {
    const s = await turnState({ mode: "product", slug: "solene-ring", metal: "platinum" }, ["solene-ring"]);
    const t = await turn(s, "show me something different");
    expect(t.actions[0]).toMatchObject({ type: "product", slug: "vela-band" });
  });
});
