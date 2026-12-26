// /account: profile settings and student verification.
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/SiteHeader";
import VerifiedBadge from "@/components/VerifiedBadge";
import { EduVerifyForm, ProfileForm } from "@/components/AccountForms";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("name, has_car, edu_verified, school_domain")
    .eq("id", userId)
    .single();

  const card = "card space-y-3 p-5 sm:p-6";
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-xl space-y-6 px-4 py-8">
        <h1 className="display text-3xl font-extrabold">Account</h1>
        <section className={card}>
          <h2 className="font-semibold">Profile</h2>
          <ProfileForm name={profile?.name ?? ""} hasCar={Boolean(profile?.has_car)} />
        </section>
        <section className={card}>
          <h2 className="font-semibold">Student verification</h2>
          {profile?.edu_verified ? (
            <p className="flex items-center gap-2 text-sm"><VerifiedBadge school={profile.school_domain} /> You&apos;re verified.</p>
          ) : (
            <>
              <p className="text-sm text-muted">
                Verify a <strong>.edu</strong> email to get a 🎓 Verified student badge on your sublets, messages and reviews.
                It helps others trust you and keeps scammers out.
              </p>
              <EduVerifyForm />
            </>
          )}
        </section>
      </main>
    </div>
  );
}
