import {
  Modal,
  Notice,
  PluginSettingTab,
  Setting,
  type SettingDefinitionItem,
  TFile,
  normalizePath,
  setIcon
} from "obsidian";
import type { Moment } from "moment";

import type OxillCalendarPlugin from "./main";
import authorAvatar from "../assets/ava.jpg";
import { setInterfaceLanguage, t } from "./i18n";
import { moment } from "./moment";
import { noteFilenameFormat } from "./notes";
import { FolderSuggest, MarkdownFileSuggest } from "./suggest";
import { STATUS_CALLOUT_MARKDOWN } from "./status-callout";
import {
  createPeriod,
  createSchedule,
  createStatus,
  type CalendarSchedule,
  type NoteKind,
  type PeriodicNoteSettings,
  type SchedulePeriod
} from "./types";

function weekdays(): string[] {
  return t("Пн,Вт,Ср,Чт,Пт,Сб,Вс", "Mon,Tue,Wed,Thu,Fri,Sat,Sun").split(",");
}

function numberValue(value: string, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function parseDateRange(startValue: string, endValue: string): [Moment, Moment] | null {
  const start = moment(startValue, "YYYY-MM-DD", true).startOf("day");
  const end = moment(endValue, "YYYY-MM-DD", true).startOf("day");
  return start.isValid() && end.isValid() && !end.isBefore(start, "day") ? [start, end] : null;
}

class StatusPeriodModal extends Modal {
  private statusId: string;
  private startDate = moment().format("YYYY-MM-DD");
  private endDate = moment().format("YYYY-MM-DD");
  private interval = 1;

  constructor(private readonly plugin: OxillCalendarPlugin) {
    super(plugin.app);
    this.statusId = plugin.settings.statuses[0]?.id ?? "";
  }

  onOpen(): void {
    this.titleEl.setText(t("Назначить статус на период", "Assign status over a period"));
    this.contentEl.createEl("p", {
      cls: "setting-item-description",
      text: t("Статус будет назначен от начальной до конечной даты включительно.", "The status will be assigned from the start date through the end date, inclusive.")
    });
    new Setting(this.contentEl).setName(t("Статус", "Status")).addDropdown((dropdown) => {
      this.plugin.settings.statuses.forEach((status) => {
        dropdown.addOption(status.id, status.name);
      });
      dropdown.setValue(this.statusId).onChange((value) => { this.statusId = value; });
    });
    this.addDateSetting(t("С даты", "From"), this.startDate, (value) => { this.startDate = value; });
    this.addDateSetting(t("По дату", "To"), this.endDate, (value) => { this.endDate = value; });
    new Setting(this.contentEl)
      .setName(t("Интервал", "Interval"))
      .setDesc(t("Через сколько дней повторять статус. 1 — каждый день.", "Repeat the status every N days. 1 means every day."))
      .addText((text) => {
        text.inputEl.type = "number";
        text.inputEl.min = "1";
        text.inputEl.step = "1";
        text.setValue(String(this.interval)).onChange((value) => {
          this.interval = numberValue(value, 1, 1, 3650);
        });
      });
    new Setting(this.contentEl)
      .addButton((button) => button.setButtonText(t("Отмена", "Cancel")).onClick(() => this.close()))
      .addButton((button) => button.setCta().setButtonText(t("Назначить", "Assign")).onClick(() => {
        void this.apply();
      }));
  }

  private addDateSetting(name: string, value: string, onChange: (value: string) => void): void {
    new Setting(this.contentEl).setName(name).addText((text) => {
      text.inputEl.type = "date";
      text.setValue(value).onChange(onChange);
    });
  }

  private async apply(): Promise<void> {
    const range = parseDateRange(this.startDate, this.endDate);
    const status = this.plugin.settings.statuses.find((item) => item.id === this.statusId);
    if (!range || !status) {
      new Notice(t("Выберите статус и корректный диапазон дат", "Select a status and a valid date range"));
      return;
    }
    const [start, end] = range;
    const interval = Math.max(1, Math.floor(this.interval));
    const occurrences = Math.floor(end.diff(start, "days") / interval) + 1;
    if (occurrences > 10_000) {
      new Notice(t("Диапазон слишком большой: максимум 10 000 назначений", "The range is too large: 10,000 assignments maximum"));
      return;
    }

    let added = 0;
    let skipped = 0;
    for (const date = start.clone(); !date.isAfter(end, "day"); date.add(interval, "days")) {
      const key = date.format("YYYY-MM-DD");
      const current = this.plugin.settings.dayStatuses[key] ?? [];
      if (current.includes(status.id)) continue;
      if (current.length >= 3) {
        skipped += 1;
        continue;
      }
      this.plugin.settings.dayStatuses[key] = [...current, status.id];
      added += 1;
    }
    await this.plugin.saveSettings();
    this.close();
    new Notice(skipped > 0
      ? t(`Статус назначен: ${added}. Пропущено заполненных дней: ${skipped}`, `Status assigned: ${added}. Full days skipped: ${skipped}`)
      : t(`Статус назначен: ${added}`, `Status assigned: ${added}`));
  }
}

class ClearStatusesModal extends Modal {
  private deletionScope: "all" | "range" = "range";
  private startDate = moment().startOf("month").format("YYYY-MM-DD");
  private endDate = moment().endOf("month").format("YYYY-MM-DD");

  constructor(private readonly plugin: OxillCalendarPlugin) {
    super(plugin.app);
  }

  onOpen(): void {
    this.titleEl.setText(t("Удалить назначения статусов", "Remove status assignments"));
    let startInput: HTMLInputElement;
    let endInput: HTMLInputElement;
    new Setting(this.contentEl).setName(t("Область удаления", "Removal scope")).addDropdown((dropdown) => dropdown
      .addOption("range", t("Диапазон дат", "Date range"))
      .addOption("all", t("Все даты", "All dates"))
      .setValue(this.deletionScope)
      .onChange((value) => {
        this.deletionScope = value === "all" ? "all" : "range";
        startInput.disabled = this.deletionScope === "all";
        endInput.disabled = this.deletionScope === "all";
      }));
    new Setting(this.contentEl).setName(t("С даты", "From")).addText((text) => {
      startInput = text.inputEl;
      startInput.type = "date";
      text.setValue(this.startDate).onChange((value) => { this.startDate = value; });
    });
    new Setting(this.contentEl).setName(t("По дату", "To")).addText((text) => {
      endInput = text.inputEl;
      endInput.type = "date";
      text.setValue(this.endDate).onChange((value) => { this.endDate = value; });
    });
    new Setting(this.contentEl)
      .setDesc(t("Удаляются назначения в календаре. Сами статусы и их цвета останутся в настройках.", "Calendar assignments are removed. Statuses and their colors remain in settings."))
      .addButton((button) => button.setButtonText(t("Отмена", "Cancel")).onClick(() => this.close()))
      .addButton((button) => button.setDestructive().setButtonText(t("Удалить", "Delete")).onClick(() => {
        void this.clear();
      }));
  }

  private async clear(): Promise<void> {
    if (this.deletionScope === "all") {
      const removed = Object.values(this.plugin.settings.dayStatuses)
        .reduce((total, ids) => total + ids.length, 0);
      this.plugin.settings.dayStatuses = {};
      await this.plugin.saveSettings();
      this.close();
      new Notice(t(`Удалено назначений: ${removed}`, `Assignments removed: ${removed}`));
      return;
    }

    const range = parseDateRange(this.startDate, this.endDate);
    if (!range) {
      new Notice(t("Укажите корректный диапазон дат", "Enter a valid date range"));
      return;
    }
    const [start, end] = range;
    let removed = 0;
    Object.keys(this.plugin.settings.dayStatuses).forEach((key) => {
      const date = moment(key, "YYYY-MM-DD", true);
      if (!date.isValid() || date.isBefore(start, "day") || date.isAfter(end, "day")) return;
      removed += this.plugin.settings.dayStatuses[key].length;
      delete this.plugin.settings.dayStatuses[key];
    });
    await this.plugin.saveSettings();
    this.close();
    new Notice(t(`Удалено назначений: ${removed}`, `Assignments removed: ${removed}`));
  }
}

class WorkReportTemplateHelpModal extends Modal {
  onOpen(): void {
    this.titleEl.setText(t("Конструкции шаблона отчёта", "Report template variables"));
    this.contentEl.createEl("p", {
      cls: "setting-item-description",
      text: t(
        "Добавьте конструкции в Markdown-файл шаблона. При сохранении периода они заменятся данными сессии.",
        "Add these variables to the Markdown template file. They are replaced with session data when the period is saved."
      )
    });

    const variables: Array<[string, string]> = [
      ["{{date}}", t("Дата начала: YYYY-MM-DD", "Start date: YYYY-MM-DD")],
      ["{{date:DD.MM.YYYY}}", t("Дата в указанном формате Moment.js", "Date using the specified Moment.js format")],
      ["{{start}}", t("Время начала: HH:mm", "Start time: HH:mm")],
      ["{{start:HH:mm:ss}}", t("Время начала в указанном формате", "Start time using the specified format")],
      ["{{end}}", t("Время окончания: HH:mm", "End time: HH:mm")],
      ["{{end:HH:mm:ss}}", t("Время окончания в указанном формате", "End time using the specified format")],
      ["{{duration}}", t("Общая длительность с паузами", "Total duration including pauses")],
      ["{{workDuration}}", t("Время работы без пауз", "Work time excluding pauses")],
      ["{{pauseDuration}}", t("Общая длительность пауз", "Total pause duration")],
      ["{{description}}", t("Описание выполненной работы", "Description of completed work")]
    ];

    const list = this.contentEl.createDiv({ cls: "oxill-calendar-template-help" });
    variables.forEach(([variable, description]) => {
      const row = list.createDiv({ cls: "oxill-calendar-template-help-row" });
      row.createEl("code", { text: variable });
      row.createSpan({ text: description });
    });
  }
}

function renderDayHours(
  parent: HTMLElement,
  period: SchedulePeriod,
  onChange: () => void
): void {
  const block = parent.createDiv({ cls: "oxill-calendar-project-hours" });
  block.createDiv({ cls: "setting-item-name", text: t("Часы по дням", "Hours by weekday") });
  block.createDiv({
    cls: "setting-item-description",
    text: t("0 — график не действует в этот день. Допустимо от 0 до 24 часов.", "0 means the schedule is inactive that day. Values from 0 to 24 hours are allowed.")
  });
  const grid = block.createDiv({ cls: "oxill-calendar-hours-grid" });
  weekdays().forEach((label, index) => {
    const weekday = String(index + 1);
    const item = grid.createDiv();
    item.createEl("label", { text: label });
    const input = item.createEl("input", {
      type: "number",
      value: String(period.dayHours[weekday] || 0),
      attr: { min: "0", max: "24", step: "1" }
    });
    input.addEventListener("change", () => {
      const hours = numberValue(input.value, 0, 0, 24);
      if (hours === 0) delete period.dayHours[weekday];
      else period.dayHours[weekday] = hours;
      input.value = String(hours);
      onChange();
    });
  });
}

class ScheduleEditorModal extends Modal {
  private readonly draft: CalendarSchedule;
  private readonly expandedPeriodIds = new Set<string>();
  private footerEl!: HTMLElement;

  constructor(
    private readonly plugin: OxillCalendarPlugin,
    schedule: CalendarSchedule,
    private readonly isNew: boolean
  ) {
    super(plugin.app);
    this.draft = structuredClone(schedule);
    const firstPeriod = this.draft.periods[0];
    if (firstPeriod) this.expandedPeriodIds.add(firstPeriod.id);
  }

  onOpen(): void {
    this.modalEl.addClass("oxill-calendar-schedule-modal");
    this.footerEl = this.modalEl.createDiv({ cls: "oxill-calendar-modal-buttons" });
    this.render();
  }

  private render(): void {
    const scrollTop = this.contentEl.scrollTop;
    this.contentEl.empty();
    this.titleEl.setText(this.isNew ? t("Создание графика", "Create schedule") : t("Редактирование графика", "Edit schedule"));

    this.contentEl.createDiv({
      cls: "oxill-calendar-modal-intro",
      text: t("Периоды идут по порядку и сменяют друг друга каждую неделю от даты отсчёта.", "Periods run in order and rotate every week from the start date.")
    });

    const generalCard = this.contentEl.createDiv({
      cls: "oxill-calendar-settings-group oxill-calendar-modal-general"
    });
    this.addInputField(
      generalCard,
      t("Название", "Name"),
      t("Название всего циклического графика.", "Name of the complete recurring schedule."),
      "text",
      this.draft.name,
      (value) => { this.draft.name = value; }
    );
    this.addInputField(
      generalCard,
      t("Дата начала", "Start date"),
      t("До этой даты график не действует. Периоды сменяются по понедельникам.", "The schedule is inactive before this date. Periods rotate on Mondays."),
      "date",
      this.draft.startDate,
      (value) => { this.draft.startDate = value; }
    );

    const periodsHeading = this.contentEl.createDiv({ cls: "oxill-calendar-modal-section-heading" });
    periodsHeading.createDiv({ cls: "oxill-calendar-modal-section-title", text: t("Периоды", "Periods") });
    periodsHeading.createDiv({
      cls: "oxill-calendar-modal-section-description",
      text: t(`${this.draft.periods.length} ${this.periodWord(this.draft.periods.length)} в цикле`, `${this.draft.periods.length} ${this.draft.periods.length === 1 ? "period" : "periods"} in the cycle`)
    });

    this.draft.periods.forEach((period, index) => {
      const expanded = this.expandedPeriodIds.has(period.id);
      const card = this.contentEl.createDiv({ cls: "oxill-calendar-period-card" });
      card.toggleClass("is-expanded", expanded);
      const header = card.createDiv({
        cls: "oxill-calendar-period-header",
        attr: { role: "button", tabindex: "0", "aria-expanded": String(expanded) }
      });
      const chevron = header.createSpan({ cls: "oxill-calendar-period-chevron" });
      setIcon(chevron, "chevron-right");
      const headerText = header.createDiv({ cls: "oxill-calendar-period-header-text" });
      headerText.createDiv({
        cls: "oxill-calendar-period-header-name",
        text: `${index + 1}. ${period.name}`
      });
      const headerMeta = headerText.createDiv({
        cls: "oxill-calendar-period-header-meta",
        text: this.periodSummary(period)
      });
      const swatches = header.createDiv({ cls: "oxill-calendar-period-swatches" });
      const swatch = swatches.createSpan({ cls: "oxill-calendar-swatch" });
      swatch.style.backgroundColor = period.color;

      const headerActions = header.createDiv({ cls: "oxill-calendar-period-header-actions" });
      this.addHeaderButton(headerActions, "arrow-up", t("Переместить выше", "Move up"), index === 0, () => {
        [this.draft.periods[index - 1], this.draft.periods[index]] = [
          this.draft.periods[index],
          this.draft.periods[index - 1]
        ];
        this.render();
      });
      this.addHeaderButton(
        headerActions,
        "arrow-down",
        t("Переместить ниже", "Move down"),
        index === this.draft.periods.length - 1,
        () => {
          [this.draft.periods[index], this.draft.periods[index + 1]] = [
            this.draft.periods[index + 1],
            this.draft.periods[index]
          ];
          this.render();
        }
      );
      this.addHeaderButton(headerActions, "trash-2", t("Удалить период", "Delete period"), false, () => {
        if (this.draft.periods.length === 1) {
          new Notice(t("В графике должен остаться хотя бы один период", "A schedule must contain at least one period"));
          return;
        }
        this.draft.periods.splice(index, 1);
        this.expandedPeriodIds.delete(period.id);
        this.render();
      }, true);

      const toggle = () => {
        if (this.expandedPeriodIds.has(period.id)) {
          this.expandedPeriodIds.delete(period.id);
        } else {
          this.expandedPeriodIds.clear();
          this.expandedPeriodIds.add(period.id);
        }
        this.render();
      };
      header.addEventListener("click", (event) => {
        if ((event.target as HTMLElement).closest("button")) return;
        toggle();
      });
      header.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggle();
        }
      });

      if (!expanded) return;
      const body = card.createDiv({ cls: "oxill-calendar-period-body" });

      this.addInputField(
        body,
        t("Название периода", "Period name"),
        t("Отображается в календаре и краткой сводке.", "Shown in the calendar and summary."),
        "text",
        period.name,
        (value) => { period.name = value; }
      );

      this.addColorField(body, t("Цвет", "Color"), t("Цвет графика в календаре.", "Schedule color in the calendar."), period.color, (value) => {
        period.color = value;
        swatch.style.backgroundColor = value;
      });
      renderDayHours(body, period, () => headerMeta.setText(this.periodSummary(period)));
    });

    const addPeriod = this.contentEl.createEl("button", {
      cls: "oxill-calendar-add-period",
      text: t("+ Добавить период", "+ Add period")
    });
    addPeriod.addEventListener("click", () => {
        const period = createPeriod(`${t("Период", "Period")} ${this.draft.periods.length + 1}`);
        this.draft.periods.push(period);
        this.expandedPeriodIds.clear();
        this.expandedPeriodIds.add(period.id);
        this.render();
    });

    this.footerEl.empty();
    this.footerEl.createEl("button", { text: t("Отмена", "Cancel") }).addEventListener("click", () => this.close());
    this.footerEl.createEl("button", { cls: "mod-cta", text: t("Сохранить", "Save") }).addEventListener("click", () => {
      void this.saveDraft();
    });

    window.requestAnimationFrame(() => {
      this.contentEl.scrollTop = scrollTop;
    });
  }

  private async saveDraft(): Promise<void> {
      if (!this.draft.name.trim() || !moment(this.draft.startDate, "YYYY-MM-DD", true).isValid()) {
        new Notice(t("Укажите название и корректную дату отсчёта", "Enter a name and a valid start date"));
        return;
      }
      if (this.isNew) this.plugin.settings.schedules.push(this.draft);
      else {
        const index = this.plugin.settings.schedules.findIndex((item) => item.id === this.draft.id);
        if (index >= 0) this.plugin.settings.schedules[index] = this.draft;
      }
      await this.plugin.saveSettings();
      this.close();
      this.plugin.settingTab.refreshPreservingScroll();
  }

  private addHeaderButton(
    parent: HTMLElement,
    icon: string,
    label: string,
    disabled: boolean,
    onClick: () => void,
    warning = false
  ): void {
    const button = parent.createEl("button", {
      cls: `clickable-icon${warning ? " is-warning" : ""}`,
      attr: { type: "button", "aria-label": label, title: label }
    });
    button.disabled = disabled;
    setIcon(button, icon);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onClick();
    });
  }

  private createField(parent: HTMLElement, label: string, description: string): HTMLElement {
    const row = parent.createDiv({ cls: "oxill-calendar-form-row" });
    const info = row.createDiv({ cls: "oxill-calendar-form-info" });
    info.createDiv({ cls: "oxill-calendar-form-label", text: label });
    if (description) info.createDiv({ cls: "oxill-calendar-form-description", text: description });
    return row.createDiv({ cls: "oxill-calendar-form-control" });
  }

  private addInputField(
    parent: HTMLElement,
    label: string,
    description: string,
    type: string,
    value: string,
    onChange: (value: string) => void,
    attributes: Record<string, string> = {}
  ): void {
    const control = this.createField(parent, label, description);
    const input = control.createEl("input", {
      cls: "oxill-calendar-form-input",
      type,
      value,
      attr: attributes
    });
    input.addEventListener("input", () => onChange(input.value));
  }

  private addColorField(
    parent: HTMLElement,
    label: string,
    description: string,
    value: string,
    onChange: (value: string) => void
  ): void {
    const control = this.createField(parent, label, description);
    const wrapper = control.createDiv({ cls: "oxill-calendar-color-control" });
    const color = wrapper.createEl("input", {
      cls: "oxill-calendar-color-input",
      type: "color",
      value
    });
    const code = wrapper.createEl("code", { text: value.toUpperCase() });
    color.addEventListener("input", () => {
      code.setText(color.value.toUpperCase());
      onChange(color.value);
    });
  }

  private periodSummary(period: SchedulePeriod): string {
    const values = Object.values(period.dayHours).filter((hours) => Number(hours) > 0);
    const total = values.reduce((sum, hours) => sum + Number(hours), 0);
    return t(`${values.length} дн. · ${total} ч в неделю`, `${values.length} days · ${total} h per week`);
  }

  private periodWord(count: number): string {
    if (count % 10 === 1 && count % 100 !== 11) return "период";
    if ([2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100)) return "периода";
    return "периодов";
  }
}

export class OxillCalendarSettingTab extends PluginSettingTab {
  private readonly openSections = new Set<string>();
  private rootEl!: HTMLElement;

  constructor(app: OxillCalendarPlugin["app"], private readonly plugin: OxillCalendarPlugin) {
    super(app, plugin);
  }

  private createSegmentedControl(
    parent: HTMLElement,
    options: Array<{ value: string; label: string }>,
    current: string,
    onChange: (value: string) => void
  ): HTMLElement {
    const control = parent.createDiv({ cls: "oxill-calendar-segmented" });
    const update = (value: string) => {
      control.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
        const active = button.dataset.value === value;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
      });
    };
    options.forEach((option) => {
      const button = control.createEl("button", {
        text: option.label,
        attr: { type: "button", "aria-pressed": "false" }
      });
      button.dataset.value = option.value;
      button.addEventListener("click", () => {
        update(option.value);
        onChange(option.value);
      });
    });
    update(current);
    return control;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [{
      name: "Oxill Calendar",
      aliases: ["календарь", "заметки", "графики", "статусы", "шаблоны", "calendar", "notes", "schedules", "statuses", "templates"],
      render: (setting) => {
        setting.settingEl.empty();
        setting.settingEl.addClass("oxill-calendar-settings-host");
        setting.settingEl.parentElement?.addClass("oxill-calendar-settings-items-host");
        setting.settingEl.parentElement?.closest(".setting-group")
          ?.addClass("oxill-calendar-settings-group-host");
        this.renderSettings(setting.settingEl);
      }
    }];
  }

  private renderSettings(containerEl: HTMLElement): void {
    this.rootEl = containerEl;
    containerEl.empty();
    containerEl.addClass("oxill-calendar-settings");

    const interfaceSection = this.createSection(
      "interface",
      t("Календарь", "Calendar"),
      t("Язык, неделя и отображение сетки.", "Language, week and grid appearance."),
      t("5 параметров", "5 options")
    );
    const generalGroup = interfaceSection.createDiv({
      cls: "oxill-calendar-settings-group"
    });
    new Setting(generalGroup)
      .setName(t("Язык интерфейса", "Interface language"))
      .setDesc(t("Язык календаря, настроек и уведомлений плагина.", "Language used by the calendar, settings and plugin notices."))
      .addDropdown((dropdown) => dropdown
        .addOption("ru", "Русский")
        .addOption("en", "English")
        .setValue(this.plugin.settings.language)
        .onChange((value) => {
          this.plugin.settings.language = value === "en" ? "en" : "ru";
          setInterfaceLanguage(this.plugin.settings.language);
          void this.plugin.saveSettings().then(() => {
            this.plugin.workTimer.refresh();
            this.update();
          });
        }));
    const weekStartSetting = new Setting(generalGroup)
      .setName(t("Начало недели", "First day of week"))
      .setDesc(t("Влияет на календарь, недельные заметки и смену периодов графика.", "Affects the calendar, weekly notes and schedule period rotation."));
    this.createSegmentedControl(
      weekStartSetting.controlEl,
      [
        { value: "monday", label: t("Пн", "Mon") },
        { value: "sunday", label: t("Вс", "Sun") }
      ],
      this.plugin.settings.weekStartsOn,
      (value) => {
        this.plugin.settings.weekStartsOn = value === "sunday" ? "sunday" : "monday";
        void this.plugin.saveSettings();
      }
    );
    new Setting(generalGroup)
      .setName(t("Только дни текущего месяца", "Current-month days only"))
      .setDesc(t("Скрывать даты соседних месяцев в сетке календаря.", "Hide dates from adjacent months in the calendar grid."))
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.showOnlyCurrentMonth)
        .onChange((value) => {
          this.plugin.settings.showOnlyCurrentMonth = value;
          void this.plugin.saveSettings();
        }));
    new Setting(generalGroup)
      .setName(t("Цвет цифр — светлая тема", "Number color — light theme"))
      .setDesc(t("По умолчанию — чёрный.", "Black by default."))
      .addColorPicker((picker) => picker
        .setValue(this.plugin.settings.calendarNumberColorLight)
        .onChange((value) => {
          this.plugin.settings.calendarNumberColorLight = value;
          void this.plugin.saveSettings();
        }));
    new Setting(generalGroup)
      .setName(t("Цвет цифр — тёмная тема", "Number color — dark theme"))
      .setDesc(t("По умолчанию — белый.", "White by default."))
      .addColorPicker((picker) => picker
        .setValue(this.plugin.settings.calendarNumberColorDark)
        .onChange((value) => {
          this.plugin.settings.calendarNumberColorDark = value;
          void this.plugin.saveSettings();
        }));

    const workTimerSection = this.createSection(
      "work-timer",
      t("Рабочие периоды", "Work periods"),
      t("Секундомер и отчёты в дневных заметках.", "Timer and reports in daily notes."),
      this.plugin.settings.workTimerEnabled ? t("Включено", "Enabled") : t("Выключено", "Disabled")
    );
    const workTimerGroup = workTimerSection.createDiv({
      cls: "oxill-calendar-settings-group"
    });
    let timerDetails: HTMLElement;
    new Setting(workTimerGroup)
      .setName(t("Включить таймер", "Enable timer"))
      .setDesc(t("Включить до двух одновременных таймеров и отчёты без таймера.", "Enable up to two simultaneous timers and untimed reports."))
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.workTimerEnabled)
        .onChange((value) => {
          timerDetails.hidden = !value;
          void this.plugin.workTimer.setEnabled(value);
        }));
    timerDetails = workTimerGroup.createDiv({ cls: "oxill-calendar-conditional-settings" });
    timerDetails.hidden = !this.plugin.settings.workTimerEnabled;
    let reportTemplateInput: HTMLInputElement | null = null;
    new Setting(timerDetails)
      .setName(t("Шаблон отчёта", "Report template"))
      .setDesc(t("Markdown-файл, из которого формируется запись рабочего периода.", "Markdown file used to create a work-period entry."))
      .addText((text) => {
        reportTemplateInput = text.inputEl;
        text
          .setPlaceholder(t("Начните вводить имя файла…", "Start typing a filename…"))
          .setValue(this.plugin.settings.workPeriodReportTemplateFile)
          .onChange((value) => {
            this.plugin.settings.workPeriodReportTemplateFile = value.trim();
            void this.plugin.saveSettings();
          });
        new MarkdownFileSuggest(this.app, text.inputEl, (path) => {
          this.plugin.settings.workPeriodReportTemplateFile = path;
          void this.plugin.saveSettings();
        });
      })
      .addExtraButton((button) => button
        .setIcon("plus")
        .setTooltip(t("Создать базовый шаблон в корне", "Create a basic template in the vault root"))
        .onClick(() => {
          void this.createBaseWorkReportTemplate().then((path) => {
            if (path && reportTemplateInput) reportTemplateInput.value = path;
          });
        }))
      .addExtraButton((button) => button
        .setIcon("info")
        .setTooltip(t("Конструкции шаблона", "Template variables"))
        .onClick(() => new WorkReportTemplateHelpModal(this.app).open()));
    let untimedTemplateInput: HTMLInputElement | null = null;
    new Setting(timerDetails)
      .setName(t("Шаблон без таймера", "Untimed report template"))
      .setDesc(t("Markdown-файл для записей, созданных кнопкой «Старт без таймера».", "Markdown file for entries created with Start without timer."))
      .addText((text) => {
        untimedTemplateInput = text.inputEl;
        text
          .setPlaceholder(t("Начните вводить имя файла…", "Start typing a filename…"))
          .setValue(this.plugin.settings.untimedWorkPeriodReportTemplateFile)
          .onChange((value) => {
            this.plugin.settings.untimedWorkPeriodReportTemplateFile = value.trim();
            void this.plugin.saveSettings();
          });
        new MarkdownFileSuggest(this.app, text.inputEl, (path) => {
          this.plugin.settings.untimedWorkPeriodReportTemplateFile = path;
          void this.plugin.saveSettings();
        });
      })
      .addExtraButton((button) => button
        .setIcon("plus")
        .setTooltip(t("Создать базовый шаблон в корне", "Create a basic template in the vault root"))
        .onClick(() => {
          void this.createBaseUntimedReportTemplate().then((path) => {
            if (path && untimedTemplateInput) untimedTemplateInput.value = path;
          });
        }))
      .addExtraButton((button) => button
        .setIcon("info")
        .setTooltip(t("Конструкции шаблона", "Template variables"))
        .onClick(() => new WorkReportTemplateHelpModal(this.app).open()));
    new Setting(timerDetails)
      .setName(t("Незаполненные периоды", "Unfinished reports"))
      .setDesc(t(`Ожидают отчёта: ${this.plugin.settings.pendingWorkPeriods.length}`, `Awaiting report: ${this.plugin.settings.pendingWorkPeriods.length}`))
      .addButton((button) => button
        .setButtonText(t("Открыть", "Open"))
        .onClick(() => void this.plugin.openWorkPeriodsView()));

    const notesSection = this.createSection(
      "notes",
      t("Заметки календаря", "Calendar notes"),
      t("Создание, индикаторы, папки и шаблоны.", "Creation, indicators, folders and templates."),
      t("3 типа", "3 types")
    );
    const notesGeneralGroup = notesSection.createDiv({
      cls: "oxill-calendar-settings-group"
    });
    new Setting(notesGeneralGroup)
      .setName(t("Подтверждать создание заметки", "Confirm note creation"))
      .setDesc(t("Показывать запрос перед созданием отсутствующей периодической заметки.", "Ask before creating a missing periodic note."))
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.confirmBeforeCreate)
        .onChange((value) => {
          this.plugin.settings.confirmBeforeCreate = value;
          void this.plugin.saveSettings();
        }));
    this.renderIndicatorSettings(notesGeneralGroup);
    this.renderNoteSettings(notesSection, "daily", t("Дневная заметка", "Daily note"));
    this.renderNoteSettings(notesSection, "weekly", t("Недельная заметка", "Weekly note"));
    this.renderNoteSettings(notesSection, "monthly", t("Месячная заметка", "Monthly note"));
    this.renderConnectorSection();

    const statusesSection = this.createSection(
      "statuses",
      t("Статусы", "Statuses"),
      t("На один день можно назначить до трёх статусов.", "Up to three statuses can be assigned to one day."),
      String(this.plugin.settings.statuses.length)
    );
    const statusesGroup = statusesSection.createDiv({
      cls: "oxill-calendar-settings-group oxill-calendar-statuses-group"
    });
    const statusAppearance = new Setting(statusesGroup)
      .setName(t("Вид точек", "Dot appearance"))
      .setDesc(t("Чёрная обводка помогает различать пастельные цвета.", "A black outline improves pastel-color contrast."));
    statusAppearance.controlEl.addClass("oxill-calendar-visual-control");
    const statusPreview = statusAppearance.controlEl.createDiv({ cls: "oxill-calendar-status-preview" });
    ["#A8C7FA", "#F4B8C4", "#A9DCC9"].forEach((color) => {
      statusPreview.createSpan().setCssProps({ "--oxill-preview-color": color });
    });
    statusPreview.classList.toggle("has-outline", this.plugin.settings.statusOutlineEnabled);
    statusAppearance.addToggle((toggle) => toggle
      .setValue(this.plugin.settings.statusOutlineEnabled)
      .onChange((value) => {
        this.plugin.settings.statusOutlineEnabled = value;
        statusPreview.classList.toggle("has-outline", value);
        void this.plugin.saveSettings();
      }));
    new Setting(statusesGroup)
      .setName(t("Статусы в дневной заметке", "Statuses in daily notes"))
      .setDesc(t(
        "Показывать статусы как интерактивные задачи внутри специального callout.",
        "Show statuses as interactive tasks inside a special callout."
      ))
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.statusesInDailyNotesEnabled)
        .onChange((value) => {
          this.plugin.settings.statusesInDailyNotesEnabled = value;
          void this.plugin.saveSettings();
        }));
    const statusCalloutSetting = new Setting(statusesGroup)
      .setName(t("Callout статусов", "Status callout"))
      .setDesc(t(
        "Добавьте эту конструкцию в шаблон дневной заметки. Без неё список задач не отображается.",
        "Add this construction to the daily-note template. The task list is not shown without it."
      ))
      .addExtraButton((button) => button
        .setIcon("copy")
        .setTooltip(t("Копировать конструкцию", "Copy construction"))
        .onClick(() => {
          if (!navigator.clipboard) {
            new Notice(t("Буфер обмена недоступен", "Clipboard is unavailable"));
            return;
          }
          void navigator.clipboard.writeText(STATUS_CALLOUT_MARKDOWN).then(
            () => new Notice(t("Конструкция callout скопирована", "Callout construction copied")),
            () => new Notice(t("Не удалось скопировать конструкцию", "Could not copy the construction"))
          );
        }));
    statusCalloutSetting.descEl.createEl("code", {
      cls: "oxill-calendar-status-callout-code",
      text: STATUS_CALLOUT_MARKDOWN
    });
    if (this.plugin.settings.statuses.length === 0) {
      statusesGroup.createDiv({
        cls: "oxill-calendar-empty-state",
        text: t("Статусы пока не созданы.", "No statuses have been created yet.")
      });
    }
    this.plugin.settings.statuses.forEach((status) => {
      const row = new Setting(statusesGroup)
        .setName(status.name)
        .addText((text) => text
          .setPlaceholder(t("Например, тренировка", "For example, workout"))
          .setValue(status.name)
          .onChange((value) => {
            status.name = value.trim() || t("Без названия", "Untitled");
            void this.plugin.saveSettings();
          }))
        .addColorPicker((picker) => picker
          .setValue(status.color)
          .onChange((value) => {
            status.color = value;
            marker.style.backgroundColor = value;
            void this.plugin.saveSettings();
          }))
        .addButton((button) => button
          .setIcon("trash-2")
          .setTooltip(t("Удалить статус", "Delete status"))
          .setDestructive()
          .onClick(() => {
            this.plugin.settings.statuses = this.plugin.settings.statuses.filter(
              (item) => item.id !== status.id
            );
            Object.keys(this.plugin.settings.dayStatuses).forEach((date) => {
              this.plugin.settings.dayStatuses[date] = this.plugin.settings.dayStatuses[date]
                .filter((id) => id !== status.id);
              if (this.plugin.settings.dayStatuses[date].length === 0) {
                delete this.plugin.settings.dayStatuses[date];
              }
            });
            void this.saveAndRefresh();
          }));
      const marker = row.nameEl.createSpan({ cls: "oxill-calendar-status-marker" });
      marker.style.backgroundColor = status.color;
      marker.style.borderWidth = this.plugin.settings.statusOutlineEnabled ? "1px" : "0";
    });
    new Setting(statusesGroup)
      .setName(t("Новый статус", "New status"))
      .addButton((button) => button
        .setCta()
        .setButtonText(t("Добавить", "Add"))
        .onClick(() => {
          this.plugin.settings.statuses.push(createStatus(t("Новый статус", "New status")));
          void this.saveAndRefresh();
        }));
    new Setting(statusesGroup)
      .setName(t("Массовые действия", "Bulk actions"))
      .setDesc(t("Назначить статус по датам или очистить назначения.", "Assign a status by date or clear assignments."))
      .addButton((button) => button
        .setButtonText(t("Назначить период", "Assign period"))
        .setDisabled(this.plugin.settings.statuses.length === 0)
        .onClick(() => new StatusPeriodModal(this.plugin).open()))
      .addButton((button) => button
        .setButtonText(t("Удалить назначения", "Remove assignments"))
        .setDestructive()
        .onClick(() => new ClearStatusesModal(this.plugin).open()));

    this.renderScheduleSection();

    ["interface", "notes", "connectors", "schedules", "statuses", "work-timer"].forEach((key) => {
      const section = this.rootEl.querySelector<HTMLElement>(
        `.oxill-calendar-settings-section[data-section-key="${key}"]`
      );
      if (section) this.rootEl.appendChild(section);
    });

    this.renderAuthorCard();
  }

  refreshPreservingScroll(): void {
    const scrollableElements: Array<{ element: HTMLElement; scrollTop: number }> = [];
    let element: HTMLElement | null = this.rootEl;
    while (element) {
      if (element.scrollHeight > element.clientHeight) {
        scrollableElements.push({ element, scrollTop: element.scrollTop });
      }
      element = element.parentElement;
    }

    this.update();
    window.requestAnimationFrame(() => {
      scrollableElements.forEach(({ element: scrollable, scrollTop }) => {
        scrollable.scrollTop = scrollTop;
      });
    });
  }

  private async saveAndRefresh(): Promise<void> {
    await this.plugin.saveSettings();
    this.refreshPreservingScroll();
  }

  private async createBaseWorkReportTemplate(): Promise<string | null> {
    const path = normalizePath(t("Шаблон рабочих периодов.md", "Work period template.md"));
    const existing = this.app.vault.getAbstractFileByPath(path);
    const legacyTemplate = "- {{start}}–{{end}} · {{duration}} — {{description}}";
    const basicTemplate = t(
      "- {{start}}–{{end}} · {{duration}} — {{description}}\n  - Работа: {{workDuration}}\n  - Пауза: {{pauseDuration}}\n",
      "- {{start}}–{{end}} · {{duration}} — {{description}}\n  - Work: {{workDuration}}\n  - Pause: {{pauseDuration}}\n"
    );

    if (existing && !(existing instanceof TFile)) {
      new Notice(t(`Не удалось создать шаблон: «${path}» уже занято папкой`, `Could not create the template: “${path}” is already used by a folder`));
      return null;
    }

    try {
      if (!existing) {
        await this.app.vault.create(path, basicTemplate);
        new Notice(t("Базовый шаблон создан в корне хранилища", "A basic template was created in the vault root"));
      } else {
        const currentTemplate = await this.app.vault.cachedRead(existing);
        if (currentTemplate.trim() === legacyTemplate) {
          await this.app.vault.modify(existing, basicTemplate);
          new Notice(t("Базовый шаблон обновлён и выбран", "The basic template was updated and selected"));
        } else {
          new Notice(t("Базовый шаблон уже существует и выбран", "The basic template already exists and was selected"));
        }
      }

      this.plugin.settings.workPeriodReportTemplateFile = path;
      await this.plugin.saveSettings();
      return path;
    } catch (error) {
      console.error("Oxill Calendar: failed to create the work-period template", error);
      new Notice(t("Не удалось создать базовый шаблон", "Could not create the basic template"));
      return null;
    }
  }

  private async createBaseUntimedReportTemplate(): Promise<string | null> {
    const path = normalizePath(t("Шаблон периода без таймера.md", "Untimed work period template.md"));
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing && !(existing instanceof TFile)) {
      new Notice(t(`Не удалось создать шаблон: «${path}» уже занято папкой`, `Could not create the template: “${path}” is already used by a folder`));
      return null;
    }
    try {
      if (!existing) {
        await this.app.vault.create(path, "- {{description}}\n");
        new Notice(t("Базовый шаблон без таймера создан в корне хранилища", "A basic untimed template was created in the vault root"));
      } else {
        new Notice(t("Шаблон без таймера уже существует и выбран", "The untimed template already exists and was selected"));
      }
      this.plugin.settings.untimedWorkPeriodReportTemplateFile = path;
      await this.plugin.saveSettings();
      return path;
    } catch (error) {
      console.error("Oxill Calendar: failed to create the untimed work-period template", error);
      new Notice(t("Не удалось создать шаблон без таймера", "Could not create the untimed template"));
      return null;
    }
  }

  private renderConnectorSection(): void {
    const section = this.createSection(
      "connectors",
      t("Коннекторы", "Connectors"),
      t("Связь календаря с внешними системами заметок.", "Connections to external note systems."),
      this.plugin.settings.dailyNotesConnectorEnabled ? t("1 включён", "1 enabled") : t("Выключено", "Disabled")
    );
    const group = section.createDiv({
      cls: "oxill-calendar-settings-group oxill-calendar-connectors-group"
    });
    let connectorSettings: HTMLElement;
    new Setting(group)
      .setName(t("Ежедневные заметки", "Daily notes"))
      .setDesc(t(
        "Показывать существующие ежедневные заметки в календаре.",
        "Show existing daily notes in the calendar."
      ))
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.dailyNotesConnectorEnabled)
        .onChange((value) => {
          this.plugin.settings.dailyNotesConnectorEnabled = value;
          connectorSettings.hidden = !value;
          void this.plugin.saveSettings();
        }));
    connectorSettings = group.createDiv({ cls: "oxill-calendar-connector-settings" });
    connectorSettings.hidden = !this.plugin.settings.dailyNotesConnectorEnabled;
    connectorSettings.createDiv({
      cls: "oxill-calendar-connector-warning",
      text: t(
        "Дата должна быть указана в имени файла YYYY-MM-DD или в свойстве заметки.",
        "The date must be present in the YYYY-MM-DD filename or in a note property."
      )
    });
    new Setting(connectorSettings)
      .setName(t("Папка ежедневных заметок", "Daily notes folder"))
      .setDesc(t("Поиск выполняется в этой папке и её подпапках.", "This folder and its subfolders are scanned."))
      .addText((text) => {
        text
          .setPlaceholder(t("Выберите папку…", "Choose a folder…"))
          .setValue(this.plugin.settings.dailyNotesConnectorFolder)
          .onChange((value) => {
            this.plugin.settings.dailyNotesConnectorFolder = value.trim();
            void this.plugin.saveSettings();
          });
        new FolderSuggest(this.app, text.inputEl, (path) => {
          this.plugin.settings.dailyNotesConnectorFolder = path;
          void this.plugin.saveSettings();
        });
      });
    new Setting(connectorSettings)
      .setName(t("Свойство даты", "Date property"))
      .setDesc(t("Например: date. Значение должно иметь вид YYYY-MM-DD.", "For example: date. The value must use YYYY-MM-DD."))
      .addText((text) => text
        .setPlaceholder("date")
        .setValue(this.plugin.settings.dailyNotesConnectorProperty)
        .onChange((value) => {
          this.plugin.settings.dailyNotesConnectorProperty = value.trim() || "date";
          void this.plugin.saveSettings();
        }));
  }

  private renderScheduleSection(): void {
    const active = this.plugin.settings.schedules.filter((item) => !item.archivedAt);
    const section = this.createSection(
      "schedules",
      t("Графики", "Schedules"),
      t("До четырёх независимых циклических графиков.", "Up to four independent recurring schedules."),
      t(`${active.length} из 4`, `${active.length} of 4`)
    );
    const group = section.createDiv({
      cls: "oxill-calendar-settings-group oxill-calendar-schedules-group"
    });

    const scheduleAppearance = new Setting(group)
      .setName(t("Отображение", "Appearance"))
      .setDesc(t("Цвет периода обводкой или заливкой дня.", "Show period color as a day outline or fill."));
    scheduleAppearance.controlEl.addClass("oxill-calendar-visual-control");
    const schedulePreview = scheduleAppearance.controlEl.createDiv({ cls: "oxill-calendar-day-preview is-schedule" });
    schedulePreview.createSpan({ text: "14" });
    const previewColors = active[0]?.periods.slice(0, 2).map((period) => period.color)
      ?? ["#A8C7FA", "#F4B8C4"];
    const updateSchedulePreview = () => {
      schedulePreview.dataset.mode = this.plugin.settings.scheduleDisplayMode;
      schedulePreview.setCssProps({
        "--oxill-preview-color": previewColors[0] ?? "#A8C7FA",
        "--oxill-preview-color-secondary": previewColors[1] ?? previewColors[0] ?? "#A8C7FA"
      });
    };
    this.createSegmentedControl(
      scheduleAppearance.controlEl,
      [
        { value: "outline", label: t("Обводка", "Outline") },
        { value: "fill", label: t("Заливка", "Fill") }
      ],
      this.plugin.settings.scheduleDisplayMode,
      (value) => {
        this.plugin.settings.scheduleDisplayMode = value === "fill" ? "fill" : "outline";
        updateSchedulePreview();
        void this.plugin.saveSettings();
      }
    );
    updateSchedulePreview();

    if (active.length === 0) {
      group.createDiv({ cls: "oxill-calendar-empty-state", text: t("Активного графика пока нет.", "There are no active schedules yet.") });
    }
    active.forEach((schedule) => {
      const periodNames = schedule.periods.map((period) => period.name).join(" → ");
      const row = new Setting(group)
        .setName(schedule.name)
        .setDesc(t(`С ${schedule.startDate} · ${periodNames}`, `From ${schedule.startDate} · ${periodNames}`))
        .addButton((button) => button.setButtonText(t("Изменить", "Edit")).onClick(() => {
          new ScheduleEditorModal(this.plugin, schedule, false).open();
        }))
        .addButton((button) => button.setDestructive().setButtonText(t("Архивировать", "Archive")).onClick(() => {
          schedule.archivedAt = moment().format("YYYY-MM-DD");
          void this.saveAndRefresh();
        }));
      const swatches = row.nameEl.createSpan({ cls: "oxill-calendar-schedule-swatches" });
      schedule.periods.forEach((period) => {
        const swatch = swatches.createSpan({ cls: "oxill-calendar-swatch" });
        swatch.style.backgroundColor = period.color;
      });
    });

    new Setting(group)
      .setName(t("Добавить график", "Add schedule"))
      .setDesc(active.length >= 4 ? t("Достигнут лимит активных графиков.", "The active schedule limit has been reached.") : t("Создать новый независимый цикл.", "Create a new independent cycle."))
      .addButton((button) => button
        .setCta()
        .setButtonText(t("Создать", "Create"))
        .setDisabled(active.length >= 4)
        .onClick(() => {
          if (active.length >= 4) return;
          new ScheduleEditorModal(
            this.plugin,
            createSchedule(
              moment().format("YYYY-MM-DD"),
              t("Новый график", "New schedule"),
              t("Новый период", "New period")
            ),
            true
          ).open();
        }));

    const archived = this.plugin.settings.schedules.filter((item) => item.archivedAt);
    if (archived.length > 0) {
      const archive = group.createEl("details", { cls: "oxill-calendar-inline-archive" });
      const summary = archive.createEl("summary");
      summary.createSpan({ text: t("Архив графиков", "Schedule archive") });
      summary.createSpan({ cls: "oxill-calendar-inline-count", text: String(archived.length) });
      const archiveBody = archive.createDiv({ cls: "oxill-calendar-inline-archive-body" });
      archived.forEach((schedule) => {
        new Setting(archiveBody)
          .setName(schedule.name)
          .setDesc(`${schedule.startDate} — ${schedule.archivedAt}`)
          .addButton((button) => button.setButtonText(t("Изменить", "Edit")).onClick(() => {
            new ScheduleEditorModal(this.plugin, schedule, false).open();
          }))
          .addButton((button) => button.setButtonText(t("Восстановить", "Restore")).onClick(() => {
            if (this.plugin.settings.schedules.filter((item) => !item.archivedAt).length >= 4) {
              new Notice(t("Можно использовать не более четырёх активных графиков", "You can use no more than four active schedules"));
              return;
            }
            schedule.archivedAt = null;
            void this.saveAndRefresh();
          }))
          .addButton((button) => button.setDestructive().setButtonText(t("Удалить", "Delete")).onClick(() => {
            this.plugin.settings.schedules = this.plugin.settings.schedules.filter(
              (item) => item.id !== schedule.id
            );
            void this.saveAndRefresh();
          }));
      });
    }
  }

  private renderAuthorCard(): void {
    const card = this.rootEl.createDiv({ cls: "oxill-calendar-author-card" });
    const top = card.createDiv({ cls: "oxill-calendar-author-top" });
    top.createEl("img", {
      cls: "oxill-calendar-author-avatar",
      attr: { src: authorAvatar, alt: "oxill" }
    });
    const copy = top.createDiv({ cls: "oxill-calendar-author-copy" });
    copy.createDiv({ cls: "oxill-calendar-author-title", text: t("Нравится плагин?", "Like the plugin?") });
    copy.createEl("p", { text: t("Поддержите проект или подпишитесь", "Follow the project and its updates") });

    const links = card.createDiv({ cls: "oxill-calendar-social-links" });
    this.addSocialButton(links, "telegram", "Telegram", "https://t.me/oxilldat",
      "M21.7 3.4 18.5 19c-.2 1.1-.9 1.4-1.8.9l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.4-5 9-8.1c.4-.4-.1-.6-.6-.2L6.1 12.8 1.3 11.3c-1-.3-1-1 .2-1.5L20.3 2.6c.9-.3 1.7.2 1.4.8Z");
    this.addSocialButton(links, "boosty", "Boosty", "https://boosty.to/oxilldat",
      "m13.1 2-3.8 7.4 2.5.1-3.7 6.7 3.4.1L9.7 22c5.5-1.8 9-5.2 9-9.2 0-2.8-1.8-4.8-4.5-5.5L16.6 2h-3.5Zm-.8 17.1 1.2-4.4-2.6-.1 3.4-6.2c1.6.5 2.6 1.8 2.6 3.7 0 2.7-1.7 5-4.6 7Z");
    this.addSocialButton(links, "youtube", "YouTube", "https://www.youtube.com/@oxilldat",
      "M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4L15.8 12l-6.2 3.6Z");

    const source = this.rootEl.createDiv({ cls: "oxill-calendar-author-source" });
    source.createSpan({
      text: `${t("Этот плагин сделан на основе плагина", "This plugin is based on")} `
    });
    source.createEl("a", {
      text: "Calendar",
      attr: {
        href: "https://github.com/liamcain/obsidian-calendar-plugin",
        target: "_blank",
        rel: "noopener noreferrer"
      }
    });
  }

  private addSocialButton(
    parent: HTMLElement,
    brand: string,
    label: string,
    url: string,
    pathData: string
  ): void {
    const link = parent.createEl("a", {
      cls: `oxill-calendar-social-button is-${brand}`,
      attr: {
        href: url,
        target: "_blank",
        rel: "noopener noreferrer",
        "aria-label": label,
        title: label
      }
    });
    const svg = createSvg("svg", { attr: { viewBox: "0 0 24 24", "aria-hidden": "true" } });
    svg.appendChild(createSvg("path", { attr: { d: pathData } }));
    link.appendChild(svg);
  }

  private renderNoteSettings(parent: HTMLElement, kind: NoteKind, label: string): void {
    const config: PeriodicNoteSettings = this.plugin.settings[kind];
    const details = parent.createEl("details", {
      cls: "oxill-calendar-settings-group oxill-calendar-note-settings"
    });
    const summary = details.createEl("summary");
    summary.createSpan({ cls: "oxill-calendar-note-chevron", text: "›" });
    summary.createSpan({ cls: "oxill-calendar-note-title", text: label });
    const summaryMeta = kind === "daily" && this.plugin.settings.dailyWeekdayTemplatesEnabled
      ? t("Шаблоны по дням", "Weekday templates")
      : config.template ? config.template.split("/").pop() : t("Без шаблона", "No template");
    summary.createSpan({ cls: "oxill-calendar-note-meta", text: summaryMeta });
    const body = details.createDiv({ cls: "oxill-calendar-note-settings-body" });

    new Setting(body).setName(t("Папка", "Folder")).setDesc(t("Куда сохранять новые заметки.", "Where new notes are saved.")).addText((text) => {
      text.setPlaceholder(t("Начните вводить путь…", "Start typing a path…")).setValue(config.folder).onChange((value) => {
        config.folder = value.trim();
        void this.plugin.saveSettings();
      });
      new FolderSuggest(this.app, text.inputEl, (path) => {
        config.folder = path;
        void this.plugin.saveSettings();
      });
    });
    new Setting(body)
      .setName(t("Формат имени файла", "Filename format"))
      .setDesc(kind === "weekly" ? t(
          `Год-неделя: ${noteFilenameFormat(kind)}. Пример: 2026-W48.`,
          `Year-week: ${noteFilenameFormat(kind)}. Example: 2026-W48.`
        )
        : kind === "monthly" ? t(
          `Год-месяц: ${noteFilenameFormat(kind)}. Пример: 2026-11.`,
          `Year-month: ${noteFilenameFormat(kind)}. Example: 2026-11.`
        ) : t(
          `Год-месяц-день: ${noteFilenameFormat(kind)}. Пример: 2026-11-23.`,
          `Year-month-day: ${noteFilenameFormat(kind)}. Example: 2026-11-23.`
        ));
    new Setting(body).setName(kind === "daily" ? t("Шаблон по умолчанию", "Default template") : t("Шаблон", "Template")).setDesc(t("Путь к Markdown-файлу. Оставьте поле пустым, чтобы не применять шаблон.", "Path to a Markdown file. Leave empty to use no template.")).addText((text) => {
      text.setPlaceholder(t("Начните вводить имя файла…", "Start typing a filename…")).setValue(config.template).onChange((value) => {
        config.template = value.trim();
        void this.plugin.saveSettings();
      });
      new MarkdownFileSuggest(this.app, text.inputEl, (path) => {
        config.template = path;
        void this.plugin.saveSettings();
      });
    });
    if (kind === "daily") {
      let weekdayTemplates: HTMLElement;
      new Setting(body)
        .setName(t("Отдельные шаблоны по дням недели", "Separate templates by weekday"))
        .setDesc(t("Пустое поле использует шаблон по умолчанию.", "An empty field uses the default template."))
        .addToggle((toggle) => toggle
          .setValue(this.plugin.settings.dailyWeekdayTemplatesEnabled)
          .onChange((value) => {
            this.plugin.settings.dailyWeekdayTemplatesEnabled = value;
            weekdayTemplates.hidden = !value;
            void this.plugin.saveSettings();
          }));
      weekdayTemplates = body.createDiv({ cls: "oxill-calendar-weekday-templates" });
      weekdayTemplates.hidden = !this.plugin.settings.dailyWeekdayTemplatesEnabled;
      weekdays().forEach((weekday, index) => {
        const key = String(index + 1);
        new Setting(weekdayTemplates).setName(weekday).addText((text) => {
          text
            .setPlaceholder(t("Шаблон по умолчанию", "Default template"))
            .setValue(this.plugin.settings.dailyWeekdayTemplates[key] ?? "")
            .onChange((value) => {
              const path = value.trim();
              if (path) this.plugin.settings.dailyWeekdayTemplates[key] = path;
              else delete this.plugin.settings.dailyWeekdayTemplates[key];
              void this.plugin.saveSettings();
            });
          new MarkdownFileSuggest(this.app, text.inputEl, (path) => {
            this.plugin.settings.dailyWeekdayTemplates[key] = path;
            void this.plugin.saveSettings();
          });
        });
      });
    }
  }

  private renderIndicatorSettings(parent: HTMLElement): void {
    let indicatorBorderSetting: Setting;
    const styleSetting = new Setting(parent)
      .setName(t("Индикатор заметки", "Note indicator"))
      .setDesc(t("Как отмечать дни с существующей заметкой.", "How days with an existing note are marked."));
    styleSetting.controlEl.addClass("oxill-calendar-visual-control");
    const preview = styleSetting.controlEl.createDiv({ cls: "oxill-calendar-day-preview" });
    preview.createSpan({ text: "14" });
    const updatePreview = () => {
      preview.dataset.indicator = this.plugin.settings.noteIndicatorStyle;
      preview.setCssProps({
        "--oxill-preview-color": this.plugin.settings.noteIndicatorColor,
        "--oxill-preview-border-width": `${this.plugin.settings.noteIndicatorBorderWidth}px`
      });
    };
    this.createSegmentedControl(
      styleSetting.controlEl,
      [
        { value: "corner", label: t("Уголок", "Corner") },
        { value: "line", label: t("Сверху", "Above") },
        { value: "underline", label: t("Снизу", "Below") }
      ],
      this.plugin.settings.noteIndicatorStyle,
      (value) => {
        this.plugin.settings.noteIndicatorStyle = value === "line" || value === "underline"
          ? value
          : "corner";
        indicatorBorderSetting.settingEl.hidden = this.plugin.settings.noteIndicatorStyle !== "corner";
        updatePreview();
        void this.plugin.saveSettings();
      }
    );
    const colorSetting = new Setting(parent)
      .setName(t("Цвет индикатора", "Indicator color"))
      .setDesc(t("Используется уголком и линиями.", "Used by the corner and line indicators."))
      .addColorPicker((picker) => picker
        .setValue(this.plugin.settings.noteIndicatorColor)
        .onChange((value) => {
          this.plugin.settings.noteIndicatorColor = value;
          updatePreview();
          void this.plugin.saveSettings();
        }));
    colorSetting.settingEl.addClass("oxill-calendar-compact-setting");
    indicatorBorderSetting = new Setting(parent)
      .setName(t("Обводка уголка", "Corner outline"))
      .setDesc(t("Толщина внутренней чёрной обводки.", "Width of the inner black outline."))
      .addSlider((slider) => slider
        .setLimits(0.5, 1.5, 0.1)
        .setValue(this.plugin.settings.noteIndicatorBorderWidth)
        .onChange((value) => {
          this.plugin.settings.noteIndicatorBorderWidth = value;
          updatePreview();
          void this.plugin.saveSettings();
        }));
    indicatorBorderSetting.settingEl.hidden = this.plugin.settings.noteIndicatorStyle !== "corner";
    updatePreview();
  }

  private createSection(
    key: string,
    name: string,
    description: string,
    meta: string
  ): HTMLElement {
    const details = this.rootEl.createEl("details", {
      cls: "oxill-calendar-settings-section"
    });
    details.dataset.sectionKey = key;
    details.open = this.openSections.has(key);
    const summary = details.createEl("summary", { cls: "oxill-calendar-settings-section-summary" });
    summary.title = description;
    summary.createSpan({ cls: "oxill-calendar-settings-section-chevron", text: "›" });
    const text = summary.createDiv({ cls: "oxill-calendar-settings-section-text" });
    text.createDiv({ cls: "oxill-calendar-settings-section-title", text: name });
    text.createDiv({ cls: "oxill-calendar-settings-section-description", text: description });
    summary.createSpan({ cls: "oxill-calendar-settings-section-meta", text: meta });
    details.addEventListener("toggle", () => {
      if (details.open) this.openSections.add(key);
      else this.openSections.delete(key);
    });
    return details.createDiv({ cls: "oxill-calendar-settings-section-body" });
  }
}
