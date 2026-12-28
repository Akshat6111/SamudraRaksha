/**
 * The browser-visible settings. Next.js fills each name in at build time only when it is written
 * out in full, and only the publishable Supabase key may ever appear here.
 */
function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`set ${name} in web/.env.local`);
  return value;
}

export const supabaseUrl = () =>
  required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);

export const supabaseKey = () =>
  required(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );

export const apiUrl = () =>
  required("NEXT_PUBLIC_API_URL", process.env.NEXT_PUBLIC_API_URL).replace(/\/+$/, "");
