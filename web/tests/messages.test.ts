// @vitest-environment node
import { describe, expect, it } from "vitest";

import { LOCALES, parseLocale } from "@/lib/i18n/locales";

import en from "../messages/en.json";
import hi from "../messages/hi.json";
import or from "../messages/or.json";
import te from "../messages/te.json";

type Tree = { [key: string]: string | boolean | Tree };

/** "status.overdue" -> its text, for every leaf. */
function flat(tree: Tree, prefix = ""): [string, string | boolean][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "object" ? flat(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]],
  );
}

const placeholders = (text: string | boolean) =>
  String(text)
    .match(/\{\w+\}/g)
    ?.sort() ?? [];
const english = flat(en as Tree);

describe.each([
  ["te", te],
  ["or", or],
  ["hi", hi],
])("%s messages", (_, messages) => {
  const other = new Map(flat(messages as Tree));

  it("has the same entries as English", () => {
    expect([...other.keys()].sort()).toEqual(english.map(([key]) => key).sort());
  });

  it("fills every entry, with the same placeholders", () => {
    for (const [key, value] of english) {
      expect(String(other.get(key)).trim(), key).not.toBe("");
      expect(placeholders(other.get(key) ?? ""), key).toEqual(placeholders(value));
    }
  });

  it("is marked as an unreviewed draft", () => {
    expect(other.get("meta.reviewed")).toBe(false);
  });
});

describe("parseLocale", () => {
  it("accepts the four languages and falls back to English", () => {
    expect(LOCALES.map((locale) => parseLocale(locale))).toEqual(["en", "te", "or", "hi"]);
    expect(parseLocale("fr")).toBe("en");
    expect(parseLocale(undefined)).toBe("en");
  });
});
