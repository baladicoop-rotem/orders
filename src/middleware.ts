import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

const MUTATING_METHODS = new Set(["POST", "PATCH", "DELETE", "PUT"]);
// Everything under the "הגדרות" nav dropdown — volunteers don't see this
// menu at all, not just the page literally named "settings" (matches both
// the /woadmin page and its /api/admin route prefix for each).
const ADMIN_ONLY_PREFIXES = [
  "/settings",
  "/suppliers",
  "/categories",
  "/users",
];

function isAdminOnlyPath(pathname: string): boolean {
  const rest = pathname.startsWith("/woadmin")
    ? pathname.slice("/woadmin".length)
    : pathname.startsWith("/api/admin")
      ? pathname.slice("/api/admin".length)
      : null;
  if (rest === null) return false;
  return ADMIN_ONLY_PREFIXES.some((p) => rest === p || rest.startsWith(`${p}/`));
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isLoginPage = pathname === "/woadmin/login";
  if (isLoginPage) return NextResponse.next();

  const needsAuth = pathname.startsWith("/woadmin") || pathname.startsWith("/api/admin");
  if (!needsAuth) return NextResponse.next();

  const isApi = pathname.startsWith("/api/");
  const token = await getToken({ req, secret: process.env.SESSION_SECRET });

  if (!token) {
    if (isApi) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/woadmin/login";
    return NextResponse.redirect(url);
  }

  const isAdmin = !!token.isAdmin;

  // Volunteers never see the settings dropdown's pages/APIs at all.
  if (!isAdmin && isAdminOnlyPath(pathname)) {
    if (isApi) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const url = req.nextUrl.clone();
    url.pathname = "/woadmin";
    return NextResponse.redirect(url);
  }

  // Every admin mutation requires admin. Duty members get round-scoped access
  // in phase 3 (docs/PLAN.md), outside this panel.
  if (!isAdmin && isApi && MUTATING_METHODS.has(req.method)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/woadmin/:path*", "/api/admin/:path*"],
};
