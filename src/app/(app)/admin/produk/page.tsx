import { notFound } from "next/navigation";
import { withUser } from "@/db/client";
import { requireAccess } from "@/lib/auth/session";
import { listProducts } from "@/server/admin/service";
import { PageHeader } from "@/components/ui/page-header";
import { ProductTable } from "./product-table";

export default async function Page() {
  const user = await requireAccess("/admin/produk");
  const data = await listProducts(withUser, user.id);
  if (!data) notFound();

  return (
    <section>
      <PageHeader
        title="Produk"
        description="Produk baru otomatis mendapat aturan reward default dari Konfigurasi. Produk nonaktif tidak bisa dipilih di lead baru."
      />
      <ProductTable
        products={data.products.map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          retentionMonths: p.retentionMonths,
          active: p.active,
        }))}
        defaultRetentionMonths={data.defaultRetentionMonths}
      />
    </section>
  );
}
