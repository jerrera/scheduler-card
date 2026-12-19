import { LitElement, html, css, CSSResultGroup } from 'lit';
import { property, customElement, state } from 'lit/decorators.js';
import { mdiClose } from '@mdi/js';
import { HomeAssistant } from '../lib/types';
import { localize } from '../localize/localize';
import { hassLocalize } from '../localize/hassLocalize';
import { allMonths, monthName, normalizeMonths } from '../data/schedule/months';
import '../components/scheduler-list-item';

export type DialogSelectMonthsParams = {
  /** selected months, [] for all year */
  months: number[];
  cancel: () => void;
  confirm: (res: number[]) => void;
};

const AllYear = 'all';

@customElement('dialog-select-months')
export class DialogSelectMonths extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _params?: DialogSelectMonthsParams;

  @state() private _months: number[] = [];

  public async showDialog(params: DialogSelectMonthsParams): Promise<void> {
    this._params = params;
    this._months = normalizeMonths(params.months);
    await this.updateComplete;
  }

  public async closeDialog() {
    if (this._params) this._params.cancel();
    this._params = undefined;
  }

  render() {
    if (!this._params) return html``;
    return html`
      <ha-dialog open @closed=${this.closeDialog} width="small">
        <ha-dialog-header slot="header">
          <ha-icon-button
            slot="navigationIcon"
            data-dialog="close"
            .label=${hassLocalize('ui.dialogs.more_info_control.dismiss', this.hass)}
            .path=${mdiClose}
          ></ha-icon-button>
          <div slot="title">${localize('ui.dialog.month_picker.title', this.hass)}</div>
        </ha-dialog-header>
        <div class="wrapper">
          <div class="list" role="list">
            ${this._renderOption(AllYear, localize('ui.panel.editor.all_year', this.hass), !this._months.length)}
            ${allMonths.map((month) =>
              this._renderOption(String(month), monthName(month, 'long', this.hass), this._months.includes(month))
            )}
          </div>
        </div>

        <ha-dialog-footer slot="footer">
          <ha-button appearance="plain" slot="secondaryAction" @click=${this.cancelClick} data-dialog="close">
            ${hassLocalize('ui.common.cancel', this.hass)}
          </ha-button>
          <ha-button appearance="accent" slot="primaryAction" @click=${this.confirmClick} data-dialog="close">
            ${hassLocalize('ui.common.ok', this.hass)}
          </ha-button>
        </ha-dialog-footer>
      </ha-dialog>
    `;
  }

  _renderOption(key: string, label: string, selected: boolean) {
    return html`
      <scheduler-list-item graphic="icon" @click=${this._toggleOption} option="${key}">
        ${selected ? html`<ha-icon slot="graphic" icon="mdi:check"></ha-icon>` : ''} ${label}
      </scheduler-list-item>
    `;
  }

  _toggleOption(ev: Event) {
    const option = (ev.currentTarget as HTMLElement).getAttribute('option');
    if (option == AllYear) {
      this._months = [];
    } else {
      const month = Number(option);
      this._months = this._months.includes(month)
        ? this._months.filter((e) => e != month)
        : normalizeMonths([...this._months, month]);
    }
    (ev.currentTarget as HTMLElement).blur();
  }

  confirmClick() {
    this._params!.confirm(normalizeMonths(this._months));
  }

  cancelClick() {
    this._params!.cancel();
  }

  static get styles(): CSSResultGroup {
    return css`
      div.wrapper {
        color: var(--primary-text-color);
        padding: 0px 12px;
      }
      .list {
        padding: 0px;
      }
    `;
  }
}
