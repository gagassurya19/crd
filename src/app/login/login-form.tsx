"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { inputClass, labelClass, primaryButton } from "@/components/referral/ui";
import { authClient } from "@/lib/auth/client";
import { DEMO_ACCOUNTS } from "./demo-accounts";

export function LoginForm({ demoPassword }: { demoPassword: string | null }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const { error: signInError } = await authClient.signIn.email({ email, password });
    setPending(false);
    if (signInError) {
      // Generic message: never reveal whether the email exists.
      setError(
        signInError.status === 429
          ? "Terlalu banyak percobaan. Coba lagi sebentar lagi."
          : "Email atau password salah.",
      );
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {demoPassword && (
        <div className="rounded-md border border-dashed border-line-strong bg-canvas p-3">
          <p className="text-xs font-semibold text-muted">Akun demo (data dummy)</p>
          <div role="tablist" className="mt-2 flex flex-wrap gap-1.5">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                role="tab"
                aria-selected={email === a.email}
                onClick={() => {
                  setEmail(a.email);
                  setPassword(demoPassword);
                  setError(null);
                }}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                  email === a.email
                    ? "border-brand-800 bg-brand-800 text-white"
                    : "border-line-strong bg-white text-ink hover:border-brand-700 hover:text-brand-800"
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <label htmlFor="email" className={labelClass}>
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="password" className={labelClass}>
          Password
        </label>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className={`${inputClass} pr-11`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            {showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-danger-50 px-3 py-2 text-sm text-danger-800">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className={`${primaryButton} w-full`}
      >
        {pending && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
        {pending ? "Memproses…" : "Masuk"}
      </button>
    </form>
  );
}
