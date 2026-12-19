# Build an AI salesperson that controls your website

A step-by-step guide to building Aurelle, chapter by chapter, in the same order as the video.
Each chapter lists the files you create, what they do, the code that matters, and a
checkpoint that proves it works before you move on. Every file named here exists in this
repository, so whenever you get stuck you can open the finished version and compare.

**You need:** Node 24, pnpm, PostgreSQL 16+, a free Gemini API key from
[Google AI Studio](https://aistudio.google.com/apikey). Blender 5 only if you want to rebuild
the 3D models (the finished GLBs are already in `public/models`).

| Chapter | You build | Checkpoint |
| --- | --- | --- |
| 1 | The plan | You can explain the four parts |
| 2 | Next.js app, database, catalogue | 9 products in Postgres |
| 3 | The agent loop | Text streams back from Gemini |
| 4 | Tools that move the UI | "Show me something with diamonds" opens a product |
| 5 | The 3D store | A necklace floats in a 3D room |
| 6 | Guardrails | She can't invent prices, take money or fake an action |
| 7 | Her voice | Replies are spoken, lips move |
| 8 | Ship it | Live on Vercel with Neon |

---

## 1. How it works

Four parts, and one rule: **the model never touches the page. It can only call tools.**

```
 customer ──message──▶ server ──conversation + tools──▶ Gemini
                         ▲  │                              │
                         │  └──────◀── tool call ──────────┘
                         │  checks the call against the catalogue
                         │
                     Postgres          server ──UI action──▶ browser plays it
```

1. **Catalogue** in Postgres: products, metals, prices, stock.
2. **Agent loop** on the server: send the conversation and a tool list to the model; it either
   answers in text or asks for a tool; run the tool, send the result back, repeat.
3. **Tools**: data tools read the catalogue; UI tools are validated and become a typed
   `UIAction` that is streamed to the browser.
4. **Action runner** in the browser: plays each action (open a product, change metal, compare,
   fill the bag). The 3D store is just one way of playing them.

---

## 2. Setup

### Create the app

```bash
pnpm create next-app aurelle --ts --tailwind --app --src-dir --import-alias "@/*"
cd aurelle
pnpm add prisma @prisma/client @prisma/adapter-pg pg zod openai zustand
pnpm add three @react-three/fiber @react-three/drei
pnpm add -D tsx @types/three
```

### Environment

Create `.env` (see `.env.example` for every option):

```bash
DATABASE_URL="postgresql://you@localhost:5432/aurelle"
GEMINI_API_KEY="your key"
```

```bash
createdb aurelle
```

### The catalogue

| File | What it is |
| --- | --- |
| `prisma/schema.prisma` | `Product` (name, category, description, focus points) and `Variant` (metal, price in rupees, stock) |
| `prisma.config.ts` | Points Prisma at `DATABASE_URL` |
| `src/data/catalogue.ts` | The nine pieces as plain data: names, prices per metal, stock, focus points |
| `prisma/seed.ts` | Writes the catalogue into Postgres (upsert, so it is safe to run again) |
| `src/server/db.ts` | One Prisma client for the server |
| `src/server/catalogue.ts` | `getCatalogue()` and `searchProducts()`: the only way the app reads products |

The key idea in the schema: **prices live on the variant**, one row per metal, so the AI can
never be "approximately right" about a price.

```prisma
model Variant {
  product   Product @relation(fields: [productId], references: [id], onDelete: Cascade)
  productId String
  metal     Metal
  price     Int     // whole rupees
  stock     Int
  @@unique([productId, metal])
}
```

```bash
pnpm prisma migrate dev --name init
pnpm db:seed
```

**Checkpoint:** `psql aurelle -c 'select count(*) from "Product"'` prints `9`.

---

## 3. The agent loop

| File | What it is |
| --- | --- |
| `src/lib/concierge-protocol.ts` | The contract: `ConciergeRequest`, `UIAction`, `ConciergeEvent` (text, action, done, error) |
| `src/server/concierge/prompt.ts` | `systemPrompt()`: who she is, the live catalogue, the rules |
| `src/server/concierge/agent.ts` | `concierge()` and `llmTurn()`: the loop |
| `src/app/api/concierge/route.ts` | `POST /api/concierge`: validates the request with zod, streams NDJSON |

### Gemini through the OpenAI SDK

Gemini speaks the OpenAI chat-completions API, so one client works for both:

```ts
const client = new OpenAI({
  apiKey: process.env.GEMINI_API_KEY,
  baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
});
```

### The loop (`llmTurn` in `agent.ts`)

```ts
for (let step = 0; step < MAX_STEPS; step++) {
  const stream = await client.chat.completions.create({ model, messages, tools, tool_choice: "auto", stream: true });
  const calls = new Map<number, CallAcc>();
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta;
    if (delta?.content) yield { type: "text", delta: delta.content };
    for (const tc of delta?.tool_calls ?? []) collect(calls, tc);
  }
  if (calls.size === 0) break;                 // a plain answer: done
  messages.push({ role: "assistant", tool_calls: [...calls.values()] });
  for (const c of calls.values()) {
    const result = await runTool(state, c.name, c.args);
    messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(result) });
  }
}
```

`MAX_STEPS` is 6: enough for "search, then show, then answer", never an endless loop.

### Streaming to the browser

The route returns `application/x-ndjson`: one JSON event per line, sent as it happens, so text
and actions reach the browser while the model is still working.

**Gemini gotcha:** in a stream, Gemini's tool calls have no `index`. Key them by `id`, or two
parallel calls merge into one broken call (see the comment in `llmTurn`). Gemini also attaches
thought signatures (`extra_content`) that must be sent back on the next request.

**Checkpoint:**

```bash
pnpm dev
curl -N localhost:5800/api/concierge -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"a gold necklace for my wife"}],"context":{"stage":{"mode":"home"},"shown":[]}}'
```

You see `{"type":"text",...}` lines arriving one by one. Or, without the browser:
`pnpm ask "a gold necklace for my wife"`.

---

## 4. Tools that move the UI

| File | What it is |
| --- | --- |
| `src/server/concierge/tools.ts` | `toolDefinitions()` (what the model sees), `ARGS` (zod schemas), `runTool()` (validation + action) |
| `src/components/concierge/useActionRunner.ts` | Plays each `UIAction` in order |
| `src/components/concierge/Concierge.tsx` | The chat dock: sends the message, reads the stream, hands actions to the runner |
| `src/store/showroom.ts` | Zustand store: what is on stage, the bag, the chat |

### Twelve tools

Data: `search_catalogue`, `get_product`. UI: `show_collection`, `show_product`, `control_view`,
`compare_products`, `select_metal`, `go_home`. Bag: `add_to_bag`, `remove_from_bag`,
`show_bag`, `go_to_checkout`.

Each tool is defined twice: once for the model (name, description, JSON schema) and once for
the server (a zod schema). Arguments that fail zod never run.

### Validate against the real data, then emit an action

```ts
case "show_product": {
  const p = find(state, a.slug);
  if (!p) return unknownSlug(state, a.slug);
  if (a.metal && !p.variants.some((v) => v.metal === a.metal)) {
    return err(`${p.name} is made in ${p.variants.map((v) => v.metal).join(", ")}, not ${a.metal}`);
  }
  emit(state, { type: "product", slug: p.slug, metal: a.metal ?? p.defaultMetal });
  return { on_stage: summary(p), focus_ids: p.focus.map((f) => f.id) };
}
```

An error goes back to the model as the tool result, so it can correct itself. Nothing moves.

### Play the action in the browser

`useActionRunner` is a `switch` on `action.type`: `product` routes to `/products/[slug]`,
`compare` to `/compare`, `bag` updates the store and shows a toast, `checkout` routes to
`/checkout`. Build the plain pages first (`src/app/products`, `src/app/compare`,
`src/app/checkout`): the store works by hand before the AI ever drives it.

**Checkpoint:** ask "do you have something with diamonds?" and the Célestine page opens.
Ask for "the Aurora in platinum" and she explains it isn't made in platinum.

---

## 5. The 3D store

| File | What it is |
| --- | --- |
| `blender/products/*.py`, `blender/build.py` | Each piece modelled in code with Blender's Python API; exports a GLB with named focus points |
| `public/models/*.glb` | The exported models (already built) |
| `src/components/stage/Piece.tsx` | `prepare()`: loads a GLB, swaps in materials, reads `focus_*` / `cam_*` nodes |
| `src/components/salon/*` | The salon at `/`: room, consultant, the floating piece, the camera |
| `scripts/optimize-models.mjs` | Compresses the GLBs for the web |

### Named focus points

The Blender build writes empty nodes like `focus_pendant` (what to look at) and `cam_pendant`
(where to look from). The model never needs coordinates: `control_view({ action: "focus",
target: "pendant" })` names a point you defined, and `tools.ts` rejects names a piece doesn't have.

```python
ctx.focus = {
    "home":  dict(target=(0, 0, 3), dir=(0.55, -0.8, 0.25), dist=150),
    "stone": dict(target=(0, 0, zg + 0.6), dir=(0.05, -0.55, 0.85), dist=24),
}
```

To rebuild a piece: `sh blender/render_all.sh 64 solene-ring` (then `node scripts/optimize-models.mjs`).

### One canvas

Keep a single `<Canvas>` alive and move things inside it, rather than mounting a new 3D scene
per page. In the salon, the piece the AI picks flies from its vitrine to float in front of the
camera (`SalonPieces.tsx`), and `control_view` turns it.

### Make it load fast

```bash
node scripts/optimize-models.mjs
```

meshopt-compressed geometry plus WebP textures sized to the screen: 21 MB down to 6.4 MB.
`useGLTF` from drei decodes meshopt by default.

**Checkpoint:** open `localhost:5800`, enter the salon, ask for a gold necklace: it rises from
its case and floats in front of you.

---

## 6. Guardrails

Three rules, all in `src/server/concierge/agent.ts` and `tools.ts`.

**1. Prices come from the database.** After every reply, `unknownAmounts()` (in `prompt.ts`)
finds each rupee figure and checks it against real prices, bag totals and the customer's own
budget. A wrong one is rewritten; if the rewrite still fails, the number is removed.

**2. There is no payment tool.** She can `add_to_bag` and `go_to_checkout`. There is no
`place_order` or `charge_card`. The customer pays on the checkout page.

**3. She can't claim an action she didn't take.** A model can answer "here they are, side by
side" without calling `compare_products`. So when the customer asks the room to do something,
the first answer is held back until we know it came with a tool call; if it didn't, it is
thrown away and the model is asked again with a tool call required:

```ts
const ASKS_FOR_ACTION = /\b(show|see|compare|both|together|zoom|turn|change|add|bag|checkout|buy|open)\b/i;
let hold = ASKS_FOR_ACTION.test(lastUser);
let forced = false;
// … inside the loop, request with tool_choice: forced ? "required" : "auto"
if (hold) {
  hold = false;
  if (calls.size === 0 && !forced) { forced = true; step--; continue; }
  for (const piece of held) yield { type: "text", delta: piece };
}
```

**Checkpoint:** `pnpm test`. `agent.test.ts` covers the held answer and the forced retry;
`tools.test.ts` covers unknown pieces, wrong metals and the missing payment tool.

---

## 7. Her voice

| File | What it is |
| --- | --- |
| `src/server/voice.ts` | `speak()`: streams Gemini speech (16-bit PCM, 24 kHz); `spoken()` reads rupees the Indian way |
| `src/app/api/concierge/route.ts` | When the request asks for voice, the reply is spoken as it is written and the audio rides the same NDJSON stream |
| `src/components/salon/voice.ts` | Plays the PCM with Web Audio; exposes progress and loudness |
| `src/components/salon/Consultant.tsx` | Drives the mouth shapes from the audio's loudness |

The key never reaches the browser, and there is no public text-to-speech endpoint: only words
the concierge actually said are voiced. Send the reply text alone to the speech model; style
notes in the prompt get read aloud.

**Checkpoint:** enter the salon with sound on; she greets you, and her replies are spoken.

---

## 8. Ship it

1. Push the repository to GitHub and import it in [Vercel](https://vercel.com/new).
2. Add a Postgres database from the Vercel marketplace (Neon). It sets `DATABASE_URL`.
3. Add `GEMINI_API_KEY` in Project → Settings → Environment Variables.
4. Create the tables and the catalogue once, against the hosted database:

   ```bash
   DATABASE_URL="<the Neon connection string>" pnpm db:migrate
   DATABASE_URL="<the Neon connection string>" pnpm db:seed
   ```

5. Deploy. Optional: `STRIPE_SECRET_KEY` (test mode) turns checkout into Stripe Checkout.

**Checkpoint:** your URL opens the salon and she answers.

---

### Make it yours

Replace `src/data/catalogue.ts` with your own products and the models in `public/models`;
the agent, tools and guardrails don't care what you sell.
