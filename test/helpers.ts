import type { StageContext } from "@/lib/concierge-protocol";
import { getCatalogue } from "@/server/catalogue";
import type { TurnState } from "@/server/concierge/tools";
import { db } from "@/server/db";

export const sid = () => `test-${Math.random().toString(36).slice(2, 10)}`;

export async function turnState(stage: StageContext = { mode: "home" }, shown: string[] = [], who = sid()): Promise<TurnState> {
  return { sid: who, catalogue: await getCatalogue(), stage, shown, actions: [] };
}

/** Reset stock to the catalogue between tests that buy things. */
export async function restock() {
  const { seed } = await import("../prisma/seed");
  await seed(db);
}
