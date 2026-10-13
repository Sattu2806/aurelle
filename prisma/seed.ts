import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { CATALOGUE } from "../src/data/catalogue";
import { PrismaClient } from "../src/generated/prisma/client";

/** Upserts the catalogue. Safe to re-run: prices, copy and stock follow catalogue.ts. */
export async function seed(db: PrismaClient) {
  for (const [i, p] of CATALOGUE.entries()) {
    const data = {
      name: p.name,
      category: p.category,
      tagline: p.tagline,
      highlight: p.highlight,
      description: p.description,
      story: p.story,
      gemstone: p.gemstone,
      caratTotal: p.caratTotal,
      specs: p.specs,
      focus: p.focus,
      tags: p.tags,
      pairsWith: p.pairsWith,
      featured: p.featured,
      sortOrder: i,
    };
    const product = await db.product.upsert({ where: { slug: p.slug }, create: { slug: p.slug, ...data }, update: data });
    for (const v of p.variants) {
      await db.variant.upsert({
        where: { sku: v.sku },
        create: { ...v, productId: product.id },
        update: { metal: v.metal, price: v.price, stock: v.stock, leadTimeDays: v.leadTimeDays, productId: product.id },
      });
    }
  }
}

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  await seed(db);
  const count = await db.product.count();
  console.log(`seeded ${count} pieces`);
  await db.$disconnect();
}

if (process.argv[1]?.endsWith("seed.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
