import { notFound } from "next/navigation";

import { MapCheck } from "./map-check";

/** Development only: the shared map with one demo forecast, to compare with design/final. */
export default function MapCheckPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <MapCheck />;
}
