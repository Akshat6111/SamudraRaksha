"use client";

import { useState } from "react";

import { DemoBadge, KindBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, Sheet } from "@/components/ui/card";
import { Chip, StatusDot } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { StatusTag } from "@/components/ui/status-tag";
import { Tabs } from "@/components/ui/tabs";
import { TopBar } from "@/components/ui/top-bar";

export function Styleguide() {
  const [region, setRegion] = useState<"andhra" | "odisha">("andhra");
  const [open, setOpen] = useState(false);
  return (
    <>
      <TopBar title="Components">
        <DemoBadge label="Demo" />
      </TopBar>
      <main className="mx-auto grid max-w-3xl gap-8 p-6">
        <div className="flex flex-wrap gap-3">
          <Button variant="dark">Dark</Button>
          <Button variant="grey">Grey</Button>
          <Button>Outline</Button>
          <Button variant="safe">Mark back safe</Button>
          <Button disabled>Disabled</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Chip>
            <StatusDot tone="late" />
            <b>DEMO-007</b> · Overdue
          </Chip>
          <KindBadge label="AI forecast" />
          <StatusTag status="overdue" label="Overdue" />
          <StatusTag status="overdue" label="Overdue" pill />
          <StatusTag status="sea" label="At sea" />
          <StatusTag status="safe" label="Back safe" />
          <StatusTag status="cancelled" label="Cancelled" />
        </div>
        <Segmented
          label="Region"
          className="w-max"
          value={region}
          onChange={setRegion}
          options={[
            { value: "andhra", label: "Andhra" },
            { value: "odisha", label: "Odisha" },
          ]}
        />
        <Tabs
          label="Case sections"
          tabs={[
            { id: "case", label: "Case", content: <p className="p-4">Case details</p> },
            { id: "plan", label: "Search plan", content: <p className="p-4">Search plan</p> },
          ]}
        />
        <p className="font-figure text-5xl font-light">176 km²</p>
        <p className="flex gap-4 text-2xl">
          <span lang="te">జాగ్రత్త</span>
          <span lang="or">ସାବଧାନ</span>
          <span lang="hi">सावधान</span>
        </p>
        <Card>A landing card</Card>
        <Sheet className="p-6">
          <Field label="Phone number" prefix="+91" inputMode="numeric" />
        </Sheet>
        <Button variant="dark" onClick={() => setOpen(true)}>
          Open dialog
        </Button>
        <ConfirmDialog
          open={open}
          title="Close this rescue case?"
          cancelLabel="Keep open"
          confirmLabel="Close case"
          onClose={() => setOpen(false)}
        >
          Teams will be told the search has ended.
        </ConfirmDialog>
      </main>
    </>
  );
}
