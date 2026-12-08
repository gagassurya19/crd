import { redirect } from "next/navigation";
import { BadgeCheck, FilePlus2, Gift } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { BrandMark } from "@/components/ui/brand-mark";
import { LoginForm } from "./login-form";
import { HelpButton } from "./help-dialog";
import { demoPassword } from "./demo-accounts";

export const metadata = { title: "Masuk" };

const FLOW = [
  { icon: FilePlus2, title: "Catat lead", text: "Semua staf mencatat nasabah yang dirujuk ke produk cabang." },
  { icon: BadgeCheck, title: "Verifikasi internal", text: "Pemroses membukukan, verifikator cabang memeriksa (maker–checker)." },
  { icon: Gift, title: "Poin reward", text: "Referral terverifikasi menjadi poin untuk perujuk dan pemroses." },
] as const;

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <main className="flex flex-1 flex-col lg:flex-row">
      <section className="hidden flex-col justify-between bg-brand-900 px-12 py-10 text-white lg:flex lg:w-[44%]">
        <BrandMark tone="dark" />
        <div className="max-w-md">
          {/* <p className="text-sm font-medium tracking-wider text-gold-500 uppercase">KCP Jakarta TIM</p> */}
          <h1 className="mt-3 text-3xl leading-snug font-semibold">
            Referral produk cabang, tercatat dan terverifikasi di satu tempat.
          </h1>
          <ol className="mt-10 space-y-6">
            {FLOW.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-white/15 bg-brand-800">
                  <Icon aria-hidden="true" className="size-5 text-gold-500" />
                </span>
                <div>
                  <p className="font-medium">
                    <span className="mr-2 font-mono text-sm text-brand-100">0{i + 1}</span>
                    {title}
                  </p>
                  <p className="mt-0.5 text-sm text-brand-100">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <p className="text-xs text-brand-100/80">Aplikasi internal cabang. Akses hanya untuk staf terdaftar.</p>
      </section>

      <section className="flex flex-1 flex-col">
        <div className="flex items-center justify-between bg-brand-900 px-4 py-3 lg:hidden">
          <BrandMark tone="dark" />
        </div>
        <div className="flex flex-1 items-center justify-center px-4 py-10">
          <div className="w-full max-w-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold text-ink">Masuk</h2>
                <p className="mt-1 text-sm text-muted">Gunakan akun yang dibuat oleh BBC.</p>
              </div>
              <HelpButton />
            </div>
            <div className="mt-6 rounded-lg border border-line bg-white p-5 shadow-card">
              <LoginForm demoPassword={demoPassword(process.env)} />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
