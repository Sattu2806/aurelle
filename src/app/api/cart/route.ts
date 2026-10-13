import { z } from "zod";

import { METALS } from "@/data/catalogue";
import { addToCart, CartError, getCartView, setQuantity } from "@/server/cart";
import { getSid } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const sid = await getSid();
  if (!sid) return Response.json({ lines: [], count: 0, subtotal: 0 });
  return Response.json(await getCartView(sid));
}

const Add = z.object({ slug: z.string().max(80), metal: z.enum(METALS), quantity: z.number().int().min(1).max(3).default(1) });
const Patch = z.object({ variantId: z.string().max(40), quantity: z.number().int().min(0).max(3) });

export async function POST(req: Request) {
  const sid = await getSid();
  const body = Add.safeParse(await req.json().catch(() => null));
  if (!sid || !body.success) return Response.json({ error: "bad request" }, { status: 400 });
  try {
    return Response.json(await addToCart(sid, body.data.slug, body.data.metal, body.data.quantity));
  } catch (e) {
    if (e instanceof CartError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
}

export async function PATCH(req: Request) {
  const sid = await getSid();
  const body = Patch.safeParse(await req.json().catch(() => null));
  if (!sid || !body.success) return Response.json({ error: "bad request" }, { status: 400 });
  try {
    return Response.json(await setQuantity(sid, body.data.variantId, body.data.quantity));
  } catch (e) {
    if (e instanceof CartError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
