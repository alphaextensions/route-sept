/** French puts a space inside « » and before ? ! : ; which must not end a line. */
export const unbroken = (text: string) => text.replace(/(?<=«) | (?=[»?!:;])/g, "\u00a0");

/** Explanations are in English and quote the recording between French quotation marks. */
export const withFrench = (text: string) =>
  unbroken(text).split(/(«[^»]*»)/).map((part, i) => (i % 2 ? <span key={i} lang="fr">{part}</span> : part));
