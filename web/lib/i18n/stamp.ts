// Chrome has no Odia date data and would write English months, so Odia is put together here.
const ODIA_MONTHS = [
  "ଜାନୁଆରୀ",
  "ଫେବୃଆରୀ",
  "ମାର୍ଚ୍ଚ",
  "ଅପ୍ରେଲ",
  "ମଇ",
  "ଜୁନ",
  "ଜୁଲାଇ",
  "ଅଗଷ୍ଟ",
  "ସେପ୍ଟେମ୍ବର",
  "ଅକ୍ଟୋବର",
  "ନଭେମ୍ବର",
  "ଡିସେମ୍ବର",
];

/** "12 ନଭେମ୍ବର 2024, 17:30" in Indian time, the same on the server and in any browser. */
export function odiaDate(
  at: number | string | Date,
  { withDay = true, withYear = false } = {},
): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Kolkata",
  }).formatToParts(new Date(at));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)!.value;
  const time = `${get("hour")}:${get("minute")}`;
  if (!withDay) return time;
  const year = withYear ? ` ${get("year")}` : "";
  return `${get("day")} ${ODIA_MONTHS[Number(get("month")) - 1]}${year}, ${time}`;
}

/**
 * Indian date order and a 24-hour clock in Indian time, in the chosen language. Plain "en" would
 * write "Nov 13", which is not how dates are written here.
 */
export function stamp(locale: string, at: number | string | Date, withDay = true): string {
  if (locale === "or") return odiaDate(at, { withDay });
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : `${locale}-IN`, {
    ...(withDay && { day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Kolkata",
  }).format(new Date(at));
}
