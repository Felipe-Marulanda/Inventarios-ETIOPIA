import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export default function AdministrationLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <p className="rounded-xl bg-[var(--surface)] p-5 text-[var(--muted)]">
          Validando permisos…
        </p>
      }
    >
      <AdministrationAccess>{children}</AdministrationAccess>
    </Suspense>
  );
}

async function AdministrationAccess({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role,active")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.active || profile.role !== "admin") {
    redirect("/inventario");
  }

  return children;
}
