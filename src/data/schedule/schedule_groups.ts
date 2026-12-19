import { Schedule, ScheduleEntry, ScheduleGroupMember, ScheduleStorageEntry, TWeekday } from '../../types';
import { monthsOverlap, sameMonths } from './months';

/**
 * The scheduler backend stores a single set of weekdays per schedule.
 * To allow a different planning per day within one card item, several backend
 * schedules are linked together with a hidden tag and merged into one item
 * (with multiple entries) by the card.
 */
export const GROUP_TAG_PREFIX = 'scheduler-group:';

export const isGroupTag = (tag: string) => tag.startsWith(GROUP_TAG_PREFIX);

export const stripGroupTags = (tags?: string[]) => (tags || []).filter((e) => !isGroupTag(e));

export const groupTag = (groupId: string) => `${GROUP_TAG_PREFIX}${groupId}`;

export const generateGroupId = () => Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6);

const computeGroupId = (schedule: Schedule) => {
  const tag = (schedule.tags || []).find(isGroupTag);
  return tag ? tag.slice(GROUP_TAG_PREFIX.length) : undefined;
};

const nextTimestamp = (schedule: Schedule) => {
  const ts = schedule.timestamps?.[schedule.next_entries?.[0] || 0];
  const value = ts ? new Date(ts).valueOf() : NaN;
  return isNaN(value) ? null : value;
};

// enabled members first, then the member which triggers next
const compareMembers = (a: ScheduleStorageEntry, b: ScheduleStorageEntry) => {
  if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
  const now = Date.now();
  const tsA = nextTimestamp(a);
  const tsB = nextTimestamp(b);
  if (tsA === null || tsB === null) return tsA === null ? (tsB === null ? 0 : 1) : -1;
  if (tsA >= now && tsB < now) return -1;
  if (tsA < now && tsB >= now) return 1;
  return tsA - tsB;
};

/** merge backend schedules that belong to the same group into one item */
export const mergeScheduleGroups = (items: ScheduleStorageEntry[]): ScheduleStorageEntry[] => {
  const groups: Record<string, ScheduleStorageEntry[]> = {};
  const output: (ScheduleStorageEntry | string)[] = [];

  items.forEach((item) => {
    const groupId = computeGroupId(item);
    if (!groupId) {
      output.push(item);
      return;
    }
    if (!groups[groupId]) {
      groups[groupId] = [];
      output.push(groupId);
    }
    groups[groupId].push(item);
  });

  return output.map((item) => {
    if (typeof item !== 'string') return item;
    const members = [...groups[item]].sort(compareMembers);
    const primary = members[0];
    return <ScheduleStorageEntry>{
      ...primary,
      tags: stripGroupTags(primary.tags),
      enabled: members.some((e) => e.enabled),
      entries: members.map((e): ScheduleEntry => ({ ...e.entries[0], schedule_id: e.schedule_id })),
      group: {
        id: item,
        members: members.map((e): ScheduleGroupMember => ({ schedule_id: e.schedule_id, entity_id: e.entity_id })),
      },
    };
  });
};

/** entity ids of all backend schedules represented by an item */
export const scheduleEntityIds = (schedule: Schedule): string[] =>
  schedule.group ? schedule.group.members.map((e) => e.entity_id) : schedule.entity_id ? [schedule.entity_id] : [];

/** backend schedules represented by an item */
export const scheduleMembers = (schedule: Schedule): ScheduleGroupMember[] =>
  schedule.group
    ? schedule.group.members
    : schedule.schedule_id && schedule.entity_id
      ? [{ schedule_id: schedule.schedule_id, entity_id: schedule.entity_id }]
      : [];

/* weekday helpers */

export const allWeekdays = [
  TWeekday.Monday,
  TWeekday.Tuesday,
  TWeekday.Wednesday,
  TWeekday.Thursday,
  TWeekday.Friday,
  TWeekday.Saturday,
  TWeekday.Sunday,
];

export const expandWeekdays = (weekdays: TWeekday[]): TWeekday[] => {
  const days = weekdays
    .map((e) => {
      switch (e) {
        case TWeekday.Daily:
          return allWeekdays;
        case TWeekday.Workday:
          return allWeekdays.slice(0, 5);
        case TWeekday.Weekend:
          return allWeekdays.slice(5);
        default:
          return [e];
      }
    })
    .flat();
  return allWeekdays.filter((e) => days.includes(e));
};

const compressWeekdays = (days: TWeekday[]): TWeekday[] => (days.length == 7 ? [TWeekday.Daily] : days);

/** days of the week that are not used by any of the entries */
export const unusedWeekdays = (entries: ScheduleEntry[]): TWeekday[] => {
  const used = expandWeekdays(entries.map((e) => e.weekdays).flat());
  return allWeekdays.filter((e) => !used.includes(e));
};

/** all days covered by the item, for display purposes */
export const combinedWeekdays = (entries: ScheduleEntry[]): TWeekday[] => {
  if (entries.length == 1) return [...entries[0].weekdays];
  return compressWeekdays(expandWeekdays(entries.map((e) => e.weekdays).flat()));
};

export const weekdaysOverlap = (a: ScheduleEntry, b: ScheduleEntry) => {
  const daysB = expandWeekdays(b.weekdays);
  return expandWeekdays(a.weekdays).some((e) => daysB.includes(e));
};

/** whether two entries would run on the same day (common weekday in a common month) */
export const hasOverlappingWeekdays = (entries: ScheduleEntry[]) =>
  entries.some((a, i) => entries.some((b, j) => j > i && weekdaysOverlap(a, b) && monthsOverlap(a.months, b.months)));

/**
 * assign weekdays to the entry at `index` and remove these days from the other entries
 * of the same season (same months). entries which have no days left are removed.
 * returns the new list of entries and the new index of the updated entry.
 */
export const assignWeekdays = (
  entries: ScheduleEntry[],
  index: number,
  weekdays: TWeekday[]
): [ScheduleEntry[], number] => {
  const claimed = expandWeekdays(weekdays);
  const output = entries.map((entry, i): ScheduleEntry | null => {
    if (i == index) return { ...entry, weekdays: weekdays };
    if (!sameMonths(entry.months, entries[index].months)) return entry;
    const days = expandWeekdays(entry.weekdays);
    if (!days.some((e) => claimed.includes(e))) return entry;
    const remaining = days.filter((e) => !claimed.includes(e));
    if (!remaining.length) return null;
    return { ...entry, weekdays: compressWeekdays(remaining) };
  });
  const newIndex = output.slice(0, index).filter((e) => e !== null).length;
  return [output.filter((e) => e !== null) as ScheduleEntry[], newIndex];
};
