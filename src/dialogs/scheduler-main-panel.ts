import {
  mdiCalendarPlus,
  mdiCalendarPlusOutline,
  mdiCalendarRemove,
  mdiCalendarRemoveOutline,
  mdiChevronLeft,
  mdiChevronRight,
  mdiDotsVertical,
  mdiPencil,
  mdiShapeRectanglePlus,
  mdiTrashCanOutline,
} from '@mdi/js';
import { CSSResultGroup, LitElement, PropertyValues, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators';
import { Action, CardConfig, EditorMode, Schedule, ScheduleEntry, TWeekday, Time, Timeslot } from '../types';
import { actionConfig } from '../data/actions/action_config';
import { computeStartOfWeek, formatWeekdayDisplay } from '../data/days';
import { computeDayDisplay } from '../data/format/compute_days_display';
import { assignWeekdays, unusedWeekdays, weekdaysOverlap } from '../data/schedule/schedule_groups';
import { assignMonths, formatMonthsLabel, sameMonths, unusedMonths } from '../data/schedule/months';
import { defaultSelectorValue } from '../data/selectors/default_selector_value';
import { isSupportedSelector } from '../data/selectors/is_supported_selector';
import { selectorConfig } from '../data/selectors/selector_config';
import { NumberSelector, Selector } from '../lib/selector';
import { DialogSelectActionParams } from './dialog-select-action';
import { DialogSelectWeekdayParams } from './dialog-select-weekdays';
import { DialogSelectMonthsParams } from './dialog-select-months';

import { computeDomain } from '../lib/entity';
import { computeTimestamp } from '../data/time/compute_timestamp';
import { HomeAssistant } from '../lib/types';
import { localize } from '../localize/localize';
import { insertTimeslot } from '../data/schedule/insert_timeslot';
import { removeTimeslot } from '../data/schedule/remove_timeslot';
import { formatFieldDisplay } from '../data/format/format_field_display';
import { formatActionDisplay } from '../data/format/format_action_display';
import { computeActionIcon } from '../data/format/compute_action_icon';
import { fireEvent } from '../lib/fire_event';
import { useAmPm } from '../lib/use_am_pm';
import { capitalizeFirstLetter } from '../lib/capitalize_first_letter';
import { hassLocalize } from '../localize/hassLocalize';
import { isDefined } from '../lib/is_defined';
import { moveTimeslot } from '../data/schedule/move_timeslot';
import { computeEntityDisplay } from '../data/format/compute_entity_display';
import { DEFAULT_TIME_STEP } from '../const';
import { HassEntity } from 'home-assistant-js-websocket';

import '../components/scheduler-timeslot-editor';
import '../components/scheduler-time-picker';
import '../components/scheduler-entity-picker';
import '../dialogs/dialog-select-weekdays';
import '../dialogs/dialog-select-months';
import '../dialogs/dialog-select-action';
import '../components/scheduler-collapsible-section';
import '../components/scheduler-settings-row';
import '../components/scheduler-combo-selector';

@customElement('scheduler-main-panel')
export class SchedulerMainPanel extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) public config!: CardConfig;
  @property({ attribute: false }) public viewMode!: EditorMode;
  @property({ attribute: false }) public selectedSlot: number | null = null;
  @property({ type: Boolean }) large = false;

  @state() schedule!: Schedule;
  @property({ attribute: false }) selectedEntry: number | null = 0;

  shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.get('schedule')) {
      this.dispatchEvent(new CustomEvent('change', { detail: { schedule: this.schedule } }));
    }
    return true;
  }

  render() {
    if (this.selectedEntry === null || this.selectedEntry >= this.schedule.entries.length) this.selectedEntry = 0;
    const entry = this.schedule.entries[this.selectedEntry];
    const seasons = this._seasons();
    const seasonEntries = this._seasonEntries(entry);
    return html`
      ${seasons.length > 1 ? this.renderSeasonTabs(seasons) : ''}
      ${seasonEntries.length > 1 ? this.renderDayTabs(seasonEntries) : ''}
      ${this.renderEntry(this.schedule.entries[this.selectedEntry], this.selectedEntry)} ${this.renderSlot()}
    `;
  }

  renderEntry(entry: ScheduleEntry, num: number) {
    const multipleEntries = this.schedule.entries.length > 1;
    const multipleSeasons = this._seasons().length > 1;
    return html`
      <div class="editor-header">
        <div class="weekdays months">
          <span class="weekdays-label">
            ${localize('ui.panel.editor.months', this.hass)}:
            ${formatMonthsLabel(entry.months, localize('ui.panel.editor.all_year', this.hass), this.hass)}
          </span>
          <ha-icon-button
            .path=${mdiPencil}
            .label=${localize('ui.dialog.month_picker.title', this.hass)}
            @click=${(ev: Event) => this._showMonthsDialog(ev, num)}
          ></ha-icon-button>
          <ha-icon-button
            .path=${mdiCalendarPlusOutline}
            .label=${localize('ui.panel.editor.add_season', this.hass)}
            title=${localize('ui.panel.editor.add_season', this.hass)}
            @click=${this._addSeason}
          ></ha-icon-button>
          ${
            multipleSeasons
              ? html`
                  <ha-icon-button
                    .path=${mdiCalendarRemoveOutline}
                    .label=${localize('ui.panel.editor.remove_season', this.hass)}
                    title=${localize('ui.panel.editor.remove_season', this.hass)}
                    @click=${this._removeSeason}
                  ></ha-icon-button>
                `
              : ''
          }
        </div>
      </div>
      <div class="editor-header">
        <div class="weekdays">
          <span class="weekdays-label">
            ${localize('ui.panel.editor.repeated_days', this.hass)}:
            ${formatWeekdayDisplay([...entry.weekdays], 'short', this.hass)}
          </span>
          <ha-icon-button .path=${mdiPencil} @click=${(ev: Event) => this._showWeekdayDialog(ev, num)}></ha-icon-button>
          <ha-icon-button
            .path=${mdiCalendarPlus}
            .label=${localize('ui.panel.editor.add_days_group', this.hass)}
            title=${localize('ui.panel.editor.add_days_group', this.hass)}
            @click=${this._addEntry}
          ></ha-icon-button>
          ${
            multipleEntries
              ? html`
                  <ha-icon-button
                    .path=${mdiCalendarRemove}
                    .label=${localize('ui.panel.editor.remove_days_group', this.hass)}
                    title=${localize('ui.panel.editor.remove_days_group', this.hass)}
                    @click=${this._removeEntry}
                  ></ha-icon-button>
                `
              : ''
          }
        </div>
        <div class="weekdays-actions">
          <ha-button appearance="plain" size="small" @click=${this.toggleViewMode}>
            ${
              this.viewMode == EditorMode.Scheme
                ? localize('ui.panel.editor.toggle_single_mode', this.hass)
                : localize('ui.panel.editor.toggle_scheme_mode', this.hass)
            }
            <ha-icon slot="end" icon="mdi:swap-horizontal"></ha-icon>
          </ha-button>
        </div>
      </div>

      ${
        this.viewMode == EditorMode.Scheme
          ? html`
              <div class="editor-header">
                <div class="weekdays">${this.hass.localize('ui.dialogs.helper_settings.input_datetime.time')}:</div>
                ${this.renderActionButtons()}
              </div>
              <scheduler-timeslot-editor
                .hass=${this.hass}
                .config=${this.config}
                .schedule=${entry}
                .selectedSlot=${this.selectedSlot}
                @update=${(ev: CustomEvent) => this._handleUpdate(ev, num)}
                .large=${this.large}
              >
              </scheduler-timeslot-editor>
            `
          : html`
              ${this.hass.localize('ui.dialogs.helper_settings.input_datetime.time')}:
              <scheduler-time-picker
                .hass=${this.hass}
                .time=${this.schedule.entries[this.selectedEntry!].slots[this.selectedSlot!].start}
                @value-changed=${this._startTimeChanged}
                ?useAmPm=${useAmPm(this.hass.locale)}
                .stepSize=${this.config.time_step || DEFAULT_TIME_STEP}
                large
              >
              </scheduler-time-picker>
            `
      }
    `;
  }

  /** distinct month sets (seasons), in order of appearance */
  _seasons(): (number[] | undefined)[] {
    const output: (number[] | undefined)[] = [];
    this.schedule.entries.forEach((e) => {
      if (!output.some((f) => sameMonths(f, e.months))) output.push(e.months);
    });
    return output;
  }

  /** indexes of the entries of the season that contains `entry` */
  _seasonEntries(entry: ScheduleEntry): number[] {
    return this.schedule.entries.map((e, i) => (sameMonths(e.months, entry.months) ? i : -1)).filter((i) => i >= 0);
  }

  renderSeasonTabs(seasons: (number[] | undefined)[]) {
    const current = this.schedule.entries[this.selectedEntry!].months;
    return html`
      <div class="day-tabs" role="tablist">
        ${seasons.map((months) => {
          const selected = sameMonths(months, current);
          return html`
            <button
              role="tab"
              class="day-tab ${selected ? 'selected' : ''}"
              aria-selected=${selected ? 'true' : 'false'}
              @click=${() => this._selectEntry(this.schedule.entries.findIndex((e) => sameMonths(e.months, months)))}
            >
              ${formatMonthsLabel(months, localize('ui.panel.editor.all_year', this.hass), this.hass)}
            </button>
          `;
        })}
      </div>
    `;
  }

  renderDayTabs(indexes: number[]) {
    return html`
      <div class="day-tabs" role="tablist">
        ${indexes.map(
          (i) => html`
            <button
              role="tab"
              class="day-tab ${i == this.selectedEntry ? 'selected' : ''}"
              aria-selected=${i == this.selectedEntry ? 'true' : 'false'}
              @click=${() => this._selectEntry(i)}
            >
              ${this._formatDaysLabel(this.schedule.entries[i].weekdays)}
            </button>
          `
        )}
      </div>
    `;
  }

  /** compact label of a day group, e.g. "Mon – Fri" or "Sat, Sun" */
  _formatDaysLabel(weekdays: TWeekday[]) {
    const special = weekdays.filter((e) => [TWeekday.Daily, TWeekday.Workday, TWeekday.Weekend].includes(e));
    if (special.length) return capitalizeFirstLetter(computeDayDisplay(special[0], 'long', this.hass));

    const startOfWeek = computeStartOfWeek(this.hass);
    const order = [
      TWeekday.Sunday,
      TWeekday.Monday,
      TWeekday.Tuesday,
      TWeekday.Wednesday,
      TWeekday.Thursday,
      TWeekday.Friday,
      TWeekday.Saturday,
    ];
    const ordered = order.concat(order).slice(startOfWeek, startOfWeek + 7);
    const nums = weekdays
      .map((e) => ordered.indexOf(e))
      .filter((e) => e >= 0)
      .sort((a, b) => a - b);

    const ranges: number[][] = [];
    nums.forEach((n) => {
      const last = ranges[ranges.length - 1];
      if (last && n == last[last.length - 1] + 1) last.push(n);
      else ranges.push([n]);
    });
    const dayName = (n: number) => capitalizeFirstLetter(computeDayDisplay(ordered[n], 'short', this.hass));
    return ranges
      .map((r) => (r.length >= 3 ? `${dayName(r[0])} – ${dayName(r[r.length - 1])}` : r.map(dayName).join(', ')))
      .join(', ');
  }

  _selectEntry(entry: number) {
    if (entry == this.selectedEntry) return;
    this.selectedEntry = entry;
    const slots = this.schedule.entries[entry].slots;
    const slotIdx = slots.findIndex((e) => e.actions.length);
    const selectedSlot = slotIdx >= 0 ? slotIdx : this.viewMode == EditorMode.Single ? 0 : null;
    this.dispatchEvent(new CustomEvent('change', { detail: { selectedEntry: entry, selectedSlot: selectedSlot } }));
  }

  async _addEntry(ev: Event) {
    const current = this.schedule.entries[this.selectedEntry!];
    const season = this.schedule.entries.filter((e) => sameMonths(e.months, current.months));
    const weekdays = await this._pickWeekdays(ev, unusedWeekdays(season));
    if (!weekdays) return;

    // start from a copy of the current day group, so only the differences need to be edited
    const newEntry: ScheduleEntry = {
      weekdays: weekdays,
      slots: JSON.parse(JSON.stringify(current.slots)),
      ...(current.months !== undefined ? { months: [...current.months] } : {}),
    };
    const entries = [...this.schedule.entries, newEntry];
    const [newEntries, newIndex] = assignWeekdays(entries, entries.length - 1, weekdays);
    this.schedule = { ...this.schedule, entries: newEntries };
    this.selectedEntry = null;
    this._selectEntry(newIndex);
  }

  _removeEntry(ev: Event) {
    if (this.schedule.entries.length < 2) return;
    const removed = this.selectedEntry!;
    this.schedule = { ...this.schedule, entries: this.schedule.entries.filter((_e, i) => i != removed) };
    this.selectedEntry = null;
    this._selectEntry(Math.max(0, removed - 1));
    (ev.target as HTMLElement).blur();
  }

  async _addSeason(ev: Event) {
    const current = this.schedule.entries[this.selectedEntry!];
    const months = await this._pickMonths(ev, unusedMonths(this.schedule.entries));
    if (months === null) return;

    // start from a copy of the current planning, every day of the week
    const newEntry: ScheduleEntry = {
      weekdays: [TWeekday.Daily],
      slots: JSON.parse(JSON.stringify(current.slots)),
      months: months,
    };
    const entries = [...this.schedule.entries, newEntry];
    // the chosen months are removed from the other seasons
    const [newEntries, newIndex] = assignMonths(entries, entries.length - 1, months, weekdaysOverlap);
    this.schedule = { ...this.schedule, entries: newEntries };
    this.selectedEntry = null;
    this._selectEntry(newIndex);
  }

  _removeSeason(ev: Event) {
    const current = this.schedule.entries[this.selectedEntry!];
    const entries = this.schedule.entries.filter((e) => !sameMonths(e.months, current.months));
    if (!entries.length) return;
    const removed = this.selectedEntry!;
    this.schedule = { ...this.schedule, entries: entries };
    this.selectedEntry = null;
    this._selectEntry(Math.min(entries.length - 1, Math.max(0, removed - 1)));
    (ev.target as HTMLElement).blur();
  }

  async _showMonthsDialog(ev: Event, entry: number) {
    const res = await this._pickMonths(ev, this.schedule.entries[entry].months || []);
    if (res === null) return;
    // the months apply to the whole season and are removed from the other seasons
    const [entries, newIndex] = assignMonths(this.schedule.entries, entry, res, weekdaysOverlap);
    this.schedule = { ...this.schedule, entries: entries };
    if (newIndex != this.selectedEntry) {
      this.selectedEntry = null;
      this._selectEntry(newIndex);
    }
  }

  _pickMonths(ev: Event, months: number[]): Promise<number[] | null> {
    return new Promise<number[] | null>((resolve) => {
      const params: DialogSelectMonthsParams = {
        months: [...months],
        cancel: () => resolve(null),
        confirm: (out) => resolve(out),
      };

      fireEvent(ev.target as HTMLElement, 'show-dialog', {
        dialogTag: 'dialog-select-months',
        dialogImport: () => import('./dialog-select-months'),
        dialogParams: params,
      });
    });
  }

  _pickWeekdays(ev: Event, weekdays: TWeekday[]): Promise<TWeekday[] | null> {
    return new Promise<TWeekday[] | null>((resolve) => {
      const params: DialogSelectWeekdayParams = {
        weekdays: [...weekdays],
        cancel: () => resolve(null),
        confirm: (out) => resolve(out),
      };

      fireEvent(ev.target as HTMLElement, 'show-dialog', {
        dialogTag: 'dialog-select-weekdays',
        dialogImport: () => import('./dialog-select-weekdays'),
        dialogParams: params,
      });
    });
  }

  toggleViewMode() {
    const newViewMode: EditorMode = this.viewMode == EditorMode.Scheme ? EditorMode.Single : EditorMode.Scheme;
    this.dispatchEvent(new CustomEvent('setViewMode', { detail: newViewMode }));
  }

  renderActionButtons() {
    if (this.selectedSlot === null || this.selectedEntry === null) return html``;

    const startTime = this.schedule.entries[this.selectedEntry].slots[this.selectedSlot].start;
    const stopTime = this.schedule.entries[this.selectedEntry].slots[this.selectedSlot].stop || startTime;

    const tsA = computeTimestamp(startTime, this.hass);
    const tsB = computeTimestamp(stopTime, this.hass) || 24 * 3600;

    const delta = tsB - tsA;

    return html`
      <div class="actions">
        <ha-icon-button
          .path=${mdiChevronLeft}
          @click=${(ev: Event) => {
            this._updateSelectedSlot(this.selectedSlot! - 1);
            (ev.target as HTMLElement).blur();
          }}
          ?disabled=${this.selectedSlot === null || this.selectedSlot < 1}
        >
        </ha-icon-button>
        <ha-icon-button
          .path=${mdiChevronRight}
          @click=${(ev: Event) => {
            this._updateSelectedSlot(this.selectedSlot! + 1);
            (ev.target as HTMLElement).blur();
          }}
          ?disabled=${this.selectedSlot === null || this.selectedSlot > this.schedule.entries[this.selectedEntry].slots.length - 2}
        >
        </ha-icon-button>
        <ha-icon-button .path=${mdiShapeRectanglePlus} @click=${this._addTimeslot} ?disabled=${delta < 1800}>
        </ha-icon-button>
        <ha-icon-button
          .path=${mdiTrashCanOutline}
          @click=${this._removeTimeslot}
          ?disabled=${this.schedule.entries[this.selectedEntry].slots.length <= 2}
        >
        </ha-icon-button>
      </div>
    `;
  }

  renderSlot() {
    if (this.selectedEntry === null || this.selectedSlot === null) {
      return html` <div class="slot-placeholder">${localize('ui.panel.editor.select_timeslot', this.hass)}</div> `;
    }
    const slot = this.schedule.entries[this.selectedEntry].slots[this.selectedSlot];
    const isLastSlot = this.selectedSlot === this.schedule.entries[this.selectedEntry!].slots.length - 1;
    let endTime = slot.stop;
    if (!endTime && this.selectedSlot < this.schedule.entries[this.selectedEntry].slots.length - 1)
      endTime = this.schedule.entries[this.selectedEntry].slots[this.selectedSlot + 1].start;
    if (!endTime) endTime = slot.start;

    return html`
      ${
        this.viewMode == EditorMode.Scheme
          ? html` <div class="two-column">
              <div class="column">
                <scheduler-time-picker
                  .hass=${this.hass}
                  label="${localize('ui.panel.editor.start_time', this.hass)}:"
                  ?disabled=${this.selectedSlot == 0}
                  .time=${slot.start}
                  @value-changed=${this._startTimeChanged}
                  ?useAmPm=${useAmPm(this.hass.locale)}
                >
                </scheduler-time-picker>
              </div>
              <div class="column">
                <scheduler-time-picker
                  .hass=${this.hass}
                  label="${localize('ui.panel.editor.stop_time', this.hass)}:"
                  ?disabled=${isLastSlot}
                  .time=${endTime}
                  @value-changed=${this._stopTimeChanged}
                  ?useAmPm=${useAmPm(this.hass.locale)}
                >
                </scheduler-time-picker>
              </div>
            </div>`
          : ''
      }
      ${localize('ui.panel.editor.action', this.hass)}: ${this._renderActionConfig()}
    `;
  }

  _renderActionConfig() {
    const slot: Timeslot = { ...this.schedule.entries[this.selectedEntry!].slots[this.selectedSlot!] };
    const action = slot.actions.length ? slot.actions[0] : undefined;
    if (!action)
      return html`
        <div>
          <ha-button appearance="plain" @click=${this._showActionDialog}>
            <ha-icon slot="start" icon="mdi:plus"></ha-icon>
            ${localize('ui.panel.editor.add_action', this.hass)}
          </ha-button>
        </div>
      `;

    const config = actionConfig(action, this.config.customize, this.hass);
    const domain = config.target?.domain || computeDomain(action.service);

    const hasFixedEntity =
      isDefined(config?.target?.entity_id) ||
      this.schedule.entries[this.selectedEntry!].slots.some(
        (e) =>
          e.actions.length && isDefined(actionConfig(e.actions[0], this.config.customize, this.hass)?.target?.entity_id)
      );

    if (config === undefined) return html``;

    //if (!config || !config.fields) return html``;
    const fields = Object.keys(config.fields || {}).filter((e) =>
      isSupportedSelector(action, e, this.hass!, this.config.customize)
    );

    let heading = '';

    let entityIds = [action.target?.entity_id || []].flat();
    if (!entityIds.length && ['notify', 'script'].includes(domain)) entityIds = [action.service];

    if (entityIds.length) {
      heading += entityIds.map((e) => computeEntityDisplay(e, this.hass, this.config.customize)).join(', ');
      heading += ': ';
    }
    heading += formatActionDisplay(action, this.hass, this.config.customize, false, true);

    return html`
      <scheduler-collapsible-section ?expanded=${true} ?disabled=${true}>
        <div slot="header" class="header">
          <ha-icon slot="icon" icon="${computeActionIcon(action, this.config.customize)}"></ha-icon>
          <span>${capitalizeFirstLetter(heading)}</span>
        </div>

        <ha-dropdown
          slot="contextMenu"
          @wa-select=${this._actionItemOptionsClick}
          @wa-after-hide=${(ev: Event) => {
            ((ev.target as HTMLElement).firstElementChild as HTMLElement).blur();
          }}
          placement="bottom-end"
        >
          <ha-icon-button slot="trigger" .path=${mdiDotsVertical}> </ha-icon-button>
          <ha-dropdown-item value="change_type">
            <ha-icon icon="mdi:pencil"></ha-icon>
            ${hassLocalize('ui.panel.lovelace.editor.card.conditional.change_type', this.hass)}
          </ha-dropdown-item>
          <ha-dropdown-item variant="danger" value="delete">
            <ha-icon icon="mdi:delete"></ha-icon>
            ${hassLocalize('ui.common.delete', this.hass)}
          </ha-dropdown-item>
        </ha-dropdown>

        <div slot="content">
          ${
            config.target
              ? html`
                  <scheduler-settings-row>
                    <span slot="heading">${hassLocalize('ui.components.entity.entity-picker.entity', this.hass)}</span>
                    <scheduler-entity-picker
                      .hass=${this.hass}
                      .config=${this.config}
                      .domain=${domain}
                      .filterFunc=${(stateObj: HassEntity) => (config.supported_features ? ((stateObj.attributes.supported_features || 0) & config.supported_features) > 0 : true)}
                      @value-changed=${this._selectEntity}
                      .value=${[action.target?.entity_id || []].flat()}
                      ?multiple=${true}
                      ?disabled=${hasFixedEntity}
                    >
                    </scheduler-entity-picker>
                  </scheduler-settings-row>
                `
              : ''
          }
          ${fields.map((field) => {
            const selector = selectorConfig(
              action.service,
              action.target?.entity_id,
              field,
              this.hass!,
              this.config.customize
            );
            if (selector === null) return '';
            const optional: boolean | undefined =
              config.fields![field].optional || ((selector as NumberSelector).number || {}).optional;
            const checked = optional ? Object.keys(action.service_data).includes(field) : true;
            return html`
              <scheduler-settings-row ?showPrefix=${optional}>
                ${
                  optional
                    ? html`
                        <ha-checkbox
                          slot="prefix"
                          ?checked=${checked}
                          @change=${(ev: Event) => this._toggleOptionalField(ev, field, selector)}
                        >
                        </ha-checkbox>
                      `
                    : ''
                }
                <span slot="heading"> ${formatFieldDisplay(action, field, this.hass, this.config.customize)} </span>
                <scheduler-combo-selector
                  .hass=${this.hass}
                  .config=${selector}
                  ?disabled=${!checked}
                  .value=${Object.keys(action.service_data).includes(field) ? action.service_data[field] : undefined}
                  @value-changed=${(ev: CustomEvent) => this._selectField(field, ev)}
                >
                </scheduler-combo-selector>
              </scheduler-settings-row>
            `;
          })}
        </div>
      </scheduler-collapsible-section>
    `;
  }

  _selectField(field: string, ev: CustomEvent) {
    const value = ev.detail.value;

    const slot: Timeslot = { ...this.schedule.entries[this.selectedEntry!].slots[this.selectedSlot!] };
    const action: Action =
      value !== undefined
        ? {
            ...slot.actions[0],
            service_data: {
              ...slot.actions[0].service_data,
              [field]: value,
            },
          }
        : {
            ...slot.actions[0],
            service_data: Object.fromEntries(
              Object.entries(slot.actions[0].service_data).filter(([key]) => key != field)
            ),
          };
    this._updateSlot({ actions: [action] });
  }

  _toggleOptionalField(ev: Event, field: string, selector: Selector) {
    const checked = (ev.target as HTMLInputElement).checked;
    const value = checked ? defaultSelectorValue(selector) : undefined;
    if (checked) {
      this._selectField(
        field,
        new CustomEvent('value-changed', { detail: { value: isDefined(value) ? value : null } })
      );
    } else {
      this._selectField(field, new CustomEvent('value-changed', { detail: { value: undefined } }));
    }
  }

  _selectEntity(ev: CustomEvent) {
    const entity = ev.detail.value as string | string[] | undefined;
    if (!entity) return;

    this.schedule.entries[this.selectedEntry!].slots.forEach((slot, idx) => {
      if (!slot.actions.length) return;
      const action: Action = {
        ...slot.actions[0],
        target: {
          entity_id: entity,
        },
      };
      this._updateSlot({ actions: [action] }, idx);
    });
  }

  _handleUpdate(ev: CustomEvent, entry: number) {
    this.selectedEntry = entry;
    if (ev.detail.hasOwnProperty('selectedSlot')) {
      this._updateSelectedSlot(ev.detail.selectedSlot);
      this.selectedSlot = ev.detail.selectedSlot;
    } else if (ev.detail.hasOwnProperty('slots')) {
      this._updateEntry({ slots: ev.detail.slots });
    }
  }

  _updateSelectedSlot(slot: number | null) {
    this.dispatchEvent(new CustomEvent('change', { detail: { selectedSlot: slot } }));
  }

  _updateEntry(update: Partial<ScheduleEntry>) {
    let entry: ScheduleEntry = { ...this.schedule.entries[this.selectedEntry!] };
    entry = { ...entry, ...update };
    this.schedule = {
      ...this.schedule,
      entries: Object.assign(this.schedule.entries, {
        [this.selectedEntry!]: entry,
      }),
    };
  }

  _updateSlot(update: Partial<Timeslot>, slotIdx = this.selectedSlot!) {
    let slot: Timeslot = { ...this.schedule.entries[this.selectedEntry!].slots[slotIdx] };
    slot = { ...slot, ...update };
    this._updateEntry({
      slots: Object.assign(this.schedule.entries[this.selectedEntry!].slots, {
        [slotIdx]: slot,
      }),
    });
  }

  async _showWeekdayDialog(ev: Event, entry: number) {
    const res = await this._pickWeekdays(ev, this.schedule.entries[entry].weekdays);
    if (!res) return;
    // days that are assigned to this group are removed from the other day groups
    const [entries, newIndex] = assignWeekdays(this.schedule.entries, entry, res);
    this.schedule = { ...this.schedule, entries: entries };
    if (newIndex != this.selectedEntry) {
      this.selectedEntry = null;
      this._selectEntry(newIndex);
    }
  }

  async _showActionDialog(ev: Event) {
    let filteredDomains: string[] = [];
    let filteredEntities: string[] = [];

    this.schedule.entries.forEach((entry) => {
      entry.slots.forEach((slot) => {
        slot.actions.forEach((action) => {
          filteredEntities = [...filteredEntities, ...[action.target?.entity_id || []].flat()];
          filteredDomains = [
            ...filteredDomains,
            ...[computeDomain(action.service), ...[action.target?.entity_id || []].flat()].map(computeDomain),
          ];
        });
      });
    });
    filteredDomains = [...new Set(filteredDomains)];
    filteredEntities = [...new Set(filteredEntities)];

    await new Promise<Action | null>((resolve) => {
      const params: DialogSelectActionParams = {
        cancel: () => resolve(null),
        confirm: (out: Action) => resolve(out),
        domainFilter: filteredDomains.length ? filteredDomains : undefined,
        entityFilter: filteredEntities.length ? filteredEntities : undefined,
        cardConfig: this.config,
      };

      fireEvent(ev.target as HTMLElement, 'show-dialog', {
        dialogTag: 'dialog-select-action',
        dialogImport: () => import('./dialog-select-action'),
        dialogParams: params,
      });
    }).then((res: Action | null) => {
      if (!res) return;
      const slot: Timeslot = { ...this.schedule.entries[this.selectedEntry!].slots[this.selectedSlot!] };
      const target = this.schedule.entries[this.selectedEntry!].slots.find((e) =>
        e.actions.length ? e.actions[0].target?.entity_id : undefined
      );
      let action = { ...res };
      if (target && action.target) action = { ...action, target: target.actions[0].target };
      this._updateSlot({ actions: [action] });
    });
  }

  _actionItemOptionsClick(ev: CustomEvent) {
    const option: 'delete' | 'change_type' = ev.detail.item.value;
    switch (option) {
      case 'change_type':
        this._showActionDialog(ev);
        break;
      case 'delete':
        this._updateSlot({ actions: [] });
        break;
    }
  }

  _stopTimeChanged(ev: CustomEvent) {
    const value = ev.detail.value as Time;
    const [slots, slotIdxOut] = moveTimeslot(
      [...this.schedule.entries[this.selectedEntry!].slots],
      Number(this.selectedSlot),
      { stop: value },
      this.hass
    );
    this._updateEntry({ slots: slots });
    if (slotIdxOut != this.selectedSlot) this._updateSelectedSlot(slotIdxOut);
  }

  _startTimeChanged(ev: CustomEvent) {
    const value = ev.detail.value as Time;
    const [slots, slotIdxOut] = moveTimeslot(
      [...this.schedule.entries[this.selectedEntry!].slots],
      Number(this.selectedSlot),
      { start: value },
      this.hass
    );
    this._updateEntry({ slots: slots });
    if (slotIdxOut != this.selectedSlot) this._updateSelectedSlot(slotIdxOut);
  }

  _addTimeslot(ev: Event) {
    if (this.selectedEntry === null || this.selectedSlot === null) return;
    this.schedule = insertTimeslot(this.schedule, this.selectedEntry, this.selectedSlot, this.hass);
    (ev.target as HTMLElement).blur();
  }

  _removeTimeslot(ev: Event) {
    if (this.selectedEntry === null || this.selectedSlot === null) return;
    this.schedule = removeTimeslot(this.schedule, this.selectedEntry, this.selectedSlot);
    if (this.selectedSlot >= this.schedule.entries[this.selectedEntry].slots.length)
      this.selectedSlot = this.schedule.entries[this.selectedEntry].slots.length - 1;
    (ev.target as HTMLElement).blur();
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        position: relative;
      }
      .two-column {
        display: flex;
        flex-direction: row;
        margin: 16px 0px;
        flex-wrap: wrap;
        gap: 10px;
      }
      .two-column .column {
        display: flex;
        flex-direction: column;
        flex: 0 0 215px;
      }
      div.editor-header {
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
      }
      .weekdays {
        display: flex;
        flex: 1;
        align-items: center;
        white-space: nowrap;
        min-width: 0;
      }
      .weekdays-label {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      div.day-tabs {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding: 2px 0px 8px 0px;
        scrollbar-width: thin;
      }
      button.day-tab {
        flex: 0 0 auto;
        min-height: 36px;
        padding: 0px 14px;
        border-radius: 18px;
        border: 1px solid var(--divider-color);
        background: none;
        color: var(--primary-text-color);
        font: inherit;
        font-size: 0.875rem;
        cursor: pointer;
        white-space: nowrap;
      }
      button.day-tab.selected {
        background: rgba(var(--rgb-primary-color), 0.2);
        border-color: var(--primary-color);
        color: var(--primary-color);
        font-weight: 500;
      }
      button.day-tab:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 1px;
      }
      .weekdays-actions {
        display: flex;
        align-items: center;
      }
      div.actions {
        display: flex;
        align-items: end;
        margin: -4px 0px 0px 0px;
      }
      @media all and (max-width: 150px) {
        div.editor-header {
          flex-direction: column;
          margin-top: 0px;
        }
        div.actions {
          align-self: flex-end;
        }
      }
      div.slot-placeholder {
        padding: 20px 0px 0px 0px;
      }
      scheduler-collapsible-section .header ha-icon {
        margin-right: 6px;
      }
      scheduler-collapsible-section .header span {
        flex: 1;
      }
      scheduler-list-item.warning,
      scheduler-list-item.warning ha-icon {
        color: var(--error-color);
      }
    `;
  }
}
