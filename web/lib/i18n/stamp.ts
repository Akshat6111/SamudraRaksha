/**
 * Indian date order and a 24-hour clock in Indian time, in the chosen language. Plain "en" would
 * write "Nov 13", which is not how dates are written here.
 */
export function stamp(locale: string, at: number | string | Date, withDay = true): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : `${locale}-IN`, {
    ...(withDay && { day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Kolkata",
  }).format(new Date(at));
}
