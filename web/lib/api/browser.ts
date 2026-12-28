import { browserClient } from "@/lib/supabase/client";

import { type Api, createApi } from "./client";

let api: Api | undefined;

/** The drift API as the signed-in person, for client components. */
export function browserApi(): Api {
  api ??= createApi({
    // our own address: app/drift-api passes the call on to the API
    baseUrl: "/drift-api",
    getToken: async () => {
      const { data } = await browserClient().auth.getSession();
      return data.session?.access_token ?? null;
    },
  });
  return api;
}
