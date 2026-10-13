import { describe, expect, it } from "vitest";

import { getCatalogue, searchProducts } from "./catalogue";

describe("searchProducts", () => {
  it("prices a budget against the cheapest metal", async () => {
    const all = await getCatalogue();
    const under = searchProducts(all, { maxPrice: 50000 }).map((p) => p.slug);
    expect(under.sort()).toEqual(["aurora-necklace", "mira-earrings"]);
  });

  it("filters by stone and category together", async () => {
    const all = await getCatalogue();
    expect(searchProducts(all, { category: "necklaces", gemstone: "diamond" }).map((p) => p.slug)).toEqual(["celestine-necklace"]);
    expect(searchProducts(all, { category: "necklaces", gemstone: "none" }).map((p) => p.slug)).toEqual(["aurora-necklace"]);
  });

  it("only offers pieces made in the metal asked for", async () => {
    const all = await getCatalogue();
    expect(searchProducts(all, { metal: "platinum" }).map((p) => p.slug)).toEqual(["solene-ring"]);
  });

  it("filters by occasion tag", async () => {
    const all = await getCatalogue();
    const anniversary = searchProducts(all, { tag: "anniversary" }).map((p) => p.slug);
    expect(anniversary).toContain("solene-ring");
    expect(anniversary).not.toContain("stella-studs");
  });

  it("sorts by price", async () => {
    const all = await getCatalogue();
    const asc = searchProducts(all, { sort: "price_asc" }).map((p) => p.priceFrom);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
  });

  it("leads each piece with its house metal", async () => {
    const all = await getCatalogue();
    expect(all.find((p) => p.slug === "solene-ring")?.defaultMetal).toBe("platinum");
    expect(all.find((p) => p.slug === "celestine-necklace")?.defaultMetal).toBe("white");
  });
});
