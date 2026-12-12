"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, ShieldCheck } from "lucide-react";
import { AppBrandMark } from "@/components/branding/AppBrandMark";
import { ApiError, authApi } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import type { OtpPurpose } from "@/types";

export default function AuthPage() {
  const router = useRouter();
  const { isAuthenticated, isInitializing, hydrateSession, setAuth } = useAuthStore();

  const [mode, setMode] = useState<OtpPurpose>("login");
  const [step, setStep] = useState<"phone" | "otp">("phone");

  const [phone, setPhone] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    hydrateSession().then((ok) => {
      if (ok) {
        router.replace("/chat");
      }
    });
  }, [hydrateSession, router]);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace("/chat");
    }
  }, [isAuthenticated, router]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === "signup" && !displayName.trim()) {
      setError("Please enter your display name.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authApi.requestOtp(phone.trim(), mode);
      setDevOtp(res.dev_otp);
      setCountdown(res.expires_in);
      setOtp("");
      setStep("otp");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not send verification code.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const auth =
        mode === "signup"
          ? await authApi.signup({
              phone_number: phone.trim(),
              otp: otp.trim(),
              display_name: displayName.trim(),
              username: username.trim() || null,
            })
          : await authApi.login({
              phone_number: phone.trim(),
              otp: otp.trim(),
            });
      setAuth(auth);
      router.replace("/chat");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Verification failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (countdown > 240) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await authApi.requestOtp(phone.trim(), mode);
      setDevOtp(res.dev_otp);
      setCountdown(res.expires_in);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not resend OTP.");
    } finally {
      setSubmitting(false);
    }
  };

  if (isInitializing) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-signal-surface-light dark:bg-signal-canvas-dark">
        <div className="flex items-center gap-3 text-sm text-gray-500">
          <div className="h-5 w-5 rounded-full border-2 border-signal-blue border-t-transparent animate-spin" />
          <span>Restoring session...</span>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-[100dvh] flex items-center justify-center p-4 bg-signal-surface-light dark:bg-signal-canvas-dark">
      <div className="w-full max-w-md rounded-2xl border border-signal-border-light dark:border-signal-border-dark bg-white dark:bg-signal-sidebar-dark p-7 shadow-lg">
        <div className="flex flex-col items-center text-center mb-6">
          <AppBrandMark className="h-14 w-14 shadow-sm mb-3" />
          <h1 className="text-xl font-bold tracking-tight">Private Messenger</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Independent demo, not affiliated with Signal
          </p>
        </div>

        {step === "phone" && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-signal-surface-light dark:bg-signal-surface-dark mb-5">
            {(["login", "signup"] as OtpPurpose[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  setError(null);
                }}
                className={`py-2 rounded-lg text-sm font-medium transition ${
                  mode === tab
                    ? "bg-white dark:bg-signal-sidebar-dark shadow-xs text-signal-blue"
                    : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200"
                }`}
              >
                {tab === "login" ? "Sign In" : "Create Account"}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {step === "phone" ? (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                Phone Number
              </label>
              <input
                type="tel"
                required
                placeholder="+1 555 123 4567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
              />
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                Include country code (e.g., +1 or +91).
              </p>
            </div>

            {mode === "signup" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    placeholder="Alice Morgan"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                    Username (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    placeholder="@alice_morgan"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl text-sm font-semibold bg-signal-blue text-white hover:bg-signal-blue-hover disabled:opacity-50 transition"
            >
              {submitting ? "Sending OTP..." : "Continue"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setStep("phone");
                setDevOtp(null);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Change phone number ({phone})</span>
            </button>

            {devOtp && (
              <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-blue-800 dark:text-blue-200">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>
                    Local Dev OTP: <strong className="font-mono tracking-wider">{devOtp}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setOtp(devOtp)}
                  className="text-xs font-semibold text-signal-blue hover:underline shrink-0"
                >
                  Auto-fill
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                6-Digit Verification Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                autoFocus
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="w-full px-4 py-3 rounded-xl text-center text-lg font-mono tracking-[0.4em] bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || otp.length !== 6}
              className="w-full py-2.5 rounded-xl text-sm font-semibold bg-signal-blue text-white hover:bg-signal-blue-hover disabled:opacity-50 transition flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{submitting ? "Verifying..." : "Verify & Continue"}</span>
            </button>

            <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
              <span>
                {countdown > 0
                  ? `Code expires in ${Math.floor(countdown / 60)}:${String(
                      countdown % 60
                    ).padStart(2, "0")}`
                  : "Code expired"}
              </span>
              <button
                type="button"
                disabled={submitting || countdown > 240}
                onClick={handleResend}
                className="text-signal-blue font-medium hover:underline disabled:opacity-40"
              >
                Resend code
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
