/** For each file, how often each rule is broken. */
export type Counts = Record<string, Record<string, number>>;

export interface Finding {
  code: string;
  filename: string;
  message: string;
  labels: { span: { line: number } }[];
}

export function count(findings: readonly Finding[]): Counts {
  const counts: Counts = {};
  for (const { filename, code } of findings) {
    const file = (counts[filename] ??= {});
    file[code] = (file[code] ?? 0) + 1;
  }
  return counts;
}

/** Every finding of a rule that a file now breaks more often than it did. Which of them are new can't be told. */
export function beyond(baseline: Counts, findings: readonly Finding[]): Finding[] {
  const now = count(findings);
  return findings.filter(({ filename, code }) => (now[filename]?.[code] ?? 0) > (baseline[filename]?.[code] ?? 0));
}

/** The baseline without what has been fixed. It never allows more than before. */
export function lowered(baseline: Counts, now: Counts): Counts {
  const files = Object.entries(baseline).map(([file, rules]) => {
    const left = Object.entries(rules).map(([rule, before]) => [rule, Math.min(before, now[file]?.[rule] ?? 0)] as const);
    return [file, Object.fromEntries(left.filter(([, times]) => times > 0))] as const;
  });
  return Object.fromEntries(files.filter(([, rules]) => Object.keys(rules).length > 0));
}

export function total(counts: Counts): number {
  return Object.values(counts)
    .flatMap((rules) => Object.values(rules))
    .reduce((sum, times) => sum + times, 0);
}

export function toJson(counts: Counts): string {
  const sorted = Object.entries(counts)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([file, rules]) => [file, Object.fromEntries(Object.entries(rules).sort(([a], [b]) => (a < b ? -1 : 1)))]);
  return `${JSON.stringify(Object.fromEntries(sorted), null, 2)}\n`;
}
