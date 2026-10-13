import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { spoken } = await import("./voice");

describe("spoken", () => {
  it("reads rupees the Indian way", () => {
    expect(spoken("₹48,500 in yellow gold")).toBe("48,500 rupees in yellow gold");
    expect(spoken("under ₹1,00,000")).toBe("under 1 lakh rupees");
    expect(spoken("₹1,25,000")).toBe("1 lakh 25 thousand rupees");
    expect(spoken("₹2,15,750")).toBe("2 lakh 15 thousand 750 rupees");
    expect(spoken("₹1,20,00,000")).toBe("1 crore 20 lakh rupees");
    expect(spoken("Rs. 9,999")).toBe("9,999 rupees");
  });
  it("says carats and the house name", () => {
    expect(spoken("polished 18k gold")).toBe("polished 18-carat gold");
    expect(spoken("Welcome to Aurelle.")).toBe("Welcome to Orelle.");
  });
});
