/**
 * The Aurelle catalogue: the source the database is seeded from.
 *
 * Prices are whole rupees (INR) per metal; stock is per metal. Focus ids match the
 * `focus_<id>` / `cam_<id>` nodes in each piece's GLB (see blender/products/*.py), so
 * the concierge can only ask the viewer to look at something the model really has.
 */

export const CATEGORIES = ["necklaces", "rings", "earrings", "bracelets", "watches"] as const;
export type Category = (typeof CATEGORIES)[number];

export const METALS = ["yellow", "rose", "white", "platinum"] as const;
export type Metal = (typeof METALS)[number];

export type VariantSeed = {
  metal: Metal;
  sku: string;
  price: number;
  stock: number;
  leadTimeDays: number;
};

export type ProductSeed = {
  slug: string;
  name: string;
  category: Category;
  tagline: string;
  /** one spoken line: what the piece is, for the concierge */
  highlight: string;
  description: string;
  story: string;
  gemstone: "diamond" | "pearl" | null;
  caratTotal: number | null;
  variants: VariantSeed[];
  specs: { label: string; value: string }[];
  focus: { id: string; label: string }[];
  tags: string[];
  featured: boolean;
  pairsWith: string[];
};

const v = (metal: Metal, sku: string, price: number, stock: number, leadTimeDays = 21): VariantSeed => ({
  metal,
  sku,
  price,
  stock,
  leadTimeDays,
});

export const CATALOGUE: ProductSeed[] = [
  {
    slug: "aurora-necklace",
    name: "Aurora Pendant Necklace",
    category: "necklaces",
    tagline: "A sunrise in polished gold",
    highlight: "an 18 mm sunburst disc in polished 18k gold",
    description:
      "Twenty-four rays rise from a domed centre to a beaded rim, cut into an 18 mm disc of 18k gold. It hangs from a soldered bail on a fine cable chain.",
    story:
      "Aurora began as a pencil sketch of first light over the Arabian Sea, drawn from the window of our Kala Ghoda atelier. Each ray is cut and polished by hand, so the disc throws a different line of light every time it turns.",
    gemstone: null,
    caratTotal: null,
    variants: [v("yellow", "AUR-NK-Y", 48500, 6), v("rose", "AUR-NK-R", 48500, 3), v("white", "AUR-NK-W", 49500, 0, 18)],
    specs: [
      { label: "Metal", value: "18k gold" },
      { label: "Pendant", value: "18 mm disc, 1.8 mm deep" },
      { label: "Chain", value: "Cable chain, 42 cm, with a ring at 40 cm" },
      { label: "Weight", value: "approx. 4.2 g" },
      { label: "Clasp", value: "Spring ring" },
    ],
    focus: [
      { id: "home", label: "Full view" },
      { id: "pendant", label: "The pendant" },
      { id: "rays", label: "The rays" },
      { id: "bail", label: "The bail" },
      { id: "chain", label: "The chain" },
      { id: "clasp", label: "The clasp" },
    ],
    tags: ["gift", "everyday", "anniversary", "birthday", "for her", "gold", "minimal"],
    featured: true,
    pairsWith: ["soleil-bangle", "mira-earrings"],
  },
  {
    slug: "celestine-necklace",
    name: "Célestine Diamond Necklace",
    category: "necklaces",
    tagline: "A pear diamond in a halo of light",
    highlight: "a 0.70 ct pear diamond in a halo of 22 brilliants",
    description:
      "A 0.70 ct pear-shaped diamond held by a V claw at its point and three round claws, circled by a halo of 22 micro-pavé brilliants, on a fine cable chain.",
    story:
      "The pear is the most difficult shape to cut well: too long and it darkens, too short and it loses its line. We choose each Célestine stone for a faint bow-tie and a clean point, then set the halo stone by stone under the loupe.",
    gemstone: "diamond",
    caratTotal: 0.82,
    variants: [v("white", "CEL-NK-W", 285000, 2), v("yellow", "CEL-NK-Y", 285000, 1), v("rose", "CEL-NK-R", 285000, 0, 28)],
    specs: [
      { label: "Centre stone", value: "0.70 ct pear, G colour, VS1" },
      { label: "Halo", value: "22 round brilliants, 0.12 ct" },
      { label: "Total weight", value: "0.82 ct" },
      { label: "Pendant", value: "11.5 × 8.6 mm" },
      { label: "Chain", value: "Cable chain, 42 cm, with a ring at 40 cm" },
      { label: "Certificate", value: "IGI, centre stone" },
    ],
    focus: [
      { id: "home", label: "Full view" },
      { id: "pendant", label: "The pendant" },
      { id: "diamond", label: "The pear diamond" },
      { id: "halo", label: "The halo" },
      { id: "bail", label: "The bail" },
      { id: "chain", label: "The chain" },
      { id: "clasp", label: "The clasp" },
    ],
    tags: ["anniversary", "special occasion", "wife", "diamond", "milestone", "statement"],
    featured: true,
    pairsWith: ["stella-studs", "riviere-bracelet"],
  },
  {
    slug: "solene-ring",
    name: "Solène Solitaire Ring",
    category: "rings",
    tagline: "One carat, six claws, nothing else",
    highlight: "a 1.00 ct round brilliant held in six claws",
    description:
      "A 1.00 ct round brilliant held high in a six-claw crown, with a gallery rail beneath, on a band that tapers from 2.1 mm to 1.6 mm at the shoulders.",
    story:
      "Solène is our answer to the question we are asked most: what is the most beautiful way to set a single diamond? Six claws instead of four keep the outline round, and the tapered band lets the stone stand alone.",
    gemstone: "diamond",
    caratTotal: 1.0,
    variants: [
      v("platinum", "SOL-RG-P", 420000, 2),
      v("yellow", "SOL-RG-Y", 395000, 1),
      v("rose", "SOL-RG-R", 395000, 1),
    ],
    specs: [
      { label: "Centre stone", value: "1.00 ct round brilliant, F colour, VS1, Excellent cut" },
      { label: "Setting", value: "Six-claw crown with gallery rail" },
      { label: "Band", value: "2.1 mm, tapering to 1.6 mm" },
      { label: "Ring size", value: "US 6 / UK M, resized free within 60 days" },
      { label: "Certificate", value: "GIA" },
    ],
    focus: [
      { id: "home", label: "Full view" },
      { id: "stone", label: "The diamond" },
      { id: "claws", label: "The claws" },
      { id: "profile", label: "The profile" },
      { id: "band", label: "The band" },
    ],
    tags: ["engagement", "proposal", "anniversary", "diamond", "milestone", "classic"],
    featured: true,
    pairsWith: ["vela-band", "stella-studs"],
  },
  {
    slug: "vela-band",
    name: "Vela Half-Eternity Band",
    category: "rings",
    tagline: "Eleven stones, shoulder to shoulder",
    highlight: "eleven brilliants across the top, 0.55 ct in all",
    description:
      "Eleven 0.05 ct brilliants across the top of the band in shared claws, each seat drilled through so light reaches the stone from below.",
    story:
      "Vela was designed to sit beside Solène without touching it, but most clients wear it alone. Shared claws mean less metal between the stones, so the line of light runs almost unbroken.",
    gemstone: "diamond",
    caratTotal: 0.55,
    variants: [v("yellow", "VEL-RG-Y", 115000, 4), v("white", "VEL-RG-W", 115000, 3), v("rose", "VEL-RG-R", 115000, 2)],
    specs: [
      { label: "Stones", value: "11 round brilliants, 2.4 mm, G colour, VS" },
      { label: "Total weight", value: "0.55 ct" },
      { label: "Band", value: "2.7 mm wide, 1.9 mm deep, comfort fit" },
      { label: "Ring size", value: "US 6 / UK M, resized free within 60 days" },
    ],
    focus: [
      { id: "home", label: "Full view" },
      { id: "stones", label: "The stones" },
      { id: "claws", label: "The shared claws" },
      { id: "profile", label: "The profile" },
      { id: "band", label: "The band" },
    ],
    tags: ["wedding band", "anniversary", "stacking", "everyday", "diamond"],
    featured: false,
    pairsWith: ["solene-ring", "stella-studs"],
  },
  {
    slug: "mira-earrings",
    name: "Mira Pearl Drop Earrings",
    category: "earrings",
    tagline: "Akoya pearls under a point of light",
    highlight: "8 mm Akoya pearls under bezel-set diamonds",
    description:
      "8 mm Akoya pearls hang from bezel-set 0.10 ct diamonds on a pair of linked rings, so each pearl moves when you do.",
    story:
      "We buy Akoya pearls by the strand and match them in pairs by eye under north light: same size, same pink overtone, the same depth of lustre. Only about one strand in five gives us a perfect Mira pair.",
    gemstone: "pearl",
    caratTotal: 0.2,
    variants: [v("yellow", "MIR-ER-Y", 38500, 5), v("white", "MIR-ER-W", 38500, 4), v("rose", "MIR-ER-R", 38500, 2)],
    specs: [
      { label: "Pearls", value: "Akoya, 8–8.5 mm, AAA lustre" },
      { label: "Diamonds", value: "2 × 0.10 ct, bezel set" },
      { label: "Drop", value: "16 mm" },
      { label: "Fastening", value: "Post with push back" },
    ],
    focus: [
      { id: "home", label: "Full view" },
      { id: "pearl", label: "The pearl" },
      { id: "diamond", label: "The diamond top" },
      { id: "pair", label: "The pair" },
      { id: "post", label: "The post" },
    ],
    tags: ["gift", "bridal", "pearl", "everyday", "birthday", "for her", "classic"],
    featured: true,
    pairsWith: ["aurora-necklace", "soleil-bangle"],
  },
  {
    slug: "stella-studs",
    name: "Stella Diamond Studs",
    category: "earrings",
    tagline: "The everyday diamond, done properly",
    highlight: "a matched pair of 0.25 ct brilliants",
    description:
      "A matched pair of 0.25 ct round brilliants in four-claw martini baskets that sit close to the ear.",
    story:
      "Studs are the piece people wear every day for twenty years, so we treat them like a solitaire: matched stones, claws polished smooth so they never catch, and a basket deep enough to protect the girdle.",
    gemstone: "diamond",
    caratTotal: 0.5,
    variants: [v("white", "STE-ER-W", 82000, 6), v("yellow", "STE-ER-Y", 82000, 3), v("rose", "STE-ER-R", 82000, 2)],
    specs: [
      { label: "Stones", value: "2 × 0.25 ct round brilliant, G colour, VS2" },
      { label: "Total weight", value: "0.50 ct" },
      { label: "Setting", value: "Four-claw martini basket" },
      { label: "Fastening", value: "Post with push back" },
    ],
    focus: [
      { id: "home", label: "Full view" },
      { id: "diamond", label: "The diamond" },
      { id: "claws", label: "The claws" },
      { id: "pair", label: "The pair" },
      { id: "basket", label: "The basket" },
    ],
    tags: ["gift", "everyday", "birthday", "diamond", "classic", "for her"],
    featured: false,
    pairsWith: ["celestine-necklace", "solene-ring"],
  },
  {
    slug: "riviere-bracelet",
    name: "Rivière Tennis Bracelet",
    category: "bracelets",
    tagline: "Forty diamonds, one unbroken line",
    highlight: "forty brilliants, 3.00 ct in one unbroken line",
    description:
      "Thirty-nine four-claw box links and a tongue clasp with a figure-eight safety, set with forty round brilliants for 3.00 ct in total.",
    story:
      "A tennis bracelet lives or dies by its hinges. Each Rivière link is articulated so the bracelet falls like a ribbon, and the claws are checked twice before it leaves the bench.",
    gemstone: "diamond",
    caratTotal: 3.0,
    variants: [v("white", "RIV-BR-W", 460000, 1), v("yellow", "RIV-BR-Y", 460000, 1), v("rose", "RIV-BR-R", 460000, 0, 35)],
    specs: [
      { label: "Stones", value: "40 round brilliants, 2.75 mm, F–G colour, VS" },
      { label: "Total weight", value: "3.00 ct" },
      { label: "Length", value: "17.5 cm" },
      { label: "Width", value: "3.4 mm" },
      { label: "Clasp", value: "Tongue clasp with figure-eight safety" },
    ],
    focus: [
      { id: "home", label: "Full view" },
      { id: "stones", label: "The stones" },
      { id: "links", label: "The links" },
      { id: "clasp", label: "The clasp" },
    ],
    tags: ["anniversary", "milestone", "diamond", "statement", "special occasion"],
    featured: true,
    pairsWith: ["celestine-necklace", "stella-studs"],
  },
  {
    slug: "soleil-bangle",
    name: "Soleil Bangle",
    category: "bracelets",
    tagline: "Aurora's rays, around the wrist",
    highlight: "64 hand-cut gadroons in solid 18k gold",
    description:
      "An oval bangle in solid 18k gold with 64 hand-cut gadroons that fade to smooth at the edges, so it sits comfortably against the wrist.",
    story:
      "Soleil unrolls the Aurora sunburst into a band. The gadroons are cut one by one and polished by hand, which is why no two bangles catch the light in quite the same way.",
    gemstone: null,
    caratTotal: null,
    variants: [v("yellow", "SOL-BG-Y", 136000, 3), v("rose", "SOL-BG-R", 136000, 2), v("white", "SOL-BG-W", 139000, 1)],
    specs: [
      { label: "Metal", value: "Solid 18k gold" },
      { label: "Inside", value: "62 × 53 mm oval" },
      { label: "Width", value: "7.2 mm" },
      { label: "Weight", value: "approx. 16 g" },
    ],
    focus: [
      { id: "home", label: "Full view" },
      { id: "gadroons", label: "The gadroons" },
      { id: "profile", label: "The profile" },
      { id: "inside", label: "The inside" },
    ],
    tags: ["gift", "everyday", "stacking", "gold", "birthday", "for her"],
    featured: false,
    pairsWith: ["aurora-necklace", "mira-earrings"],
  },
  {
    slug: "heure-watch",
    name: "Heure 34 Automatic",
    category: "watches",
    tagline: "Mother-of-pearl, four diamonds, a heartbeat of gold",
    highlight: "a 34 mm gold case, a mother-of-pearl dial and four diamond markers",
    description:
      "A 34 mm 18k gold case with a mother-of-pearl dial, four diamond markers, dauphine hands and a domed sapphire crystal, on a bordeaux alligator strap.",
    story:
      "Heure is the first watch from the maison. The dial is cut from a single shell, so its colours drift as you turn your wrist, and the automatic calibre beneath runs for 42 hours off the drawer.",
    gemstone: "diamond",
    caratTotal: 0.06,
    variants: [v("yellow", "HEU-WT-Y", 680000, 2), v("rose", "HEU-WT-R", 680000, 1), v("white", "HEU-WT-W", 695000, 1)],
    specs: [
      { label: "Case", value: "34 mm, 18k gold, 8 mm thick" },
      { label: "Dial", value: "Mother-of-pearl, four diamond markers (0.06 ct)" },
      { label: "Movement", value: "Automatic calibre A-27, 42 h power reserve" },
      { label: "Crystal", value: "Domed sapphire, anti-reflective" },
      { label: "Strap", value: "Bordeaux alligator, gold pin buckle" },
      { label: "Water resistance", value: "30 m" },
    ],
    focus: [
      { id: "home", label: "Full view" },
      { id: "dial", label: "The dial" },
      { id: "markers", label: "The diamond markers" },
      { id: "hands", label: "The hands" },
      { id: "crown", label: "The crown" },
      { id: "lugs", label: "The lugs" },
      { id: "strap", label: "The strap" },
      { id: "caseback", label: "The case back" },
    ],
    tags: ["watch", "anniversary", "milestone", "gift", "classic"],
    featured: true,
    pairsWith: ["riviere-bracelet", "solene-ring"],
  },
];

export const METAL_LABEL: Record<Metal, string> = {
  yellow: "Yellow gold",
  rose: "Rose gold",
  white: "White gold",
  platinum: "Platinum",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  necklaces: "Necklaces",
  rings: "Rings",
  earrings: "Earrings",
  bracelets: "Bracelets",
  watches: "Watches",
};

export function productImages(slug: string, metals: Metal[]) {
  const base = `/images/products/${slug}`;
  return {
    hero: Object.fromEntries(metals.map((m) => [m, `${base}/hero-${m}.webp`])) as Partial<Record<Metal, string>>,
    detail: `${base}/detail.webp`,
    staged: `${base}/staged.webp`,
  };
}
