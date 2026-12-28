import { MarkdownView, Notice, TFile } from "obsidian";

import type OxillCalendarPlugin from "./main";
import { t } from "./i18n";
import { dailyNoteDateKeyForFile } from "./notes";

export const STATUS_CALLOUT_TYPE = "oxill-statuses";
export const STATUS_CALLOUT_MARKDOWN = "> [!oxill-statuses]- Статусы";

export class StatusCalloutController {
  private refreshFrame: number | null = null;
  private readonly bodies = new Set<HTMLElement>();

  constructor(private readonly plugin: OxillCalendarPlugin) {}

  scheduleRefresh(): void {
    if (this.refreshFrame !== null) return;
    this.refreshFrame = window.requestAnimationFrame(() => {
      this.refreshFrame = null;
      this.refreshOpenViews();
    });
  }

  destroy(): void {
    if (this.refreshFrame !== null) window.cancelAnimationFrame(this.refreshFrame);
    this.refreshFrame = null;
    this.bodies.forEach((body) => body.remove());
    this.bodies.clear();
  }

  renderElement(element: HTMLElement, file: TFile): void {
    if (!this.plugin.settings.statusesInDailyNotesEnabled && this.bodies.size === 0) return;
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
    this.bodies.forEach((body) => { if (!body.isConnected) this.bodies.delete(body); });
    const existing = callout.querySelector<HTMLElement>(":scope > .callout-content > .oxill-calendar-status-callout-body");
    if (!this.plugin.settings.statusesInDailyNotesEnabled || !dateKey) {
      if (existing) { existing.remove(); this.bodies.delete(existing); }
      return;
    }
    const signature = JSON.stringify([dateKey, t("Статусы", "Statuses"), this.plugin.settings.statuses.map((status) => [status.id, status.name])]);
    const selected = this.plugin.settings.dayStatuses[dateKey] ?? [];
    if (existing?.dataset.signature === signature) {
      existing.querySelectorAll<HTMLInputElement>("input[data-status-id]").forEach((checkbox) => {
        checkbox.checked = selected.includes(checkbox.dataset.statusId ?? "");
        checkbox.closest("li")?.classList.toggle("is-complete", checkbox.checked);
      });
      return;
    }
    if (existing) { existing.remove(); this.bodies.delete(existing); }

    let content = callout.querySelector<HTMLElement>(":scope > .callout-content");
    if (!content) content = callout.createDiv({ cls: "callout-content" });
    const body = content.createEl("ul", { cls: "contains-task-list oxill-calendar-status-callout-body" });
    body.dataset.signature = signature;
    this.bodies.add(body);
    if (this.plugin.settings.statuses.length === 0) {
      body.createDiv({
        cls: "oxill-calendar-status-callout-empty",
        text: t("Статусы пока не настроены.", "No statuses have been configured yet.")
      });
      return;
    }

    this.plugin.settings.statuses.forEach((status) => {
      const row = body.createEl("li", { cls: "task-list-item oxill-calendar-status-callout-task" });
      const checkbox = row.createEl("input", {
        cls: "task-list-item-checkbox",
        attr: { type: "checkbox", "aria-label": status.name }
      });
      checkbox.checked = selected.includes(status.id);
      checkbox.dataset.statusId = status.id;
      row.classList.toggle("is-complete", checkbox.checked);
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
      this.plugin.settings.dayStatuses[dateKey] = [...new Set([...current, statusId])];
    } else {
      const next = current.filter((id) => id !== statusId);
      if (next.length > 0) this.plugin.settings.dayStatuses[dateKey] = next;
      else delete this.plugin.settings.dayStatuses[dateKey];
    }
    try {
      await this.plugin.saveSettings();
    } catch (error) {
      if (current.length) this.plugin.settings.dayStatuses[dateKey] = current;
      else delete this.plugin.settings.dayStatuses[dateKey];
      this.scheduleRefresh();
      new Notice(t("Не удалось сохранить статус", "Could not save status"));
      console.error(error);
    } finally {
      checkbox.disabled = false;
    }
  }
}
