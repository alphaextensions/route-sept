// Makes someone staff, or ends it, on the local database only.
// Usage: npm run staff -- add|remove <email>
import { createClient, type User } from "@supabase/supabase-js";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!URL.canParse(url) || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) {
  fail("This works on the local database only.");
}
const [action, email, ...rest] = process.argv.slice(2);
if ((action !== "add" && action !== "remove") || !email || rest.length) fail("Usage: npm run staff -- add|remove <email>");

const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", { auth: { persistSession: false, autoRefreshToken: false } });

/** The admin API can't search by email, so this reads through the list. */
async function findUser(): Promise<User | undefined> {
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) fail(`Could not read the users: ${error.message}`);
    const user = data.users.find((candidate) => candidate.email === email.toLowerCase());
    if (user || !data.users.length) return user;
  }
}

const user = await findUser();
if (!user) fail("Nobody has signed in with this email yet.");
const { error } = await db.rpc("set_staff_by_script", { p_user: user.id, p_staff: action === "add" });
if (error) fail(`Could not change the staff list: ${error.message}`);
console.log(action === "add" ? "They are staff now." : "They are not staff any more.");
