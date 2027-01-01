import { redirect } from "next/navigation";
import { AuditList } from "@/components/admin/AuditList";
import { pageFrom, Pager } from "@/components/admin/parts";
import { listAudit } from "@/lib/admin/service";
import { requireStaff } from "@/lib/admin/staff";
import { staffTitle } from "@/lib/admin/title";

export const generateMetadata = staffTitle("Audit");

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  await requireStaff();
  const page = pageFrom((await searchParams).page);
  const { rows, more } = await listAudit(page);
  if (page > 1 && !rows.length) redirect("/admin/audit");
  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl sm:text-4xl">Audit</h1>
        <p className="mt-2 text-muted">Everything that staff did, newest first. Nobody can change it, but staff can remove a note that says too much about someone.</p>
      </div>
      {rows.length === 0 ? <p>Staff have done nothing yet.</p> : <AuditList entries={rows} about />}
      <Pager path="/admin/audit" page={page} more={more} />
    </main>
  );
}
