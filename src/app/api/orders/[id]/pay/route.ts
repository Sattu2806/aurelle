import { db } from "@/server/db";
import { markPaid } from "@/server/orders";
import { getSid } from "@/server/session";
import { paymentMode } from "@/server/stripe";

export const dynamic = "force-dynamic";

/** Demo mode only: confirms a pending order without a card. Disabled the moment Stripe is configured. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (paymentMode() !== "demo") return Response.json({ error: "payments go through Stripe" }, { status: 403 });
  const sid = await getSid();
  if (!sid) return Response.json({ error: "no session" }, { status: 401 });
  const { id } = await params;
  const order = await db.order.findFirst({ where: { id, sid, paymentMode: "demo" } });
  if (!order) return Response.json({ error: "unknown order" }, { status: 404 });
  const paid = await markPaid(order.id);
  return Response.json({ ok: true, status: paid.status });
}
