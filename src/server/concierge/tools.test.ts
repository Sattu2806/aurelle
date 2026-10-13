import { describe, expect, it } from "vitest";

import { turnState } from "../../../test/helpers";
import { runTool } from "./tools";

describe("concierge tools: everything the model asks for is validated", () => {
  it("rejects a piece that does not exist and lists the real ones", async () => {
    const s = await turnState();
    const r = await runTool(s, "show_product", JSON.stringify({ slug: "diamond-tiara" }));
    expect(r.error).toMatch(/No piece "diamond-tiara".*aurora-necklace/);
    expect(s.actions).toHaveLength(0);
  });

  it("rejects a metal the piece is not made in", async () => {
    const s = await turnState();
    const r = await runTool(s, "show_product", JSON.stringify({ slug: "aurora-necklace", metal: "platinum" }));
    expect(r.error).toMatch(/not platinum/);
  });

  it("rejects malformed arguments", async () => {
    const s = await turnState();
    expect((await runTool(s, "show_product", "{not json")).error).toMatch(/JSON/);
    expect((await runTool(s, "control_view", JSON.stringify({ action: "fly" }))).error).toMatch(/Invalid arguments/);
    expect((await runTool(s, "launch_rocket", "{}")).error).toMatch(/Unknown tool/);
  });

  it("moves the camera only to parts the model really has", async () => {
    const s = await turnState({ mode: "product", slug: "aurora-necklace", metal: "yellow" });
    expect((await runTool(s, "control_view", JSON.stringify({ action: "focus", target: "pendant" }))).ok).toBe(true);
    expect((await runTool(s, "control_view", JSON.stringify({ action: "focus", target: "diamond" }))).error).toMatch(/Focus ids/);
    expect(s.actions).toEqual([{ type: "view", slug: "aurora-necklace", op: "focus", target: "pendant" }]);
  });

  it("needs a piece on stage before it can move the camera", async () => {
    const s = await turnState({ mode: "home" });
    expect((await runTool(s, "control_view", JSON.stringify({ action: "rotate" }))).error).toMatch(/show_product/);
  });

  it("keeps the turn's stage current, so 'this' follows the conversation", async () => {
    const s = await turnState();
    await runTool(s, "show_product", JSON.stringify({ slug: "celestine-necklace" }));
    await runTool(s, "select_metal", JSON.stringify({ metal: "rose" }));
    expect(s.stage).toMatchObject({ mode: "product", slug: "celestine-necklace", metal: "rose" });
    expect(s.actions.map((a) => a.type)).toEqual(["product", "metal"]);
  });

  it("filters the collection server-side and reports what it showed", async () => {
    const s = await turnState();
    const r = await runTool(s, "show_collection", JSON.stringify({ max_price: 50000 }));
    expect(r.shown).toBe(2);
    expect(s.actions[0]).toMatchObject({ type: "collection", slugs: expect.arrayContaining(["aurora-necklace", "mira-earrings"]) });
  });

  it("adds the piece on stage in the metal on stage, and caps at stock", async () => {
    const s = await turnState({ mode: "product", slug: "riviere-bracelet", metal: "white" });
    const r = await runTool(s, "add_to_bag", "{}");
    expect(r.added).toBe("Rivière Tennis Bracelet, White gold");
    // only one white-gold Rivière is in stock
    expect((await runTool(s, "add_to_bag", "{}")).error).toMatch(/at most|only/);
  });

  it("will not open checkout on an empty bag", async () => {
    const s = await turnState();
    expect((await runTool(s, "go_to_checkout", "{}")).error).toMatch(/empty/);
    expect(s.actions).toHaveLength(0);
  });

  it("has no tool that can take payment", async () => {
    const { toolDefinitions } = await import("./tools");
    const names = toolDefinitions(["x"]).map((t) => t.function.name);
    expect(names).not.toContain("place_order");
    expect(names.some((n) => /pay|charge|order/.test(n))).toBe(false);
  });
});
