/**
 * CSV download of referrals for one week, month or year (reconciliation with
 * head office). Session user only; branch_manager or bbc, checked here, in the
 * service (direct-request safe) and by RLS. Each download is audit-logged.
 */
import { withUser } from "@/db/client";
import { parseExportParams } from "@/domain/export";
import { canAccess } from "@/lib/auth/access";
import { getCurrentUser } from "@/lib/auth/session";
import { jakartaDate } from "@/lib/dates";
import { buildReferralExport } from "@/server/referrals/export";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Silakan login", { status: 401, headers: NO_STORE });
  if (!canAccess("/ekspor", user.roles)) {
    return new Response("Anda tidak berhak mengekspor data referral", { status: 403, headers: NO_STORE });
  }

  const sp = new URL(req.url).searchParams;
  const params = parseExportParams(
    { periode: sp.get("periode"), tanggal: sp.get("tanggal"), dasar: sp.get("dasar"), status: sp.get("status") },
    jakartaDate(new Date()),
  );

  let file;
  try {
    file = await buildReferralExport(withUser, user.id, params, { fullCustomerData: sp.get("lengkap") === "1" });
  } catch (err) {
    console.error("referral export failed", err);
    return new Response("Terjadi kesalahan. Coba lagi beberapa saat lagi.", { status: 500, headers: NO_STORE });
  }
  if (!file) return new Response("Anda tidak berhak mengekspor data referral", { status: 403, headers: NO_STORE });

  return new Response(file.csv, {
    status: 200,
    headers: {
      ...NO_STORE,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
