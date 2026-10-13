import { NextResponse, type NextRequest } from "next/server";

const SID_COOKIE = "aurelle_sid";

/** Give every visitor an anonymous session id (cart, orders, concierge log) before any page renders. */
export function proxy(req: NextRequest) {
  if (req.cookies.get(SID_COOKIE)) return NextResponse.next();
  const sid = crypto.randomUUID();
  const headers = new Headers(req.headers);
  const cookie = headers.get("cookie");
  headers.set("cookie", `${cookie ? `${cookie}; ` : ""}${SID_COOKIE}=${sid}`);
  const res = NextResponse.next({ request: { headers } });
  res.cookies.set(SID_COOKIE, sid, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  });
  return res;
}

export const config = {
  matcher: ["/((?!_next/|models/|images/|favicon|.*\\.(?:glb|webp|png|jpg|svg|ico|woff2?)$).*)"],
};
