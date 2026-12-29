import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { DEMO_COOKIE } from "@/lib/auth/demo";
import { supabaseKey, supabaseUrl } from "@/lib/env";

/** Keep the sign-in cookie fresh. Who may see what is decided by each page, not here. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl(), supabaseKey(), {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });
  // must follow createServerClient directly, or people can be signed out at random
  const { data } = await supabase.auth.getClaims();
  // a real sign-in ends the demo, so signing out later does not fall back into it
  if (data?.claims && request.cookies.has(DEMO_COOKIE)) response.cookies.delete(DEMO_COOKIE);
  return response;
}

export const config = {
  // not the demo, the accuracy page or the replay, which need no account, not the drift API, which takes a token, and not files
  matcher: [
    "/((?!_next/static|_next/image|demo|proof|replay|drift-api|serwist|favicon.ico|.*\\.(?:svg|png|webp|json|webmanifest)$).*)",
  ],
};
