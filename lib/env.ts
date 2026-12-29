/** The settings the site can't run without. Each is written out in full, because Next.js replaces that text in the build. */
const settings = {
  NEXT_PUBLIC_SUPABASE_URL: () => process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: () => process.env.SUPABASE_SERVICE_ROLE_KEY,
  SITE_URL: () => process.env.SITE_URL,
};
type Name = keyof typeof settings;

/** Names only, never values: this ends up in the logs. */
const missing = (names: string[]) => new Error(`Missing ${names.join(", ")}. See .env.example.`);

export function env(name: Name): string {
  const value = settings[name]();
  if (!value) throw missing([name]);
  return value;
}

/** Throws one error that names every missing setting. */
export function checkEnv(): void {
  const names = (Object.keys(settings) as Name[]).filter((name) => !settings[name]());
  if (names.length) throw missing(names);
}
