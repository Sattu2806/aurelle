import { z } from "zod";

import { CATEGORIES, METALS } from "@/data/catalogue";
import type { ConciergeEvent } from "@/lib/concierge-protocol";
import { concierge } from "@/server/concierge/agent";
import { getSid } from "@/server/session";
import { voiceConfigured, voicePipeline, VOICE_RATE } from "@/server/voice";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) }))
    .min(1)
    .max(40),
  context: z.object({
    stage: z.object({
      mode: z.enum(["home", "collection", "product", "compare", "cart", "checkout", "order", "other"]),
      slug: z.string().max(80).optional(),
      metal: z.enum(METALS).optional(),
      compare: z.array(z.string().max(80)).max(2).optional(),
      category: z.enum(CATEGORIES).optional(),
      focus: z.string().max(40).optional(),
    }),
    shown: z.array(z.string().max(80)).max(20),
  }),
  /** in the salon with sound on: speak the reply as it is written */
  voice: z.boolean().optional(),
});

// a light per-visitor limit: a showroom conversation, not a scraping endpoint
const recent = new Map<string, number[]>();
function limited(sid: string) {
  const now = Date.now();
  const hits = (recent.get(sid) ?? []).filter((t) => now - t < 60_000);
  hits.push(now);
  recent.set(sid, hits);
  return hits.length > 15;
}

export async function POST(req: Request) {
  const sid = await getSid();
  if (!sid) return Response.json({ error: "no session" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  if (limited(sid)) return Response.json({ error: "Please give me a moment between questions." }, { status: 429 });
  if (parsed.data.messages.at(-1)?.role !== "user") return Response.json({ error: "last message must be the customer's" }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: ConciergeEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
      const voice = parsed.data.voice && voiceConfigured() ? voicePipeline(send, req.signal) : null;
      if (voice) send({ type: "voice", rate: VOICE_RATE });
      try {
        for await (const ev of concierge(parsed.data, sid)) {
          send(ev);
          if (ev.type === "text") voice?.push(ev.delta);
          else if (ev.type === "replace") voice?.replace(ev.text);
        }
      } catch (e) {
        console.error("[concierge]", e);
        send({ type: "error", message: "I'm sorry, something went wrong on my side. Please ask me again." });
      } finally {
        await voice?.end().catch((e) => console.warn("[voice]", e));
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
