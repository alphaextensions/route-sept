/** The estimated level in words. Maple red marks NCLC 7, the level that learners aim for. */
export function Level({ nclc }: { nclc: number }) {
  if (nclc < 4) return "Below NCLC 4";
  if (nclc >= 10) return "NCLC 10 or higher";
  return <>Roughly {nclc === 7 ? <span className="text-maple">NCLC 7</span> : `NCLC ${nclc}`}</>;
}
