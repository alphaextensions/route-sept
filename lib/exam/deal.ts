/** Shuffles the list in place. */
export function shuffle<T>(list: T[], random: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const threeInARow = (list: number[]) => list.some((x, i) => i > 1 && x === list[i - 1] && x === list[i - 2]);

/**
 * A new option order per question: for each id, the original option indexes in displayed order.
 * The right answer (original option 0) uses the four positions equally, never three times running.
 */
export function deal(ids: string[], random: () => number = Math.random): Record<string, number[]> {
  const start = Math.floor(random() * 4);
  const balanced = ids.map((_, i) => (i + start) % 4);
  let positions = shuffle([...balanced], random);
  // Real randomness gets a valid order within a few tries. The cap only stops a broken
  // `random` from looping forever; the unshuffled deck is valid too.
  for (let tries = 0; threeInARow(positions); tries++) {
    positions = tries < 1000 ? shuffle(positions, random) : balanced;
  }

  return Object.fromEntries(
    ids.map((id, i) => {
      const order = shuffle([1, 2, 3], random);
      order.splice(positions[i], 0, 0);
      return [id, order];
    }),
  );
}
