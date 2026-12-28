import { notFound } from "next/navigation";

import { Styleguide } from "./styleguide";

/** Development only: every shared component in one place, to compare with design/final. */
export default function StyleguidePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Styleguide />;
}
