import { AdminNav } from "@/components/admin/AdminNav";
import { Notices } from "@/components/admin/Notices";
import { requireStaff } from "@/lib/admin/staff";

/** Going from page to page doesn't run this again, so each page asks for itself too. */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireStaff();
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-5 py-6">
      <AdminNav />
      <Notices>{children}</Notices>
    </div>
  );
}
