import { notFound } from "next/navigation";
import { withUser } from "@/db/client";
import { requireAccess } from "@/lib/auth/session";
import { listUsers } from "@/server/admin/service";
import { PageHeader } from "@/components/ui/page-header";
import { UserTable } from "./user-table";

export default async function Page() {
  const user = await requireAccess("/admin/user");
  const data = await listUsers(withUser, user.id);
  if (!data) notFound();
  const positions = data.positions.map((p) => ({ code: p.code, name: p.name }));
  const rolesOf = new Map(data.positions.map((p) => [p.code, p.roles.join(", ")]));

  return (
    <section>
      <PageHeader
        title="Personel"
        description="Peran aplikasi mengikuti jabatan. Akun nonaktif tidak bisa login."
      />
      <UserTable
        users={data.users.map((u) => ({ ...u, roles: rolesOf.get(u.positionCode) ?? "" }))}
        positions={positions}
        selfId={user.id}
      />
    </section>
  );
}
