"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { rememberInvite } from "@/lib/auth/invite-return";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuthAdapter, AUTH_ENABLED, resolvedAuthMode } from "@/lib/auth";
import { confirmInviteSetPassword } from "@/lib/auth/custom-auth-adapter";
import { CheckCircle, Eye, EyeOff, Loader2, Lock, Mail, XCircle } from "lucide-react";
import { getApiBase } from "@/lib/api-client";
import { getInviteDetails } from "@/lib/team";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { InviteDetails } from "@/types/api";

// AUTH-BE-26 response when AUTH_CUSTOM_ENABLED is on: verify-otp already signs the user
// in as a normal own-auth session (no second login needed after set-password).
type VerifyOtpData = {
  sessionToken: string;
  workspaceId: string;
  role: string;
  email: string;
  accessToken?: string;
  expiresIn?: number;
  user?: { id: string; email: string };
};

async function sendOtp(inviteToken: string): Promise<{ email: string; expiresInMinutes: number }> {
  const res = await fetch(`${getApiBase()}/api/v1/invite-auth/send-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inviteToken }),
  });
  const body = await res.json() as { data?: { email: string; expiresInMinutes: number }; error?: string };
  if (!res.ok) throw new Error(body.error ?? "Failed to send code");
  return body.data!;
}

async function verifyOtp(inviteToken: string, otp: string): Promise<VerifyOtpData> {
  const res = await fetch(`${getApiBase()}/api/v1/invite-auth/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inviteToken, otp }),
  });
  const body = (await res.json()) as { data?: VerifyOtpData; error?: string };
  if (!res.ok) throw new Error(body.error ?? "Invalid code");
  return body.data!;
}

type OtpStep = "idle" | "sent" | "verified" | "done";

export default function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const adapter = useAuthAdapter();
  const { isLoaded, isSignedIn } = adapter.useSession();

  const [otpStep, setOtpStep] = useState<OtpStep>("idle");

  // Someone already signed in accepts this exact invite (the API checks the email matches);
  // a refusal comes back here as ?error= and is shown instead of bouncing to the dashboard.
  const acceptError = useSearchParams().get("error");
  useEffect(() => {
    if (AUTH_ENABLED && isLoaded && isSignedIn && otpStep === "idle" && !acceptError) {
      rememberInvite(token);
      window.location.assign("/app/api/auth/invite-accept");
    }
  }, [isLoaded, isSignedIn, otpStep, acceptError, token]);
  const [otpValue, setOtpValue] = useState("");
  const [otpEmail, setOtpEmail] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const invite = useQuery<InviteDetails>({
    queryKey: ["invite", token],
    queryFn: () => getInviteDetails(token),
    retry: false,
  });

  const sendOtpMut = useMutation({
    mutationFn: () => sendOtp(token),
    onSuccess: (data) => {
      setOtpEmail(data.email);
      setOtpStep("sent");
    },
  });

  const verifyOtpMut = useMutation({
    mutationFn: () => verifyOtp(token, otpValue.trim()),
    onSuccess: (data) => {
      // Held in memory only for this page's lifetime — never persisted (AUTH-FE-11). Used as
      // the bearer for set-password below; the real own-auth session is established there,
      // through the BFF, so the refresh cookie middleware needs is actually set.
      setSessionToken(data.sessionToken);
      setOtpStep("verified");
    },
  });

  const setPasswordMut = useMutation({
    mutationFn: async () => {
      if (resolvedAuthMode === "custom") {
        // Goes through the BFF (AUTH-FE-05) so the first-party refresh cookie gets set —
        // FE-07's middleware only trusts that cookie, not an in-memory token.
        await confirmInviteSetPassword(sessionToken, password);
        return;
      }
      const res = await fetch(`${getApiBase()}/api/v1/invite-auth/set-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
        body: JSON.stringify({ password }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to set password");
    },
    onSuccess: () => {
      if (resolvedAuthMode === "custom") {
        // Session cookie is now set — safe for middleware to admit the dashboard route.
        router.replace("/dashboard");
        return;
      }
      setOtpStep("done");
    },
  });

  const inviteData = invite.data;

  // /signin was the old Clerk page and 404s. The invite is remembered so that after signing in
  // (SSO or password) the callback accepts this exact invite and reports an email mismatch.
  const ssoSignInUrl = "/login";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-8 shadow-sm">

        {/* Loading */}
        {invite.isLoading && (
          <div className="flex flex-col items-center gap-3 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Loading invitation…</p>
          </div>
        )}

        {/* Not found / revoked */}
        {invite.isError && (
          <div className="flex flex-col items-center gap-3 text-center">
            <XCircle className="h-10 w-10 text-destructive" />
            <h1 className="font-serif text-3xl font-normal leading-tight sm:text-4xl">Invitation not found</h1>
            <p className="text-sm text-muted-foreground">This invite link is invalid or has been revoked.</p>
            <Button variant="outline" onClick={() => router.push("/dashboard")}>Go to dashboard</Button>
          </div>
        )}

        {/* Already accepted */}
        {inviteData?.accepted && (
          <div className="flex flex-col items-center gap-3 text-center">
            <CheckCircle className="h-10 w-10 text-green-500" />
            <h1 className="font-serif text-3xl font-normal leading-tight sm:text-4xl">Already accepted</h1>
            <p className="text-sm text-muted-foreground">This invitation has already been accepted.</p>
            <Button onClick={() => router.push("/dashboard")}>Go to dashboard</Button>
          </div>
        )}

        {/* Expired */}
        {inviteData && !inviteData.accepted && inviteData.expired && (
          <div className="flex flex-col items-center gap-3 text-center">
            <XCircle className="h-10 w-10 text-destructive" />
            <h1 className="font-serif text-3xl font-normal leading-tight sm:text-4xl">Invitation expired</h1>
            <p className="text-sm text-muted-foreground">Ask your workspace admin to send a new invite.</p>
          </div>
        )}

        {/* Valid invite */}
        {inviteData && !inviteData.accepted && !inviteData.expired && (
          <>
            {/* Workspace header */}
            <div className="mb-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-xl font-bold text-primary">
                {inviteData.workspaceName[0]?.toUpperCase()}
              </div>
              <h1 className="font-serif text-3xl font-normal leading-tight sm:text-4xl">You&apos;re invited!</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Join <strong>{inviteData.workspaceName}</strong> as {inviteData.role === "owner" || inviteData.role === "admin" ? "an" : "a"}{" "}
                <strong className="capitalize">{inviteData.role === "member" || !inviteData.role ? "team member" : inviteData.role}</strong>.
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Sent to {inviteData.email}</p>
            </div>

            {acceptError && (
              <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {acceptError}
              </div>
            )}

            {/* Step: Account created — sign in to continue */}
            {otpStep === "done" && (
              <div className="flex flex-col items-center gap-4 text-center">
                <CheckCircle className="h-10 w-10 text-green-500" />
                <div>
                  <h2 className="text-lg font-semibold">Account created!</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Sign in with your email and password to access <strong>{inviteData.workspaceName}</strong>.
                  </p>
                </div>
                <Button className="w-full" onClick={() => router.push(ssoSignInUrl)}>
                  Sign in to continue
                </Button>
              </div>
            )}

            {/* Step: Set password (after OTP verified) */}
            {otpStep === "verified" && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Lock className="h-4 w-4 text-primary" />
                  Set your password
                </div>
                <p className="text-xs text-muted-foreground">
                  Create a password to sign in to Skout with <strong>{otpEmail}</strong>.
                </p>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    placeholder="Choose a password (min. 8 chars)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {setPasswordMut.isError && (
                  <p className="text-sm text-destructive">{(setPasswordMut.error as Error).message}</p>
                )}
                <Button
                  onClick={() => setPasswordMut.mutate()}
                  disabled={setPasswordMut.isPending || password.length < 8}
                  className="w-full"
                >
                  {setPasswordMut.isPending
                    ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Setting password…</>
                    : "Set password & join workspace"}
                </Button>
              </div>
            )}

            {/* OTP flow — always shown (independent of auth mode) */}
            {otpStep === "idle" && (
              <div className="flex flex-col gap-4">
                {sendOtpMut.isError && (
                  <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {(sendOtpMut.error as Error).message}
                  </p>
                )}
                <Button
                  onClick={() => sendOtpMut.mutate()}
                  disabled={sendOtpMut.isPending}
                  className="w-full"
                >
                  {sendOtpMut.isPending
                    ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending code…</>
                    : <><Mail className="mr-2 h-4 w-4" />Send verification code</>}
                </Button>
                <div className="relative flex items-center">
                  <div className="flex-grow border-t border-border" />
                  <span className="mx-3 text-xs text-muted-foreground">or</span>
                  <div className="flex-grow border-t border-border" />
                </div>
                <Link
                  href={ssoSignInUrl}
                  onClick={() => rememberInvite(token)}
                  className="inline-flex h-9 w-full items-center justify-center rounded-md border border-border bg-background px-4 text-sm font-medium hover:bg-accent"
                >
                  Sign in with SSO
                </Link>
              </div>
            )}

            {otpStep === "sent" && (
              <div className="flex flex-col gap-3">
                <p className="text-center text-sm text-muted-foreground">
                  We sent a 6-digit code to <strong>{otpEmail}</strong>
                </p>
                <Input
                  placeholder="Enter 6-digit code"
                  value={otpValue}
                  onChange={(e) => setOtpValue(e.target.value)}
                  maxLength={6}
                  className="text-center text-xl tracking-widest"
                  autoFocus
                />
                {verifyOtpMut.isError && (
                  <p className="text-sm text-destructive">{(verifyOtpMut.error as Error).message}</p>
                )}
                <Button
                  onClick={() => verifyOtpMut.mutate()}
                  disabled={verifyOtpMut.isPending || otpValue.length < 6}
                  className="w-full"
                >
                  {verifyOtpMut.isPending
                    ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Verifying…</>
                    : "Verify code"}
                </Button>
                <button
                  type="button"
                  onClick={() => { setOtpStep("idle"); setOtpValue(""); }}
                  className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                >
                  Resend code
                </button>
              </div>
            )}

            <p className="mt-4 text-center text-xs text-muted-foreground">
              Expires {new Date(inviteData.expiresAt).toLocaleDateString()}
            </p>
          </>
        )}
      </div>
    </div>
  );
}