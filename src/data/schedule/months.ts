import { HomeAssistant } from '../../lib/types';
import { ScheduleEntry } from '../../types';

/**
 * Months of the year (1-12) in which a schedule runs, repeated every year.
 * An empty or missing list means the schedule runs all year.
 * Entries with the same months form a "season" in the editor.
 */
export const allMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** sorted unique months, [] when all year */
export const normalizeMonths = (months?: number[] | null): number[] => {
  const output = [...new Set(months || [])].filter((e) => e >= 1 && e <= 12).sort((a, b) => a - b);
  return output.length == 12 ? [] : output;
};

/** the months as a list, with all year expanded to the 12 months */
export const expandMonths = (months?: number[] | null): number[] => {
  const output = normalizeMonths(months);
  return output.length ? output : [...allMonths];
};

export const sameMonths = (a?: number[] | null, b?: number[] | null) =>
  normalizeMonths(a).join(',') == normalizeMonths(b).join(',');

export const monthsOverlap = (a?: number[] | null, b?: number[] | null) => {
  const monthsB = expandMonths(b);
  return expandMonths(a).some((e) => monthsB.includes(e));
};

/** first month of a season, taking the turn of the year into account (e.g. 11 for Nov - Mar) */
export const seasonStart = (months?: number[] | null) => {
  const list = normalizeMonths(months);
  if (!list.length) return 0;
  const start = list.find((e) => !list.includes(e == 1 ? 12 : e - 1));
  return start !== undefined ? start : list[0];
};

/** months which are not used by any of the entries */
export const unusedMonths = (entries: ScheduleEntry[]): number[] => {
  const used = entries.map((e) => expandMonths(e.months)).flat();
  return allMonths.filter((e) => !used.includes(e));
};

/** all months covered by the entries, [] when all year */
export const combinedMonths = (entries: ScheduleEntry[]): number[] =>
  normalizeMonths(entries.map((e) => expandMonths(e.months)).flat());

export const hasMonths = (entries: ScheduleEntry[]) => entries.some((e) => normalizeMonths(e.months).length);

export const monthName = (month: number, style: 'short' | 'long', hass: HomeAssistant) => {
  const language = hass.locale?.language || hass.language || 'en';
  const name = new Intl.DateTimeFormat(language, { month: style }).format(new Date(2000, month - 1, 1));
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** compact label of a set of months, e.g. "Nov – Mar" or "Jan, Feb, Dec" */
export const formatMonthsLabel = (months: number[] | undefined | null, allYearLabel: string, hass: HomeAssistant) => {
  const list = normalizeMonths(months);
  if (!list.length) return allYearLabel;

  // walk through consecutive months, wrapping around the turn of the year
  const runs: number[][] = [];
  const starts = list.filter((e) => !list.includes(e == 1 ? 12 : e - 1));
  starts.forEach((start) => {
    const run = [start];
    let next = start == 12 ? 1 : start + 1;
    while (list.includes(next) && next != start) {
      run.push(next);
      next = next == 12 ? 1 : next + 1;
    }
    runs.push(run);
  });

  const name = (e: number) => monthName(e, 'short', hass);
  return runs
    .map((run) => (run.length >= 3 ? `${name(run[0])} – ${name(run[run.length - 1])}` : run.map(name).join(', ')))
    .join(', ');
};

/**
 * set the months of the season that contains the entry at `index`.
 * all entries of that season get the new months, the months are removed from other seasons
 * that have common weekdays. entries which have no months left are removed.
 * returns the new list of entries and the new index of the updated entry.
 */
export const assignMonths = (
  entries: ScheduleEntry[],
  index: number,
  months: number[],
  weekdaysOverlap: (a: ScheduleEntry, b: ScheduleEntry) => boolean
): [ScheduleEntry[], number] => {
  const season = entries[index].months;
  const newMonths = normalizeMonths(months);
  const claimed = expandMonths(newMonths);

  const updated = entries.map((entry) => (sameMonths(entry.months, season) ? { ...entry, months: newMonths } : entry));
  const output = updated.map((entry, i): ScheduleEntry | null => {
    if (sameMonths(entries[i].months, season)) return entry;
    if (!updated.some((e, j) => sameMonths(entries[j].months, season) && weekdaysOverlap(e, entry))) return entry;
    const current = expandMonths(entry.months);
    if (!current.some((e) => claimed.includes(e))) return entry;
    const remaining = current.filter((e) => !claimed.includes(e));
    if (!remaining.length) return null;
    return { ...entry, months: normalizeMonths(remaining) };
  });
  const newIndex = output.slice(0, index).filter((e) => e !== null).length;
  return [output.filter((e) => e !== null) as ScheduleEntry[], newIndex];
};
