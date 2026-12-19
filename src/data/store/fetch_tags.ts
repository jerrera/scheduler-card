import { HomeAssistant } from '../../lib/types';
import { isGroupTag } from '../schedule/schedule_groups';

export interface TagEntry {
  name: string;
  schedules: string[];
}

export const fetchTags = (hass: HomeAssistant): Promise<TagEntry[]> =>
  hass
    .callWS({
      type: 'scheduler/tags',
    })
    // tags used internally to link day groups are not shown to the user
    .then((res) => (res as TagEntry[]).filter((e) => !isGroupTag(e.name)));
