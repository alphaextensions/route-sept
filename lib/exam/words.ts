/** As the exam counts: anything between spaces that holds a letter or a digit. */
export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
}

export function countWords(text: string): number {
  return splitWords(text).length;
}
