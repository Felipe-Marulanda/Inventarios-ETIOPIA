import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { WorkspaceShell } from "@/components/workspace-shell";
import { createServerSupabase } from "@/lib/supabase/server";

export default function WorkspaceLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-screen-2xl px-5 py-10 text-sm text-[var(--muted)]">
          Cargando espacio de trabajo…
        </main>
      }
    >
      <WorkspaceAccess>{children}</WorkspaceAccess>
    </Suspense>
  );
}

async function WorkspaceAccess({ children }: { children: React.ReactNode }) {
  await connection();
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("name,role,active")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.active) redirect("/login");

  if (profile.role === "admin") {
    const { data: assurance, error: assuranceError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

    if (assuranceError || assurance.currentLevel !== "aal2") {
      redirect("/login?mfa=required");
    }
  }

  return (
    <WorkspaceShell role={profile.role} name={profile.name}>
      {children}
    </WorkspaceShell>
  );
}
