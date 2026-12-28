import { createBrowserClient } from "@supabase/ssr";

import { supabaseKey, supabaseUrl } from "@/lib/env";

/** Supabase as the signed-in person, in the browser. Row-level security limits what it sees. */
export const browserClient = () => createBrowserClient(supabaseUrl(), supabaseKey());
