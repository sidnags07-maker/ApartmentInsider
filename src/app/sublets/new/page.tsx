// /sublets/new: the "post a sublet" page. Logged-in users only.
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/SiteHeader";
import SubletForm from "@/components/SubletForm";

export const metadata = { title: "Post a sublet" };

export default async function NewSubletPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <SubletForm userId={userId} />
    </div>
  );
}
