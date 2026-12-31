/** Logs a fault by its code only, never its message: that could quote a learner's answers or name them. */
export function logFault(what: string, error: unknown): void {
  const { code, name } = error as Error & { code?: string | number };
  console.error(what, code ?? name);
}
