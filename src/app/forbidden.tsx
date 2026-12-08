import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { primaryButton } from "@/components/referral/ui";

export default function Forbidden() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <EmptyState
          icon={<ShieldAlert aria-hidden="true" className="size-5" />}
          title={<span className="text-base">Akses ditolak</span>}
          description="Anda tidak memiliki hak untuk membuka halaman ini. Hubungi BBC bila menurut Anda ini keliru."
          action={
            <Link href="/" className={primaryButton}>
              Kembali ke Beranda
            </Link>
          }
        />
      </div>
    </main>
  );
}
