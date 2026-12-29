"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { demoTables, type Field, FIELDS, type Row, type TableId } from "@/lib/admin/demo";
import { change, search } from "@/lib/admin/edit";
import { cn } from "@/lib/cn";

import { type Editing, RowDialog } from "./row-dialog";

const TABLES: readonly TableId[] = ["users", "boats", "harbours"];
const ADD = { users: "addUser", boats: "addBoat", harbours: "addHarbour" } as const;
const EDIT = { users: "editUser", boats: "editBoat", harbours: "editHarbour" } as const;

/** Users, boats and harbours of the demo. Changes live in this page only and go on reload. */
export function AdminTables() {
  const t = useTranslations("admin");
  const [tables, setTables] = useState(demoTables);
  const [table, setTable] = useState<TableId>("users");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<(NonNullable<Editing> & { id: number | null }) | null>(
    null,
  );
  const fields = FIELDS[table];
  const say = (field: Field, value: string) =>
    field.says === "role"
      ? t(`role_${value as "admin"}`)
      : field.says === "boatType"
        ? t(`boatType_${value as "outboard"}`)
        : value;
  const shown = (row: Row) => row.values.map((value, i) => say(fields[i], value));
  const rows = search(tables[table], query, shown);

  function close(values: string[] | null) {
    if (values && editing) {
      setTables((now) =>
        change(
          now,
          editing.id === null
            ? { kind: "add", table, values }
            : { kind: "edit", table, id: editing.id, values },
        ),
      );
    }
    setEditing(null);
  }

  const cell = "max-lg:flex max-lg:justify-between max-lg:gap-3 lg:px-3 lg:py-2";

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-title font-semibold">{t(table)}</h2>
        <Button
          variant="dark"
          onClick={() =>
            setEditing({
              id: null,
              title: t(ADD[table]),
              values: fields.map((field) => field.options?.[0] ?? ""),
            })
          }
        >
          <Plus aria-hidden="true" className="size-4" />
          {t(ADD[table])}
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={t("tables")}
          value={table}
          onChange={(next) => {
            setTable(next);
            setQuery("");
          }}
          options={TABLES.map((id) => ({ value: id, label: `${t(id)} ${tables[id].length}` }))}
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t("search")}
          placeholder={t("search")}
          className="border-line rounded-input h-11 w-full border px-3.5 sm:w-64"
        />
      </div>
      {rows.length === 0 ? (
        <p className="text-grey py-6">{t("none")}</p>
      ) : (
        <table className="w-full text-left text-app max-lg:block">
          <thead className="text-grey text-small max-lg:hidden">
            <tr className="border-line border-b">
              {fields.map((field) => (
                <th key={field.id} scope="col" className="px-3 py-2 font-medium">
                  {t(field.id)}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 font-medium">
                {t("status")}
              </th>
              <th scope="col" className="px-3 py-2">
                <span className="sr-only">{t("actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="max-lg:grid max-lg:gap-3">
            {rows.map((row) => {
              const values = shown(row);
              return (
                <tr
                  key={row.id}
                  className={cn(
                    "border-line max-lg:grid max-lg:gap-1.5 max-lg:rounded-card max-lg:border max-lg:p-4 lg:border-b",
                    row.disabled && "text-grey bg-wash",
                  )}
                >
                  {values.map((value, i) =>
                    i === 0 ? (
                      <th key={fields[i].id} scope="row" className={cn(cell, "font-bold")}>
                        {value}
                      </th>
                    ) : (
                      <td key={fields[i].id} className={cell}>
                        <span className="text-grey lg:hidden">{t(fields[i].id)}</span>
                        <span className="max-lg:text-right">{value}</span>
                      </td>
                    ),
                  )}
                  <td className={cell}>
                    <span className="text-grey lg:hidden">{t("status")}</span>
                    <span className={row.disabled ? "font-semibold" : "text-safe"}>
                      {row.disabled ? t("disabled") : t("active")}
                    </span>
                  </td>
                  <td className="lg:px-3 lg:py-2">
                    <span className="flex justify-end gap-2 max-lg:mt-1">
                      <Button
                        size="small"
                        aria-label={`${t("edit")} ${values[0]}`}
                        onClick={() =>
                          setEditing({ id: row.id, title: t(EDIT[table]), values: row.values })
                        }
                      >
                        {t("edit")}
                      </Button>
                      <Button
                        size="small"
                        aria-label={`${row.disabled ? t("enable") : t("disable")} ${values[0]}`}
                        onClick={() =>
                          setTables((now) => change(now, { kind: "toggle", table, id: row.id }))
                        }
                      >
                        {row.disabled ? t("enable") : t("disable")}
                      </Button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="text-grey mt-4 text-caption">{t("demoNote")}</p>
      <RowDialog editing={editing} fields={fields} say={say} onClose={close} />
    </>
  );
}
