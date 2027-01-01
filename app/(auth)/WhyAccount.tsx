/** Why someone who pressed a button for the initial test stands before a form. */
export function WhyAccount({ next }: { next: string }) {
  if (!/^\/start(?![^/?#])/.test(next)) return null;
  return <p className="note">The initial test needs a free account, because it saves your answers and texts between its four parts.</p>;
}
