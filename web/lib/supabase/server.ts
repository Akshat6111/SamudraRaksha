import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { supabaseKey, supabaseUrl } from "@/lib/env";

/** Supabase as the signed-in person, while a page is being built. Make one per request. */
export async function serverClient() {
  const store = await cookies();
  return createServerClient(supabaseUrl(), supabaseKey(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // a page cannot write cookies; proxy.ts refreshes the session before it runs
        }
      },
    },
  });
}
