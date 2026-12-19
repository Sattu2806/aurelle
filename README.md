# Aurelle: a jewellery salon that listens

An immersive luxury e-commerce site where an AI consultant runs the shop floor. You walk through
the glass doors of an Art Deco jewellery salon in 3D; a consultant behind the counter looks up,
bows and greets you aloud. Tell her what you are looking for in your own words, and the room
answers: she gestures to a wall of vitrines, the matching ones light up, a necklace lifts out of
its case and floats in front of you, she turns it so you can see the pendant, puts two pieces
side by side, fills your bag and opens the checkout. The whole store also works by hand, page
by page, without ever speaking to her.

Aurelle is a fictional maison, built by Sattu Studio as a flagship demonstration of AI-led
commerce: an AI agent, a 3D character, real-time 3D, premium web design and a working store in
one Next.js app.

![The salon](docs/showroom.jpg)

**Build it yourself:** [TUTORIAL.md](TUTORIAL.md) walks through the whole project step by step, chapter by chapter, with a checkpoint after each.

| Ask | What the salon does |
| --- | --- |
| "I'm looking for a gold necklace for my wife" | she gestures to the necklace wall; the Aurora pendant rises from its vitrine and floats before you |
| "Can you zoom into the pendant?" | the piece turns and comes closer until the pendant fills the view |
| "Do you have something with diamonds?" | the Célestine pear-diamond necklace takes its place |
| "Show me both together" | the two float side by side, turning together |
| "Change it to rose gold" | the metal changes live, with the rose-gold price and lead time |
| "Add this to my bag" / "I'm ready to buy" | she nods, the bag fills in the database, checkout opens; payment stays with the customer |

### The consultant

A rigged 3D woman built with [MakeHuman / MPFB](https://static.makehumancommunity.org/mpfb.html)
from CC0 assets (`blender/consultant/`): face sculpted with MakeHuman targets, a Eurasian skin,
a sleek dark ponytail, a double-breasted black suit recoloured in the build, the 163-bone default rig and
the 22 Microsoft viseme shape keys. Nothing is canned animation: every frame
(`src/components/salon/Consultant.tsx`) starts from the rest pose and layers a clasped-hands
stance (arms aimed in world space), breathing, weight shift, gaze and head turn towards the
customer, blinks, a smile, gestures on cue (a bow with a hand to the chest, an open palm towards
the vitrine she is presenting, nods) and lip-sync driven by her actual voice.

Her voice is Gemini's speech model (`gemini-3.8-flash-tts`, the warm "Sulafat" voice), spoken
by the server as the agent writes (`src/server/voice.ts`): the first sentence is voiced on its
own so she starts quickly, the rest follows in one more request, and the 16-bit PCM streams to
the browser inside the same NDJSON response as the text and actions. The key stays on the
server and there is no open text-to-speech endpoint: only words the concierge actually said are
voiced. In the browser (`src/components/salon/voice.ts`) the audio plays through WebAudio and the
mouth follows it: the viseme timeline is stretched to the clip's real length and gated by its
loudness, so her lips close in every pause. The greeting is a pre-recorded clip of the same voice
(`pnpm voice:greeting`). Rupees are read the Indian way ("1 lakh 25 thousand rupees"). With no key,
or when the speech quota runs out, the browser's own speech synthesis takes over with a woman's
voice (never a man's: if the system has none, she mouths the words silently).

The brows and lashes are MakeHuman cards fitted to the stock face; on hers a third of the brow
vertices ended up under the skin, so the build seats every brow vertex half a millimetre above the
skin along its normal (`seat_brows`), and the web draws them skinned like the rest of her.

### The room

`blender/salon/build_salon.py` models the salon in code (fluted walls with grazing light, a
checkerboard marble floor, green-lacquer arches, walnut vitrines, a black-marble counter, a
chandelier, velvet chairs) and bakes its lighting in Cycles, denoised with OIDN. Matte surfaces
arrive with light baked in and draw unlit; brass, glass, the chandelier and the marble floor's
reflection stay live. A generative WebAudio score (`ambience.ts`) plays from the moment the
doors open and ducks whenever she speaks.

## How it works

```
 browser                                             server
 ┌──────────────────────────────┐   POST /api/concierge   ┌───────────────────────────────────────┐
 │ Concierge dock (orb, voice)  │ ──────────────────────▶ │ agent loop (OpenAI function calling,   │
 │   messages + stage context   │                          │   or Gemini through the same API)      │
 │                              │ ◀── NDJSON stream ────── │   ├─ data tools: search, product       │
 │ action runner: plays each    │   text · action · done   │   ├─ UI tools: validated → UIAction    │
 │ UIAction in order, paced     │                          │   ├─ bag tools: write to Postgres      │
 │   router.push / store / view │                          │   └─ price guard on the final reply    │
 │                              │                          │ offline concierge (rules) if no key or │
 │ Stage: one persistent R3F    │                          │   the model fails mid-turn             │
 │ canvas framing pieces into   │                          │ Prisma ▸ Postgres: catalogue, carts,   │
 │ DOM slots on every page      │                          │   orders, a log of every concierge turn│
 └──────────────────────────────┘                          └───────────────────────────────────────┘
```

**The model never touches the page.** It can only call tools. Every call is parsed with zod and
checked against the catalogue (`src/server/concierge/tools.ts`): a slug that does not exist, a
metal a piece is not made in, a camera target the 3D model does not have, all come back to the
model as errors it can correct, and nothing moves on screen. A valid call becomes a typed
`UIAction` streamed to the browser, where `useActionRunner` plays it: navigate, re-colour,
move the camera, open the bag.

Guardrails worth calling out:

- **Facts come from the database.** The system prompt carries the live catalogue (prices, stock,
  lead times, focus points) and the tools return the same data. After each reply a price guard
  checks every rupee figure against real prices, bag totals and the customer's own budget, and
  rewrites the reply if the model invented one.
- **No tool can take money.** The concierge can fill the bag and open checkout; the customer
  enters details and confirms payment. There is no `place_order` tool to misuse.
- **It cannot claim what it didn't do.** The prompt forbids describing an action it did not call,
  and the receipts under each reply ("Opened Aurora Pendant Necklace", "Camera · The pendant")
  are rendered from the actions actually executed, not from the model's words.
- **Always answers.** With no API key, or when the provider fails (quota, network), a rule-based
  concierge (`local.ts`) answers using the same validated tools. It also makes demos and tests
  deterministic.
- Bounded tool loop (6 steps), per-visitor rate limit, every turn logged to `ConciergeTurn` with
  provider, model, latency and token counts.

### The 3D stage

One `<Canvas>` lives in the root layout and never unmounts. Pages reserve a transparent
`<StageSlot>`; the camera's view offset centres the piece in that slot and a scissor keeps it
from drawing anywhere else, so the piece scrolls with the page and moving between products is a
continuous carousel turn rather than a reload. Each piece is normalised from a `focus_home`
node in its GLB, so a 6 mm stud and a 42 cm necklace frame the same way. Diamonds use a
ray-traced refraction material over a studio environment built like the one the photographs were
lit in; metals change colour live when you pick a metal.

### The pieces: one Blender file, two outputs

Every piece is modelled in code with Blender's Python API (`blender/`): brilliant and pear cuts
from real proportions (57 facets, pear outline sampled by arc length), claws, collets, drilled
seats, cable chains, a gadrooned bangle, a dress watch with a mother-of-pearl dial and lettering.
The same build exports the GLB the viewer loads, with named focus points the concierge can steer
to, and renders the product photographs in Cycles: porcelain sweep, strip softboxes, black flags
and a lens card for contrast in the stones, three-lobe glass for diamond dispersion.

```bash
sh blender/render_all.sh            # every piece: GLB + 5 photographs (~1-2 min a photo on an M1)
sh blender/render_all.sh 64 vela-band
```

## Running it

Requirements: Node 24, pnpm, PostgreSQL. Blender 5 only if you rebuild the pieces.

```bash
pnpm install
cp .env.example .env              # set DATABASE_URL
pnpm db:migrate && pnpm db:seed
pnpm dev                          # http://localhost:5800
```

Keys are optional:

- `OPENAI_API_KEY` (default model `gpt-5.4-mini`) or `GEMINI_API_KEY` (default `gemini-flash-lite-latest`,
  through Gemini's OpenAI-compatible endpoint). Without either, the offline concierge answers.
- `GEMINI_API_KEY` also gives the consultant her voice (`TTS_VOICE`, default `Sulafat`; `TTS_MODEL` to
  pin a model; `TTS_PROVIDER=off` to disable). Each speech model has its own per-minute quota: on a
  429 the next one is tried, and when none is left the browser's voice takes over.
- `STRIPE_SECRET_KEY` (test mode only; live keys are refused) turns checkout into Stripe Checkout,
  with `STRIPE_WEBHOOK_SECRET` for `/api/webhooks/stripe`. Without it, checkout runs a clearly
  labelled demo payment step.

Talk to the concierge from a terminal, without the browser:

```bash
pnpm ask "a gold necklace for my wife" "zoom into the pendant" "show me both together"
```

## Tests

```bash
pnpm test        # vitest, against a seeded Postgres test database (TEST_DATABASE_URL)
pnpm typecheck && pnpm lint
```

The suite covers tool validation (unknown pieces, wrong metals, missing focus points, stock caps,
empty-bag checkout, no payment tool), the tool loop against a scripted OpenAI-compatible stream
(including Gemini's index-less parallel calls and thought-signature echo), the offline concierge
playing the whole showroom script, rupee parsing and the price guard, search, and orders priced
from the database, taking stock once and emptying the bag.

`scripts/journey.mjs` plays a conversation in real headless Chrome (Metal WebGL) and screenshots
each turn; `scripts/shoot.mjs` captures pages, `MOBILE=1` for a 390 × 844 phone;
`scripts/voicecheck.mjs` traces her speech (clip or stream, loudness) through a visit.

### Frame rate

The salon is bound by pixels, not geometry: switching off the floor reflection, the diamonds or the
consultant changed almost nothing, while the pixel ratio changed everything. On an M1 at a Retina
ratio of 2 it drew 18-27 fps; at 1.25 with 2x MSAA, 56-79 fps. `Salon.tsx` starts there and a small
governor adapts: down a step while frames run slow, up to 1.5 when there is room, never back up to
a level that was too slow, and if a step down does not help (a 30 fps energy saver) it restores
quality and stops. `node scripts/perf.mjs` measures uncapped frame times at the gate, the greeting
and with a piece floating (`LEVEL=n` pins a level).

## Layout

```
blender/               piece builders (products/*.py), the salon (salon/), the consultant (consultant/), shared libraries
prisma/                schema, migrations, seed from src/data/catalogue.ts
src/app/               pages (home, collections, product, compare, checkout, orders) and API routes
src/components/salon/  the 3D salon at "/": room, consultant, vitrines and the floating piece, camera director, voice, ambience
src/components/stage/  the R3F stage the other pages share: Stage, Piece, StudioEnv, StageSlot
src/components/concierge/  dock, action runner, receipts
src/server/concierge/  agent loop, tools, prompt + price guard, offline concierge
src/server/            catalogue, cart, orders, Stripe, session
```

## Deploying

Vercel with a hosted Postgres (Neon works): set `DATABASE_URL`, run `pnpm db:migrate && pnpm db:seed`
against it once, add the optional keys (`GEMINI_API_KEY` for her answers and her voice), and point a Stripe test webhook at
`/api/webhooks/stripe` (`checkout.session.completed`, `checkout.session.expired`,
`checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`).

## Notes and limits

- The consultant's assets come from MakeHuman's CC0 packs (downloaded once into `blender/.mpfb/`, not in
  the repository); rebuild her with `sh blender/consultant/setup.sh` then `sh blender/consultant/build.sh`.
- Aurelle, its pieces and prices are invented. The photographs are Cycles renders, not photography,
  and there are no photographs of the pieces being worn yet: Gemini's image models can generate
  them from the renders, but their free tier allows no requests.
- Speaking to her uses the browser's Web Speech API where available (Chrome, Edge, Safari).
- Gemini's speech models add a second or so before she starts a reply, on top of the agent's own
  time; the free tier's per-minute quota is enough for a demo, not for heavy traffic.
- Stripe Checkout and the webhook are implemented but have not been run against a Stripe account
  here; the demo payment path is what the tests and screenshots exercise.
