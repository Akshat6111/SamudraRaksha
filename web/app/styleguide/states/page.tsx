import { CircleCheck, LifeBuoy, Sailboat, TriangleAlert } from "lucide-react";
import { notFound } from "next/navigation";

import {
  ForecastRunning,
  ListSkeleton,
  MapLoading,
  PanelSkeleton,
} from "@/components/states/loading";
import { StateCard } from "@/components/states/state-card";
import { Button } from "@/components/ui/button";

/** Development only: the shared states beside design/final/states.html. */
export default function StatesPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const box = "border-line rounded-card relative min-h-64 border";
  return (
    <main className="grid gap-4 p-6 lg:grid-cols-3">
      <div className={box}>
        <StateCard
          tone="good"
          icon={CircleCheck}
          title="All boats accounted for"
          text="No boat is overdue. 4 are at sea and due back later today."
        />
      </div>
      <div className={box}>
        <StateCard
          icon={Sailboat}
          title="No boats out today"
          text="When a boat from Kakinada starts a trip, it appears here."
        />
      </div>
      <div className={box}>
        <StateCard
          icon={LifeBuoy}
          title="No assignment"
          text="You will get a notification when the control room gives your team a zone."
        />
      </div>
      <div className={box}>
        <StateCard
          tone="bad"
          icon={TriangleAlert}
          title="Couldn’t run the forecast"
          text="The forecast server did not answer. The last GPS fix is still shown."
          action={<Button variant="dark">Retry</Button>}
        />
      </div>
      <div className={box}>
        <ForecastRunning
          title="Running 5,000 simulated drifts…"
          text="This usually takes 10–18 seconds. You can keep working."
        />
      </div>
      <div className={`${box} bg-sea`}>
        <MapLoading label="Loading the map…" />
      </div>
      <div className={box}>
        <ListSkeleton rows={4} />
      </div>
      <div className={box}>
        <PanelSkeleton />
      </div>
    </main>
  );
}
