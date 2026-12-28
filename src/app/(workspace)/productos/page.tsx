import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ProductManager } from "@/components/product-manager";
import { createServerSupabase } from "@/lib/supabase/server";

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-[1400px] py-6 text-[var(--muted)]">
          Cargando productos…
        </main>
      }
    >
      <ProductsContent />
    </Suspense>
  );
}

async function ProductsContent() {
  await connection();
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile) redirect("/login");

  return <ProductManager role={profile.role} />;
}
