import { withUser } from "@/db/client";
import { requireUser } from "@/lib/auth/session";
import { getLeadFormOptions } from "@/server/referrals/queries";
import { LeadForm } from "./lead-form";
import { PageHeader } from "@/components/ui/page-header";

export default async function NewReferralPage() {
  const user = await requireUser();
  const options = await getLeadFormOptions(withUser, user.id);

  return (
    <section className="mx-auto w-full max-w-md">
      <PageHeader
        back={{ href: "/referral", label: "Referral saya" }}
        title="Catat lead"
        description="Cukup pilih produk dan isi no. HP atau CIF nasabah."
      />
      <div>
        <LeadForm options={options} currentUserId={user.id} />
      </div>
    </section>
  );
}
