import { notFound } from "next/navigation";

import { ApiCheck } from "./api-check";

/** Development only: call the live drift API from the browser and see what comes back. */
export default function ApiCheckPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <ApiCheck />;
}
