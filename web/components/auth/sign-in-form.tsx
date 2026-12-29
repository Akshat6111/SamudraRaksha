"use client";

import { TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { type Problem, signInProblem, toIndianNumber } from "@/lib/auth/sign-in";
import { browserClient } from "@/lib/supabase/client";
import { forgetTeamPage } from "@/lib/offline/saved-page";

type Way = "phone" | "email";

export function SignInForm() {
  const t = useTranslations("signin");
  const router = useRouter();
  const [way, setWay] = useState<Way>("phone");
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<Problem | "invalidPhone" | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(step: () => Promise<Problem | "invalidPhone" | null>) {
    setBusy(true);
    setProblem(null);
    try {
      setProblem(await step());
    } catch {
      setProblem("network");
    } finally {
      setBusy(false);
    }
  }

  const goHome = async () => {
    await forgetTeamPage().catch(() => {});
    router.replace("/home");
    router.refresh();
  };

  async function sendCode() {
    const number = toIndianNumber(phone);
    if (!number) return "invalidPhone" as const;
    // signing in never creates an account
    const { error } = await browserClient().auth.signInWithOtp({
      phone: number,
      options: { shouldCreateUser: false },
    });
    if (error) return signInProblem(error);
    setSentTo(number);
    setCode("");
    return null;
  }

  async function checkCode(number: string) {
    const { error } = await browserClient().auth.verifyOtp({
      phone: number,
      token: code.trim(),
      type: "sms",
    });
    if (error) return signInProblem(error);
    goHome();
    return null;
  }

  async function withPassword() {
    const { error } = await browserClient().auth.signInWithPassword({ email, password });
    if (error) return signInProblem(error);
    goHome();
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (way === "email") run(withPassword);
    else if (sentTo) run(() => checkCode(sentTo));
    else run(sendCode);
  }

  return (
    <>
      <Segmented<Way>
        label={t("method")}
        value={way}
        onChange={(next) => {
          setWay(next);
          setProblem(null);
        }}
        options={[
          { value: "phone", label: t("phone") },
          { value: "email", label: t("officers") },
        ]}
      />
      <form onSubmit={submit} noValidate className="mt-4 grid gap-3.5">
        {way === "phone" ? (
          <>
            <Field
              label={t("phoneLabel")}
              prefix="+91"
              name="phone"
              inputMode="numeric"
              autoComplete="tel-national"
              value={phone}
              readOnly={sentTo !== null}
              onChange={(event) => setPhone(event.target.value)}
              invalid={problem === "invalidPhone"}
            />
            {sentTo && (
              <Field
                key="code"
                label={t("codeLabel")}
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                value={code}
                onChange={(event) => setCode(event.target.value)}
                invalid={problem === "wrongCode"}
              />
            )}
          </>
        ) : (
          <>
            <Field
              key="email"
              label={t("email")}
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <Field
              key="password"
              label={t("password")}
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              invalid={problem === "wrongPassword"}
            />
          </>
        )}
        <Button type="submit" variant="dark" size="large" disabled={busy}>
          {way === "phone" && !sentTo ? t("sendCode") : t("title")}
        </Button>
      </form>
      <p role="alert" className="text-accent-deep mt-2 text-small empty:hidden">
        {problem && (
          <>
            <TriangleAlert aria-hidden="true" className="mr-1.5 inline size-4 align-[-3px]" />
            {t(problem)}
          </>
        )}
      </p>
      {way === "phone" && sentTo && (
        <div className="mt-2 flex gap-2">
          <Button size="small" onClick={() => run(sendCode)} disabled={busy}>
            {t("sendNew")}
          </Button>
          <Button
            size="small"
            onClick={() => {
              setSentTo(null);
              setProblem(null);
            }}
          >
            {t("changeNumber")}
          </Button>
        </div>
      )}
    </>
  );
}
