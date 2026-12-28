import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { type MapMarker, SeaMap } from "@/components/map/sea-map";
import { circle } from "@/lib/trips/logic";
import type { Boat } from "@/lib/trips/types";
import type { LngLat } from "@/lib/map/geometry";

/** The sea off the harbour. The camera is set once, so a tap never moves the map. */
export function AreaMap({
  harbour,
  centre,
  km,
  onPick,
}: {
  harbour: Boat["harbour"];
  centre: LngLat | null;
  km: number;
  onPick: (at: LngLat) => void;
}) {
  const t = useTranslations("phone");
  const [lon, lat] = harbour.at;
  // the coast here runs south-west to north-east, so the sea lies to the south-east
  const points = useMemo<LngLat[]>(
    () => [
      [lon - 0.15, lat + 0.1],
      [lon + 0.75, lat - 0.45],
    ],
    [lon, lat],
  );
  const markers = useMemo<MapMarker[]>(
    () => [{ kind: "town", text: harbour.name, at: harbour.at, anchor: "right" }],
    [harbour],
  );
  const area = useMemo(() => (centre ? circle(centre, km) : undefined), [centre, km]);
  return (
    <SeaMap
      label={t("areaMap")}
      unavailableLabel={t("areaMap")}
      className="rounded-card h-72 flex-none overflow-hidden"
      points={points}
      padding={{ top: 16, bottom: 16, side: 16 }}
      markers={markers}
      area={area}
      onTap={onPick}
      globe={false}
    />
  );
}
