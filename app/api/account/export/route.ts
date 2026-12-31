import { exportData } from "@/lib/account/service";
import { verifiedUser } from "@/lib/auth";

const headers = { "Cache-Control": "private, no-store" };
const sendTo = (path: string) => new Response(null, { status: 303, headers: { ...headers, Location: path } });

/** The learner's data as a file. It is opened by a link, so whatever goes wrong leads to a page and not to an error in JSON. */
export async function GET() {
  try {
    const user = await verifiedUser();
    if (!user?.email) return sendTo("/sign-in?next=%2Faccount");
    const data = await exportData(user.id, user.email);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        ...headers,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="route-sept-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    // Never the message, which could quote the learner.
    const { code, name } = error as Error & { code?: string | number };
    console.error("Download of a learner's data failed:", code ?? name);
    return sendTo("/account?download=failed");
  }
}
