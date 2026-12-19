import { HomeAssistant } from '../../lib/types';
import { Schedule } from '../../types';
import { generateGroupId, groupTag, scheduleMembers, stripGroupTags } from '../schedule/schedule_groups';
import { deleteSchedule } from './delete_schedule';
import { saveSchedule } from './save_schedule';
import { updateSchedule } from './update_schedule';

/** whether saving this item requires the multi-schedule (group) logic */
export const requiresGroupSave = (schedule: Schedule) => schedule.entries.length > 1 || isDefined(schedule.group);

const isDefined = <T>(value: T | undefined | null): value is T => value !== undefined && value !== null;

/**
 * store an item with one or more entries as one backend schedule per entry.
 * - entries linked to an existing backend schedule are updated
 * - new entries are created
 * - backend schedules that are no longer used are removed
 */
export const saveScheduleGroup = async (hass: HomeAssistant, schedule: Schedule): Promise<void> => {
  const userTags = stripGroupTags(schedule.tags);
  const isGroup = schedule.entries.length > 1;
  const groupId = isGroup ? schedule.group?.id || generateGroupId() : undefined;
  const tags = groupId ? [...userTags, groupTag(groupId)] : userTags;

  const previousMembers = scheduleMembers(schedule);

  for (const entry of schedule.entries) {
    const { schedule_id: entryScheduleId, ...entryConfig } = entry;
    const item: Schedule = {
      ...schedule,
      group: undefined,
      schedule_id: entryScheduleId,
      tags: tags,
      entries: [entryConfig],
    };
    if (entryScheduleId) await updateSchedule(hass, item as Schedule & { schedule_id: string });
    else await saveSchedule(hass, item);
  }

  const keptIds = schedule.entries.map((e) => e.schedule_id).filter(isDefined);
  for (const member of previousMembers.filter((e) => !keptIds.includes(e.schedule_id))) {
    await deleteSchedule(hass, member.schedule_id);
  }
};

/** remove all backend schedules represented by an item */
export const deleteScheduleGroup = async (hass: HomeAssistant, schedule: Schedule): Promise<void> => {
  for (const member of scheduleMembers(schedule)) {
    await deleteSchedule(hass, member.schedule_id);
  }
};
