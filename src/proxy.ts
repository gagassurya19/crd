/**
 * AC-01 (first line of defence): requests without a session cookie are sent
 * to /login. This only checks that a cookie exists; every page still verifies
 * the session on the server via requireUser()/requireAccess().
 */
import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const PUBLIC_PATHS = ["/login", "/api/auth"];

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();

  const hasSession = getSessionCookie(request, { cookiePrefix: "branchx" });
  if (!hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next internals and static files. /brand/ holds only the
  // public logo and /guide/ the help screenshots (dummy data), which the login
  // page shows before a session exists.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/|guide/).*)"],
};
