import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

// The admin panel and its API are for admins only (spec 4.9). Duty members
// never come through here: their week-scoped screens live outside /woadmin
// and authorize with the "החשבון שלי" session (src/lib/duty.ts).
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/woadmin/login") return NextResponse.next();

  const isApi = pathname.startsWith("/api/");
  const token = await getToken({ req, secret: process.env.SESSION_SECRET });
  if (token?.isAdmin) return NextResponse.next();

  if (isApi) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/woadmin/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/woadmin/:path*", "/api/admin/:path*"],
};
