import { MarkdownView, Notice, TFile } from "obsidian";

import type OxillCalendarPlugin from "./main";
import { t } from "./i18n";
import { dailyNoteDateKeyForFile } from "./notes";

export const STATUS_CALLOUT_TYPE = "oxill-statuses";
export const STATUS_CALLOUT_MARKDOWN = "> [!oxill-statuses]- Статусы";

export class StatusCalloutController {
  private refreshFrame: number | null = null;

  constructor(private readonly plugin: OxillCalendarPlugin) {}

  scheduleRefresh(): void {
    if (this.refreshFrame !== null) window.cancelAnimationFrame(this.refreshFrame);
    this.refreshFrame = window.requestAnimationFrame(() => {
      this.refreshFrame = null;
      this.refreshOpenViews();
    });
  }

  destroy(): void {
    if (this.refreshFrame !== null) window.cancelAnimationFrame(this.refreshFrame);
    this.refreshFrame = null;
  }

  renderElement(element: HTMLElement, file: TFile): void {
    const dateKey = dailyNoteDateKeyForFile(this.plugin.app, this.plugin.settings, file);
    element.querySelectorAll<HTMLElement>(`.callout[data-callout="${STATUS_CALLOUT_TYPE}"]`)
      .forEach((callout) => this.renderCallout(callout, dateKey));
  }

  private refreshOpenViews(): void {
    this.plugin.app.workspace.getLeavesOfType("markdown").forEach((leaf) => {
      if (!(leaf.view instanceof MarkdownView) || !leaf.view.file) return;
      this.renderElement(leaf.view.containerEl, leaf.view.file);
    });
  }

  private renderCallout(callout: HTMLElement, dateKey: string | null): void {
    callout.querySelectorAll<HTMLElement>(":scope > .callout-content > .oxill-calendar-status-callout-body")
      .forEach((element) => element.remove());
    if (!this.plugin.settings.statusesInDailyNotesEnabled || !dateKey) return;

    let content = callout.querySelector<HTMLElement>(":scope > .callout-content");
    if (!content) content = callout.createDiv({ cls: "callout-content" });
    const body = content.createDiv({ cls: "oxill-calendar-status-callout-body" });
    if (this.plugin.settings.statuses.length === 0) {
      body.createDiv({
        cls: "oxill-calendar-status-callout-empty",
        text: t("Статусы пока не настроены.", "No statuses have been configured yet.")
      });
      return;
    }

    const selected = this.plugin.settings.dayStatuses[dateKey] ?? [];
    this.plugin.settings.statuses.forEach((status) => {
      const row = body.createEl("label", { cls: "oxill-calendar-status-callout-task" });
      const checkbox = row.createEl("input", {
        attr: { type: "checkbox", "aria-label": status.name }
      });
      checkbox.checked = selected.includes(status.id);
      row.classList.toggle("is-complete", checkbox.checked);
      const marker = row.createSpan({ cls: "oxill-calendar-status-callout-marker" });
      marker.setCssProps({ "--oxill-status-color": status.color });
      row.createSpan({ cls: "oxill-calendar-status-callout-name", text: status.name });
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", () => {
        row.classList.toggle("is-complete", checkbox.checked);
        void this.toggleStatus(dateKey, status.id, checkbox);
      });
    });
  }

  private async toggleStatus(dateKey: string, statusId: string, checkbox: HTMLInputElement): Promise<void> {
    const current = this.plugin.settings.dayStatuses[dateKey] ?? [];
    if (checkbox.checked && !current.includes(statusId) && current.length >= 3) {
      checkbox.checked = false;
      checkbox.closest(".oxill-calendar-status-callout-task")?.classList.remove("is-complete");
      new Notice(t("На один день можно назначить не более трёх статусов", "You can assign no more than three statuses to one day"));
      return;
    }

    checkbox.disabled = true;
    if (checkbox.checked) {
      this.plugin.settings.dayStatuses[dateKey] = [...current, statusId];
    } else {
      const next = current.filter((id) => id !== statusId);
      if (next.length > 0) this.plugin.settings.dayStatuses[dateKey] = next;
      else delete this.plugin.settings.dayStatuses[dateKey];
    }
    try {
      await this.plugin.saveSettings();
    } finally {
      checkbox.disabled = false;
    }
  }
}
