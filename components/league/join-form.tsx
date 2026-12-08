"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/db-browser";
import { joinLeague } from "@/lib/invitations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";

export function JoinForm({
  code,
  email: initialEmail,
  sig,
  emailLocked,
  leagueName,
  referral = "",
  initialName = "",
}: {
  code: string;
  email: string;
  sig: string;
  emailLocked: boolean;
  leagueName: string;
  referral?: string;
  initialName?: string;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [displayName, setDisplayName] = useState(initialName);
  const [joined, setJoined] = useState(false);
  // "verify": we've emailed a one-time code; the join completes once it's entered.
  const [stage, setStage] = useState<"details" | "verify">("details");
  const [otp, setOtp] = useState("");
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();

  /** Where the emailed magic link lands: back here, signed in, details kept. */
  function returnUrl(): string {
    const params = new URLSearchParams();
    if (sig) {
      params.set("email", email.trim().toLowerCase());
      params.set("sig", sig);
    }
    params.set("name", displayName.trim());
    if (referral) params.set("ref", referral);
    const next = `/league/${encodeURIComponent(code)}/join?${params.toString()}`;
    return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
  }

  async function attemptJoin(): Promise<"joined" | "verify_email" | null> {
    const res = await joinLeague({
      code,
      email: email.trim(),
      sig,
      displayName: displayName.trim(),
      ref: referral || undefined,
    });
    if (!res.ok) {
      toast({
        title: "Couldn’t join",
        description: res.error,
        variant: "destructive",
      });
      return null;
    }
    return res.data.status;
  }

  function verifyAndJoin() {
    if (!otp.trim()) {
      toast({ title: "Enter the 6-digit code." });
      return;
    }
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: otp.trim(),
        type: "email",
      });
      if (error) {
        toast({
          title: "Invalid or expired code",
          description: error.message,
          variant: "destructive",
        });
        return;
      }
      const status = await attemptJoin();
      if (status === "joined") setJoined(true);
    });
  }

  function submit() {
    if (!emailLocked && !email.trim()) {
      toast({ title: "Enter your email to join." });
      return;
    }
    if (!displayName.trim()) {
      toast({ title: "Enter your name to join." });
      return;
    }
    startTransition(async () => {
      const status = await attemptJoin();
      if (status === "joined") {
        setJoined(true);
        return;
      }
      if (status !== "verify_email") return;

      // Prove the email before joining: Supabase sends a code and a magic link.
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: { shouldCreateUser: true, emailRedirectTo: returnUrl() },
      });
      if (error) {
        toast({
          title: "Couldn’t send the code",
          description: error.message,
          variant: "destructive",
        });
        return;
      }
      setStage("verify");
    });
  }

  if (joined) {
    return (
      <div className="text-center">
        <h2 className="font-display text-4xl tracking-wide text-foreground">
          You&rsquo;re in! 🎉
        </h2>
        <p className="mt-3 text-muted-foreground">
          You&rsquo;ve joined <span className="text-foreground">{leagueName}</span>.
          Make your predictions before each match kicks off.
        </p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <Button asChild>
            <Link href={`/league/${code}/predict`}>Make your predictions</Link>
          </Button>
          <Link
            href={`/league/${code}/leaderboard`}
            className="text-sm text-muted-foreground underline hover:text-foreground"
          >
            View the leaderboard
          </Link>
        </div>
      </div>
    );
  }

  if (stage === "verify") {
    return (
      <div className="w-full max-w-sm space-y-4">
        <div className="space-y-2">
          <label htmlFor="otp" className="text-sm font-medium text-foreground">
            Enter the code sent to {email.trim().toLowerCase()}
          </label>
          <Input
            id="otp"
            inputMode="numeric"
            autoFocus
            maxLength={6}
            value={otp}
            placeholder="123456"
            onChange={(e) => setOtp(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && verifyAndJoin()}
            className="text-center font-mono text-lg tracking-[0.4em]"
          />
        </div>
        <Button className="w-full" onClick={verifyAndJoin} disabled={pending}>
          {pending ? "Verifying…" : `Verify & join ${leagueName}`}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Or tap the link in the same email to finish joining.
        </p>
        <button
          type="button"
          onClick={() => {
            setStage("details");
            setOtp("");
          }}
          className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm space-y-4">
      <div className="space-y-2">
        <label htmlFor="email" className="text-sm font-medium text-foreground">
          Email
        </label>
        <Input
          id="email"
          type="email"
          value={email}
          readOnly={emailLocked}
          autoFocus={!emailLocked}
          placeholder="you@company.com"
          onChange={(e) => setEmail(e.target.value)}
          className="font-mono text-sm"
        />
      </div>
      <div className="space-y-2">
        <label htmlFor="displayName" className="text-sm font-medium text-foreground">
          Display name
        </label>
        <Input
          id="displayName"
          autoFocus={emailLocked}
          value={displayName}
          placeholder="Alex Morgan"
          onChange={(e) => setDisplayName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
      </div>
      <Button className="w-full" onClick={submit} disabled={pending}>
        {pending ? "Joining…" : `Join ${leagueName}`}
      </Button>
    </div>
  );
}
