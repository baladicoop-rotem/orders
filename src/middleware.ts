import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

const MUTATING_METHODS = new Set(["POST", "PATCH", "DELETE", "PUT"]);
const CASH_TRANSFERS_BASE = "/api/admin/cash-transfers";
// Every mutation a volunteer-only account may perform is on their own cash
// transfers: add (POST to the base path), or edit/delete one they're already
// a party to (PATCH/DELETE on /[id]) — never the bulk "מילוי אוטומטי" action,
// which happens to share the same base path. This is coarse-grained
// path-level defense-in-depth; the route handlers themselves do the real
// per-transfer ownership check (existing row must already have the caller on
// one side) and force-set their own id, since middleware can't know which
// transfer a request targets without a DB round-trip.
function isVolunteerCashTransferPath(pathname: string): boolean {
  if (pathname === CASH_TRANSFERS_BASE) return true;
  if (!pathname.startsWith(`${CASH_TRANSFERS_BASE}/`)) return false;
  const rest = pathname.slice(CASH_TRANSFERS_BASE.length + 1);
  return rest !== "auto-fill" && rest !== "export";
}

// Everything under the "הגדרות" nav dropdown — volunteers don't see this
// menu at all, not just the page literally named "settings" (matches both
// the /woadmin page and its /api/admin route prefix for each).
const ADMIN_ONLY_PREFIXES = [
  "/settings",
  "/pickup-points",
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
  const isVolunteer = !!token.isVolunteer;

  // Volunteers never see the settings dropdown's pages/APIs at all.
  if (!isAdmin && isAdminOnlyPath(pathname)) {
    if (isApi) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const url = req.nextUrl.clone();
    url.pathname = "/woadmin";
    return NextResponse.redirect(url);
  }

  // Every other admin mutation requires admin, except the volunteer
  // cash-transfer allowlist above.
  if (!isAdmin && isApi && MUTATING_METHODS.has(req.method)) {
    const allowed = isVolunteer && isVolunteerCashTransferPath(pathname);
    if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/woadmin/:path*", "/api/admin/:path*"],
};
