import "server-only";

import { cookies } from "next/headers";

export const SID_COOKIE = "aurelle_sid";

/** The visitor's session id. proxy.ts guarantees one exists on every request. */
export async function getSid() {
  const jar = await cookies();
  return jar.get(SID_COOKIE)?.value ?? null;
}

export async function requireSid() {
  const sid = await getSid();
  if (!sid) throw new Error("no session");
  return sid;
}
