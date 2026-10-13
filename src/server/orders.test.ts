import { afterAll, describe, expect, it } from "vitest";

import { restock, sid } from "../../test/helpers";
import { addToCart, getCartView } from "./cart";
import { db } from "./db";
import { createOrder, markPaid, shippingFor } from "./orders";

const contact = {
  name: "Asha Rao",
  email: "asha@example.com",
  phone: "",
  address: { line1: "12 Rampart Row", line2: "", city: "Mumbai", state: "Maharashtra", postcode: "400001", country: "India" },
};

afterAll(restock);

describe("orders", () => {
  it("prices from the database and snapshots each line", async () => {
    const who = sid();
    await addToCart(who, "mira-earrings", "yellow", 2);
    const order = await createOrder(who, contact, "demo");
    expect(order.subtotal).toBe(77000);
    expect(order.shipping).toBe(0);
    expect(order.items[0]).toMatchObject({ productSlug: "mira-earrings", unitPrice: 38500, quantity: 2, metal: "yellow" });
    expect(order.status).toBe("pending");
  });

  it("takes stock, empties the bag and is idempotent when paid", async () => {
    const who = sid();
    await addToCart(who, "aurora-necklace", "rose", 1);
    const before = await db.variant.findUniqueOrThrow({ where: { sku: "AUR-NK-R" } });
    const order = await createOrder(who, contact, "demo");
    await markPaid(order.id);
    await markPaid(order.id);
    const after = await db.variant.findUniqueOrThrow({ where: { sku: "AUR-NK-R" } });
    expect(after.stock).toBe(before.stock - 1);
    expect((await getCartView(who)).count).toBe(0);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
  });

  it("leaves made-to-order stock at zero", async () => {
    const who = sid();
    await addToCart(who, "aurora-necklace", "white", 1);
    const order = await createOrder(who, contact, "demo");
    await markPaid(order.id);
    expect((await db.variant.findUniqueOrThrow({ where: { sku: "AUR-NK-W" } })).stock).toBe(0);
  });

  it("refuses an empty bag", async () => {
    await expect(createOrder(sid(), contact, "demo")).rejects.toThrow(/empty/);
  });

  it("charges delivery only on small orders", () => {
    expect(shippingFor(20000)).toBe(750);
    expect(shippingFor(25000)).toBe(0);
  });
});
