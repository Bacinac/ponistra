import type { History } from './contract';

/** The lowest top of a chart's axis in a fixed unit, whose marks would otherwise all read zero. */
export const LEAST = { space: 1e8, rate: 1e5 };

/** What something that runs takes at one time, `cpu` in percent of the whole it runs on. */
export interface Point {
  at: string;
  gpus?: History['points'][number]['gpus'];
  cpu: number | null;
  memory: number | null;
  /** The part of `memory` that is no file cache, where the source measures it apart: the one
   * drawn against the cap, `null` at a time nobody measured it. */
  memory_used?: number | null;
  read: number | null;
  write: number | null;
  receive: number | null;
  send: number | null;
}

/** A machine counts its processor in cores. */
export const machinePoints = (points: History['points'], cpus: number): Point[] =>
  points.map(({ at, values, gpus }) => ({
    gpus,
    ...values,
    at,
    cpu: (values.cpu / cpus) * 100,
    // A machine's memory is what its programs hold, drawn against all it has.
    memory_used: undefined,
  }));

/** A guest's memory is held against its cap without the file cache; an agent that says `0`
 * did not measure it, and an older one, which says nothing, leaves the memory as it was drawn. */
export const guestPoints = (points: History['points'], cores: number): Point[] =>
  machinePoints(points, cores).map((point, at) => {
    const used = points[at].values.memory_used;
    return used === undefined ? point : { ...point, memory_used: used || null };
  });
