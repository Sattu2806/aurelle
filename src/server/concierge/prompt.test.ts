import { describe, expect, it } from "vitest";

import { parseAmounts, unknownAmounts } from "./prompt";

describe("rupee amounts", () => {
  it("reads the ways people write a budget", () => {
    expect(parseAmounts("under 50k")).toContain(50000);
    expect(parseAmounts("about 1.5 lakh")).toContain(150000);
    expect(parseAmounts("₹48,500 please")).toContain(48500);
    expect(parseAmounts("Rs 2,85,000")).toContain(285000);
    expect(parseAmounts("my budget is 80000")).toContain(80000);
  });

  it("flags only the figures that are not allowed", () => {
    const allowed = new Set([48500, 285000]);
    expect(unknownAmounts("The Aurora is ₹48,500 and the Célestine ₹2,85,000.", allowed)).toEqual([]);
    expect(unknownAmounts("It is only ₹45,000 today.", allowed)).toEqual([45000]);
  });
});
