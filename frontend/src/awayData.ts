/** The last day of a time away, whose end is the moment after it. */
export function lastDay(ends: string): Date {
  return new Date(new Date(ends).getTime() - 1);
}
