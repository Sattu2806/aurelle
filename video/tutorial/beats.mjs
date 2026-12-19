// The tutorial, beat by beat: each beat is a stretch of the voiceover and the one shot that
// plays under it. A beat lasts as long as its words take at WPM (plus a breath), so the
// voiceover can be read over the picture in one pass. Code on screen is real code from
// this repository, trimmed to the lines that matter ("…" marks a cut).
//
// shot kinds: a stage scene (stage.html: chapter, code, term, diagram, bars, list, rule, split)
// or footage: { clip, from, zoom, cx, cy } from .work/tutorial/clips/<clip>.mp4

export const WPM = 150;

const ts = (code) => ({ lang: "typescript", code });
const py = (code) => ({ lang: "python", code });

export const BEATS = [
  // ─── 1. Demo and how it works ──────────────────────────────────────────────────────
  { ch: 1, say: "Imagine walking into a jewellery store and having a salesperson who knows every product, can compare different pieces, and can actually show you what you're asking for. But instead of a person, it's an AI.", shot: { clip: "arrival", from: 0 } },
  { ch: 1, say: "This is Aurelle. There's no traditional product grid here. You talk to the salesperson, and she controls the experience. Ask to see a necklace, and she'll bring it into view.", shot: { clip: "necklace", from: 0 } },
  { ch: 1, say: "Ask her to compare two pieces, and she'll arrange them side by side. Want to add something to your bag? She can do that too.", shot: { clip: "compare", from: 0 } },
  { ch: 1, say: "And the interesting part is that she's not just describing what you could do. She's actually controlling the website.", shot: { clip: "bag", from: 0 } },
  { ch: 1, say: "So today, we're going to build this from an empty Next.js project. We'll give our AI access to the product catalogue, teach it how to call tools, connect those tools to the interface, and put the whole thing inside a 3D jewellery store.",
    shot: { type: "list", kicker: "Today", title: "What we're building", gap: 0.9, items: [
      { k: "01 catalogue", v: "Products and prices in Postgres" },
      { k: "02 agent loop", v: "A model that can answer or call tools" },
      { k: "03 tools → UI", v: "Validated actions the browser plays" },
      { k: "04 3D store", v: "A room in React Three Fiber" },
    ] } },
  { ch: 1, say: "But there's one important design decision: the AI doesn't get direct access to the webpage. It can only request actions through tools that we define. Our application checks those requests, and the browser decides what actually happens.",
    shot: { type: "diagram", title: "How it works", nodes: [
      { id: "c", label: "Customer", sub: "types or speaks", x: 150, y: 360, w: 200, at: 0.2 },
      { id: "m", label: "Gemini", sub: "the model", x: 760, y: 170, w: 220, at: 0.9 },
      { id: "s", label: "Server", sub: "checks every tool call", x: 760, y: 360, w: 250, at: 1.6, hot: true },
      { id: "b", label: "Browser", sub: "plays the action", x: 1090, y: 360, w: 220, at: 2.4 },
      { id: "db", label: "Postgres", sub: "products, prices", x: 760, y: 560, w: 220, at: 3.0 },
    ], edges: [
      { from: "c", to: "s", label: "message", at: 0.6 },
      { from: "s", to: "m", label: "conversation + tools", at: 1.2, bidi: true },
      { from: "m", to: "s", label: "tool call", at: 2.0, back: true },
      { from: "s", to: "b", label: "UI action", at: 2.8 },
      { from: "s", to: "db", label: "", at: 3.2 },
    ], pulse: [{ at: 4, edge: 0 }, { at: 5.1, edge: 1 }, { at: 6.2, edge: 2 }, { at: 7.3, edge: 3 }],
    cap: "The model can only <b>ask</b>. The server decides." } },
  { ch: 1, say: "That distinction is important, especially when an AI is allowed to do more than just chat. Let's build it.",
    shot: { type: "rule", kicker: "The one rule", html: "The AI never touches the page.<br><em>It can only call tools.</em>" } },

  // ─── 2. Setup ──────────────────────────────────────────────────────────────────────
  { ch: 2, say: "", shot: { type: "chapter", n: 2, title: "Setup", sub: "Next.js, Postgres, Gemini and React Three Fiber" }, min: 3 },
  { ch: 2, say: "First, let's get the project running. I'm using Next.js for the application, Postgres to store our products, Prisma to communicate with the database, and Zod to validate the AI's requests.",
    shot: { type: "term", title: "aurelle — zsh", steps: [
      { cmd: "pnpm create next-app aurelle --ts --tailwind --app", out: "✔ Created aurelle" },
      { cmd: "cd aurelle && pnpm add prisma @prisma/client zod", out: "+ prisma 7.10  + zod 3" },
    ] } },
  { ch: 2, say: "For the AI, we'll use Gemini through an OpenAI-compatible SDK client. And for the 3D experience, we'll use Three.js with React Three Fiber. We'll also add Zustand to manage the state of the store.",
    shot: { type: "term", title: "aurelle — zsh", steps: [
      { cmd: "pnpm add openai", out: "+ openai 7  (Gemini speaks the same API)" },
      { cmd: "pnpm add three @react-three/fiber @react-three/drei zustand", out: "+ three 0.186  + @react-three/fiber 9  + zustand 5" },
    ] } },
  { ch: 2, say: "Before touching the AI, let's give it something to sell. I'm adding nine jewellery products to the database. Each one has a name, description, price, available metals, and a model that we can display in the 3D store.",
    shot: { type: "code", file: "prisma/schema.prisma", note: "the catalogue", ...ts(`model Product {
  id          String    @id @default(cuid())
  slug        String    @unique
  name        String
  category    String    // necklaces, rings, earrings…
  description String
  model       String    // /models/<slug>.glb
  variants    Variant[]
}

model Variant {
  id        String  @id @default(cuid())
  product   Product @relation(fields: [productId], references: [id])
  productId String
  metal     String  // yellow, rose, white, platinum
  price     Int     // in rupees
  stock     Int
}`) } },
  { ch: 2, say: "These details matter because I don't want the AI inventing products or making up prices. It should have actual data to work with. We'll also add our Gemini API key to the environment file. That's the foundation. Now we can start building the salesperson.",
    shot: { type: "term", title: "aurelle — zsh", steps: [
      { cmd: "pnpm db:migrate && pnpm db:seed", out: "seeded 9 pieces" },
      { cmd: "echo 'GEMINI_API_KEY=…' >> .env", out: "" },
    ] } },

  // ─── 3. The agent loop ─────────────────────────────────────────────────────────────
  { ch: 3, say: "", shot: { type: "chapter", n: 3, title: "The agent loop", sub: "Answer in words, or ask for a tool" }, min: 3 },
  { ch: 3, say: "The first thing we need is a way for the AI to receive a message and respond to it. But a normal chatbot isn't quite enough for this project. We need an agent that can decide when to answer in text and when to actually do something. The basic idea is a loop.",
    shot: { type: "diagram", title: "The loop", nodes: [
      { id: "a", label: "Send conversation + tools", x: 330, y: 230, w: 330, at: 0.3 },
      { id: "b", label: "Model replies", x: 860, y: 230, w: 260, at: 1.0, hot: true },
      { id: "c", label: "Text → stream it", x: 860, y: 470, w: 260, at: 1.7 },
      { id: "d", label: "Tool call → run it", x: 330, y: 470, w: 300, at: 2.4 },
    ], edges: [
      { from: "a", to: "b", at: 0.7 }, { from: "b", to: "c", label: "answer", at: 1.4 },
      { from: "b", to: "d", label: "tool", at: 2.1 }, { from: "d", to: "a", label: "result, go again", at: 2.8 },
    ], pulse: [{ at: 3.6, edge: 0 }, { at: 4.7, edge: 2 }, { at: 5.8, edge: 3 }, { at: 6.9, edge: 0 }, { at: 8, edge: 1 }],
    cap: "Up to <b>6 steps</b> per message" } },
  { ch: 3, say: "We send Gemini the conversation along with a list of tools it can use. The model then has two choices: it can respond normally, or it can request one or more tools. If it's a normal response, we send that text back to the browser.",
    shot: { type: "code", file: "src/server/concierge/agent.ts", note: "trimmed", ...ts(`for (let step = 0; step < MAX_STEPS; step++) {
  const stream = await client.chat.completions.create({
    model, messages, tools,
    tool_choice: "auto",
    stream: true,
  });
  const calls = new Map<number, CallAcc>();
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta;
    if (delta?.content) {
      yield { type: "text", delta: delta.content };   // straight to the browser
    }
    for (const tc of delta?.tool_calls ?? []) collect(calls, tc);
  }
  if (calls.size === 0) break;                       // a plain answer: done

  messages.push({ role: "assistant", tool_calls: [...calls.values()] });
  for (const c of calls.values()) {
    const before = state.actions.length;
    const result = await runTool(state, c.name, c.args);
    for (const action of state.actions.slice(before)) yield { type: "action", action };
    messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(result) });
  }
}`), steps: [{ at: 0, from: 1, to: 6 }, { at: 5, from: 8, to: 15 }] } },
  { ch: 3, say: "But if it requests a tool, our server executes that tool, collects the result, and sends it back to the model. Then the model gets another chance to respond using that information. We repeat this until the model has a final answer, or we reach our maximum number of steps.",
    shot: { type: "code", file: "src/server/concierge/agent.ts", note: "trimmed", ...ts(`for (let step = 0; step < MAX_STEPS; step++) {
  const stream = await client.chat.completions.create({
    model, messages, tools,
    tool_choice: "auto",
    stream: true,
  });
  const calls = new Map<number, CallAcc>();
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta;
    if (delta?.content) {
      yield { type: "text", delta: delta.content };   // straight to the browser
    }
    for (const tc of delta?.tool_calls ?? []) collect(calls, tc);
  }
  if (calls.size === 0) break;                       // a plain answer: done

  messages.push({ role: "assistant", tool_calls: [...calls.values()] });
  for (const c of calls.values()) {
    const before = state.actions.length;
    const result = await runTool(state, c.name, c.args);
    for (const action of state.actions.slice(before)) yield { type: "action", action };
    messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(result) });
  }
}`), steps: [{ at: 0, from: 17, to: 23 }, { at: 7, from: 1, to: 1 }] } },
  { ch: 3, say: "For example, when someone asks, \"Can you show me a gold necklace?\", the AI might first search the catalogue, then request that the matching product be displayed. The important thing is that the model isn't directly changing anything. It's asking our application to perform an action.",
    shot: { clip: "necklace", from: 0 } },
  { ch: 3, say: "I'm also streaming the response as newline-delimited JSON. That lets us send text and actions to the browser as they're produced, rather than waiting for the entire conversation to finish.",
    shot: { type: "term", title: "curl /api/concierge", steps: [
      { cmd: "curl -N localhost:3000/api/concierge -d '{\"messages\":[…\"a gold necklace\"]}'", out:
`{"type":"action","action":{"type":"collection","filter":{"category":"necklaces"}}}
{"type":"action","action":{"type":"product","slug":"aurora-necklace","metal":"yellow"}}
{"type":"text","delta":"Here is our Aurora Pendant Necklace"}
{"type":"text","delta":", an 18 mm sunburst disc…"}
{"type":"done","provider":"gemini"}` },
    ] } },
  { ch: 3, say: "One small Gemini-specific detail I ran into: its streamed tool calls don't provide an index in the same way some other APIs do. So we need to keep track of them by their IDs. Otherwise, multiple tool calls can accidentally get merged together.",
    shot: { type: "code", file: "src/server/concierge/agent.ts", note: "Gemini gotcha", ...ts(`for (const tc of delta.tool_calls ?? []) {
  // OpenAI numbers parallel calls with \`index\`; Gemini's compatible
  // endpoint leaves it out and sends each call whole, so fall back to the id
  let key: number;
  if (typeof tc.index === "number") key = tc.index;
  else if (tc.id && ![...calls.values()].some((c) => c.id === tc.id)) key = calls.size;
  else key = Math.max(0, calls.size - 1);
  const acc = calls.get(key) ?? { id: "", name: "", args: "" };
  if (tc.id) acc.id = tc.id;
  if (tc.function?.name) acc.name += tc.function.name;
  if (tc.function?.arguments) acc.args += tc.function.arguments;
  calls.set(key, acc);
}`), steps: [{ at: 0, from: 2, to: 7 }] } },
  { ch: 3, say: "Now we have the brain of our salesperson. But at the moment, all she can really do is talk. Let's give her some hands.",
    shot: { type: "rule", html: "She can talk.<br><em>Now give her hands.</em>" } },

  // ─── 4. Tools that move the UI ─────────────────────────────────────────────────────
  { ch: 4, say: "", shot: { type: "chapter", n: 4, title: "Tools that move the UI", sub: "Twelve tools, every call checked" }, min: 3 },
  { ch: 4, say: "This is where things get interesting. We define the actions our salesperson is allowed to perform. I'm creating twelve tools in total. Some are for retrieving information, like searching products or checking available metals. Others are for controlling the interface.",
    shot: { type: "list", kicker: "Twelve tools", title: "What she's allowed to do", gap: 0.35, items: [
      { k: "search_catalogue", v: "find pieces by category, metal, price" },
      { k: "get_product", v: "full details, metals and stock" },
      { k: "show_product", v: "bring one piece to the stage" },
      { k: "control_view", v: "zoom, turn, focus the camera" },
      { k: "compare_products", v: "two pieces side by side" },
      { k: "select_metal", v: "change the metal live" },
      { k: "add_to_bag", v: "put a piece in the bag" },
      { k: "go_to_checkout", v: "open checkout (the customer pays)" },
    ] } },
  { ch: 4, say: "For example, show_product displays a particular item. compare_products brings two products together. And add_to_bag adds a selected item to the customer's bag. Each tool has a schema describing exactly what information it needs. And before a tool runs, we validate its arguments with Zod.",
    shot: { type: "code", file: "src/server/concierge/tools.ts", note: "trimmed", ...ts(`// what the model sees: a name, a description, the arguments
fn("show_product", "Bring one piece onto the 3D stage.", { slug, metal }, ["slug"]),
fn("compare_products", "Put two pieces side by side on stage.", { slugs }),
fn("add_to_bag", "Add a piece to the customer's bag.", { slug, metal, quantity }),

// what the server accepts: the same arguments, parsed with zod
const ARGS = {
  show_product: z.object({ slug: z.string(), metal: z.enum(METALS).optional() }),
  compare_products: z.object({ slugs: z.array(z.string()).length(2) }),
  add_to_bag: z.object({ slug: z.string().optional(), metal: z.enum(METALS).optional(), quantity: z.number().int().min(1).max(3).optional() }),
};`), steps: [{ at: 0, from: 1, to: 4 }, { at: 6, from: 6, to: 11 }] } },
  { ch: 4, say: "Let's say someone asks for a necklace in platinum, but that particular necklace is only available in gold. We don't just trust whatever the model sends us. We check the actual product in our database. If the request doesn't make sense, we return an error instead of changing the store. The model can then use that error to correct its response.",
    shot: { type: "split", bAt: 2.2,
      a: { title: "The model asks", html: `<span style="color:#8fb6e0">show_product</span>({
  slug: <span style="color:#8fc29b">"aurora-necklace"</span>,
  metal: <span style="color:#8fc29b">"platinum"</span>
})` },
      b: { title: "The server answers", html: `<span style="color:#e07a6b">{ error: "Aurora Pendant Necklace is made in
  yellow, rose, white, not platinum" }</span>

<span style="color:#8b8076">// nothing moves on screen;
// the model reads this and corrects itself</span>` } } },
  { ch: 4, say: "Now, how does a tool actually move something on the screen? The server doesn't send JavaScript that runs directly in the browser. Instead, it returns a structured action.",
    shot: { type: "code", file: "src/server/concierge/tools.ts", note: "trimmed", ...ts(`case "show_product": {
  const p = find(state, a.slug);
  if (!p) return unknownSlug(state, a.slug);
  const metal = a.metal as Metal | undefined;
  if (metal && !p.variants.some((v) => v.metal === metal)) {
    return err(\`\${p.name} is made in \${p.variants.map((v) => v.metal).join(", ")}, not \${metal}\`);
  }
  emit(state, { type: "product", slug: p.slug, metal: metal ?? p.defaultMetal });
  return { on_stage: summary(p), focus_ids: p.focus.map((f) => f.id) };
}`), steps: [{ at: 0, from: 2, to: 7 }, { at: 5, from: 8, to: 9 }] } },
  { ch: 4, say: "The frontend receives that action and passes it to a small action runner. The runner knows how to translate approved actions into changes in our application state. So when the AI calls show_product, the runner opens that product. When it calls compare_products, the interface switches into comparison mode.",
    shot: { type: "code", file: "src/components/concierge/useActionRunner.ts", note: "trimmed", ...ts(`switch (a.type) {
  case "product":
    router.push(\`/products/\${a.slug}?metal=\${a.metal}\`);
    await until(() => useShowroom.getState().stage.slug === a.slug, 3000);
    return;
  case "metal":
    st.setMetal(a.slug, a.metal);
    return;
  case "compare":
    router.push(\`/compare?items=\${a.slugs.join(",")}\`);
    return;
  case "bag":
    st.setBag(a.cart);
    st.showToast("Added to your bag");
    return;
  case "checkout":
    router.push("/checkout");
    return;
}`), steps: [{ at: 0, from: 2, to: 5 }, { at: 5, from: 9, to: 11 }] } },
  { ch: 4, say: "And that's the core of the whole experience. The AI decides what action to request. Our application validates it. And the frontend handles the visual change.",
    shot: { clip: "diamonds", from: 0 } },
  { ch: 4, say: "Now let's make the store itself feel a little less like a normal website.", shot: { clip: "diamonds", from: 9 } },

  // ─── 5. The 3D store ───────────────────────────────────────────────────────────────
  { ch: 5, say: "", shot: { type: "chapter", n: 5, title: "The 3D store", sub: "React Three Fiber, and jewellery modelled in code" }, min: 3 },
  { ch: 5, say: "So far, we have an AI that can search products and control the interface. But I don't want this to look like another chatbot sitting next to a product grid. I want the customer to feel like they're actually walking into a jewellery store. For that, we're using React Three Fiber.",
    shot: { clip: "arrival", from: 5 } },
  { ch: 5, say: "I've built the room and the jewellery models in Blender, using its Python API to generate the pieces. We export them as GLB files so we can load them into the browser.",
    shot: { type: "code", file: "blender/products/solene_ring.py", note: "a ring, in code", ...py(`def build(ctx):
    stone, h = brilliant(D, sub=4)          # a 1.00 ct round brilliant
    zg = TOP - h["culet"] + 0.85
    band = ring_band(INNER_R, WIDTH, THICK, taper=taper)
    head = crown_setting(R, h["crown"], -h["culet"], claws=6, claw_r=0.36,
                         base_z=TOP - zg - 0.25, base_r=1.25)
    metal = band.merge(head, Matrix.Translation((0, 0, zg)))
    to_object("band", metal, ctx.m("metal"), ctx.root)
    to_object("stone", stone.transformed(lift), ctx.m("diamond"), ctx.root)
    ctx.focus = {
        "home":  dict(target=(0, 0, 3), dir=(0.55, -0.8, 0.25), dist=150),
        "stone": dict(target=(0, 0, zg + 0.6), dir=(0.05, -0.55, 0.85), dist=24),
        "claws": dict(target=(1.6, -2.6, zg), dir=(0.45, -0.85, 0.3), dist=17),
    }`), steps: [{ at: 0, from: 1, to: 9 }, { at: 6, from: 10, to: 14 }] } },
  { ch: 5, say: "One detail that makes the interaction possible is that I've added named points to the models and the scene. For example, there's a point called focus_pendant. That gives us a specific camera target. So when the customer says, \"Zoom in on the pendant,\" the AI doesn't need to understand 3D coordinates. It just requests an action that targets a location we've already defined.",
    shot: { type: "split", bAt: 2.5,
      a: { title: "In the GLB", html: `aurora-necklace.glb
 ├─ chain
 ├─ pendant
 ├─ <span style="color:#f1d79f">focus_pendant</span>   <span style="color:#8b8076">(a point)</span>
 ├─ <span style="color:#f1d79f">cam_pendant</span>     <span style="color:#8b8076">(where to look from)</span>
 ├─ focus_rays
 └─ focus_clasp` },
      b: { title: "What the model sends", html: `<span style="color:#8fb6e0">control_view</span>({
  action: <span style="color:#8fc29b">"focus"</span>,
  target: <span style="color:#8fc29b">"pendant"</span>
})

<span style="color:#8b8076">// no coordinates: a name we defined</span>` } } },
  { ch: 5, say: "", shot: { clip: "pendant", from: 0 }, min: 9 },
  { ch: 5, say: "We also keep a single Three.js canvas running instead of constantly creating and destroying the 3D scene. That makes it easier to manage the room, camera, lighting, and selected product together.",
    shot: { clip: "rose", from: 0 } },
  { ch: 5, say: "And there's a performance problem we need to deal with. 3D assets can get large very quickly. Our models started at around 21 megabytes. After optimizing the meshes with meshopt and resizing textures, we brought that down to roughly 6 megabytes. That's a much more reasonable starting point for a web experience.",
    shot: { type: "bars", kicker: "scripts/optimize-models.mjs", title: "21 MB → 6.4 MB", rows: [
      { label: "Consultant", before: 7.9, after: 1.8 },
      { label: "Salon room", before: 3.1, after: 1.7 },
      { label: "Aurora necklace", before: 2.65, after: 0.67 },
      { label: "Célestine necklace", before: 2.05, after: 0.66 },
      { label: "Rivière bracelet", before: 1.39, after: 0.44 },
      { label: "Other 5 pieces", before: 3.6, after: 0.94 },
    ], cap: "meshopt geometry + WebP textures sized to the screen. Her shoes alone were <b>2.7 MB</b>, hidden behind the counter." } },
  { ch: 5, say: "Now we have a store that looks and feels interactive. But there's still a question: how do we stop our salesperson from confidently telling customers things that aren't true?",
    shot: { type: "rule", html: "How do we stop her from<br><em>saying things that aren't true?</em>" } },

  // ─── 6. Guardrails ─────────────────────────────────────────────────────────────────
  { ch: 6, say: "", shot: { type: "chapter", n: 6, title: "Guardrails", sub: "Real prices, no payment tool, no claiming what she didn't do" }, min: 3 },
  { ch: 6, say: "This is probably one of the most important parts of the project. An AI can sound incredibly confident even when it's wrong. And in a store, that can become a real problem. So I've added a few restrictions.",
    shot: { type: "list", kicker: "Three rules", title: "What keeps her honest", gap: 0.9, items: [
      { k: "01 prices", v: "Every rupee comes from the database" },
      { k: "02 payment", v: "No tool can take money" },
      { k: "03 actions", v: "Never claim an action that didn't happen" },
    ] } },
  { ch: 6, say: "First, prices always come from the database. The model doesn't get to decide how much a necklace costs. When it mentions a price, we check it against the actual product record.",
    shot: { type: "code", file: "src/server/concierge/agent.ts", note: "the price guard", ...ts(`// every rupee figure must be a real price, a bag total or the customer's own budget
const allowed = allowedAmounts(catalogue, cart, conversation);
const bad = unknownAmounts(reply, allowed);
if (bad.length) {
  const fixed = await rewritePrices(p, reply, catalogue);
  if (fixed && unknownAmounts(fixed, allowed).length === 0) {
    yield { type: "replace", text: fixed };
  } else {
    // no clean rewrite: take the number out rather than leave a wrong one
    yield { type: "replace", text: reply.replace(/₹\\s*[\\d,]+/g, "(see the price on screen)") };
  }
}`), steps: [{ at: 0, from: 1, to: 3 }, { at: 5, from: 4, to: 11 }] } },
  { ch: 6, say: "Second, there is no payment tool. The salesperson can help a customer choose something, add it to their bag, and open the checkout page. But she cannot charge a card or complete a purchase on the customer's behalf. The customer stays in control of the transaction.",
    shot: { type: "list", kicker: "The tool list", title: "Notice what's missing", gap: 0.4, items: [
      { k: "add_to_bag", v: "✓ fills the bag" },
      { k: "go_to_checkout", v: "✓ opens checkout" },
      { k: "place_order", v: "doesn't exist", off: true, offAt: 2.2 },
      { k: "charge_card", v: "doesn't exist", off: true, offAt: 2.4 },
    ] } },
  { ch: 6, say: "", shot: { clip: "checkout", from: 0 }, min: 5 },
  { ch: 6, say: "And then there's one bug that taught me a lot. At one point, I asked the salesperson to compare two necklaces. She confidently replied, \"Here they are, side by side.\" Except there was only one necklace on the screen.",
    shot: { clip: "bug", from: 0 } },
  { ch: 6, say: "She had described an action without actually calling the tool that would perform it. That's a problem you can run into when you rely on the model's text alone. So I added another check.",
    shot: { type: "split", bAt: 1.8,
      a: { title: "What she said", html: `<span style="color:#efe7db">"Here they are, side by side."</span>` },
      b: { title: "What she called", html: `<span style="color:#e07a6b">actions: []</span>

<span style="color:#8b8076">// no compare_products.
// words without an action.</span>` } } },
  { ch: 6, say: "When a customer requests a visible action, we hold the model's initial response and check whether it actually requested the required tool. If it didn't, we don't present that response as a completed action. We ask the model to try again with a tool call required.",
    shot: { type: "code", file: "src/server/concierge/agent.ts", note: "the action guard", ...ts(`const ASKS_FOR_ACTION =
  /\\b(show|see|compare|both|together|zoom|turn|change|add|bag|checkout|buy|open)\\b/i;

let hold = ASKS_FOR_ACTION.test(lastUser);  // the first answer waits until we know it acted
let forced = false;

for (let step = 0; step < MAX_STEPS; step++) {
  const stream = await request({ tool_choice: forced ? "required" : "auto" });
  // … text is collected into \`held\` instead of streamed while \`hold\` is on …
  if (hold) {
    hold = false;
    if (calls.size === 0 && !forced) {
      forced = true;   // words without an action: ask again, a tool call required
      step--;
      continue;
    }
    for (const piece of held) yield { type: "text", delta: piece };
  }
}`), steps: [{ at: 0, from: 1, to: 5 }, { at: 6, from: 10, to: 17 }] } },
  { ch: 6, say: "This doesn't make the AI perfect, but it prevents one particularly misleading failure: claiming that something happened when it didn't.",
    shot: { clip: "compare", from: 0 } },
  { ch: 6, say: "The general rule is simple: the AI can describe an action, but only the application can confirm that the action actually happened. And with that, our salesperson can do quite a lot. There's just one thing missing. She needs a voice.",
    shot: { type: "rule", kicker: "The rule", html: "The AI can describe an action.<br><em>Only the application can confirm it happened.</em>" } },

  // ─── 7. Her voice ──────────────────────────────────────────────────────────────────
  { ch: 7, say: "", shot: { type: "chapter", n: 7, title: "Her voice", sub: "Spoken on the server, streamed with the text" }, min: 3 },
  { ch: 7, say: "Right now, our salesperson can chat through text. But since we're building something that feels like a real store, I wanted to make the interaction a little more natural. So I've added voice.",
    shot: { clip: "arrival", from: 11, zoom: 1.7, cx: 0.5, cy: 0.42 } },
  { ch: 7, say: "The server takes her response and sends it to Gemini's speech model. We then stream the generated audio back to the browser alongside the text. On the frontend, we play that audio using the Web Audio API.",
    shot: { type: "code", file: "src/server/voice.ts", note: "trimmed", ...ts(`export async function* speak(text: string): AsyncGenerator<Buffer> {
  const res = await fetch(\`\${BASE}/gemini-3.8-flash-tts:streamGenerateContent?alt=sse\`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: spoken(text) }] }],     // "₹48,500" → "48,500 rupees"
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Sulafat" } } },
      },
    }),
  });
  for await (const pcm of sseChunks(res)) yield pcm;   // 16-bit PCM, 24 kHz
}

// in the concierge route: her audio rides the same stream as the text
send({ type: "audio", seg, data: pcm.toString("base64") });`), steps: [{ at: 0, from: 1, to: 13 }, { at: 7, from: 16, to: 17 }] } },
  { ch: 7, say: "For the mouth movement, I'm using the audio's volume to drive a simple animation. When the voice gets louder, the mouth opens more. When the audio gets quiet, it closes again. It's not full phoneme-level lip syncing, but it gives the character enough movement to feel more alive.",
    shot: { clip: "necklace", from: 4, zoom: 1.8, cx: 0.55, cy: 0.38 } },
  { ch: 7, say: "And now, instead of just typing questions into a chat window, you can actually talk to your salesperson.",
    shot: { clip: "rose", from: 3 } },

  // ─── 8. Ship it ────────────────────────────────────────────────────────────────────
  { ch: 8, say: "", shot: { type: "chapter", n: 8, title: "Ship it", sub: "Vercel and Neon" }, min: 3 },
  { ch: 8, say: "And that's Aurelle. We started with an empty Next.js project. We added a product database, built an agent loop, gave the model tools, connected those tools to the interface, and turned the whole thing into a 3D jewellery store.",
    shot: { type: "list", kicker: "Recap", title: "What we built", gap: 0.6, items: [
      { k: "catalogue", v: "9 pieces in Postgres" },
      { k: "agent loop", v: "answer or call a tool, up to 6 steps" },
      { k: "12 tools", v: "validated, turned into UI actions" },
      { k: "3D store", v: "React Three Fiber + Blender models" },
      { k: "guardrails", v: "real prices, no payment, no false claims" },
      { k: "voice", v: "spoken and lip-synced" },
    ] } },
  { ch: 8, say: "To deploy it, I'm using Vercel for the application and Neon for Postgres. We just need to add our environment variables, run the database migrations and seed script, and deploy.",
    shot: { type: "term", title: "aurelle — zsh", steps: [
      { cmd: "vercel integration add neon", out: "✔ Neon Postgres connected (DATABASE_URL added)" },
      { cmd: "vercel env add GEMINI_API_KEY production", out: "✔ Added" },
      { cmd: "pnpm db:migrate && pnpm db:seed", out: "seeded 9 pieces" },
      { cmd: "vercel deploy --prod", out: "✔ Production: https://aurelle.sattu.world" },
    ] } },
  { ch: 8, say: "And there it is. A working AI salesperson that can understand what a customer wants, find the right products, and actually control the experience.",
    shot: { clip: "arrival", from: 0 } },
  { ch: 8, say: "I've put the code in the description, with a separate starting point for each chapter, so you can follow along without having to build everything at once. And the nice thing is, this doesn't have to be a jewellery store. You could replace the catalogue with clothes, furniture, electronics, or almost any other product.",
    shot: { clip: "compare", from: 2 } },
  { ch: 8, say: "The bigger idea is that an AI agent doesn't have to live inside a chat window. It can become part of the interface itself. Thanks for watching.",
    shot: { type: "rule", kicker: "aurelle.sattu.world", html: "An AI agent doesn't have to live in a chat window.<br><em>It can be the interface.</em>" } },
];
