/** "98765 43210" or "+91 98765 43210" as +919876543210; null when it is not an Indian number. */
export function toIndianNumber(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return null;
}

export type Problem = "notDemo" | "wrongCode" | "wrongPassword" | "tooMany" | "network" | "failed";

/** Which message to show for an error from Supabase Auth. */
export function signInProblem(error: { code?: string; name?: string }): Problem {
  switch (error.code) {
    // a number with no account, or one that is not a test number and so would need real SMS
    case "otp_disabled":
    case "signup_disabled":
    case "sms_send_failed":
    case "phone_provider_disabled":
      return "notDemo";
    case "otp_expired":
      return "wrongCode";
    case "invalid_credentials":
      return "wrongPassword";
    case "over_request_rate_limit":
    case "over_sms_send_rate_limit":
      return "tooMany";
  }
  return error.name === "AuthRetryableFetchError" ? "network" : "failed";
}
