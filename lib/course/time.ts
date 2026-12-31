/** "25 minutes", and from an hour and a quarter on "1 hour 30 minutes". */
export function minutesText(minutes: number): string {
  const [hours, rest] = minutes < 75 ? [0, minutes] : [Math.floor(minutes / 60), minutes % 60];
  const part = (count: number, unit: string) => (count ? [`${count} ${unit}${count === 1 ? "" : "s"}`] : []);
  return [...part(hours, "hour"), ...part(rest, "minute")].join(" ");
}
