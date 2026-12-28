import { Notice, Plugin, TFile, type WorkspaceLeaf } from "obsidian";

import { invalidateConnectedDailyNotes, openPeriodicNote } from "./notes";
import { moment } from "./moment";
import { setInterfaceLanguage, t } from "./i18n";
import { OxillCalendarSettingTab } from "./settings";
import {
  createId,
  DEFAULT_SETTINGS,
  type CalendarSchedule,
  type OxillCalendarSettings,
  type PeriodicNoteSettings,
  type WorkPeriod
} from "./types";
import { CALENDAR_VIEW_TYPE, CalendarView } from "./view";
import { WorkTimerManager } from "./work-timer";
import { WORK_PERIOD_VIEW_TYPE, WorkPeriodView } from "./work-period-view";
import { StatusCalloutController } from "./status-callout";

type LegacySettings = Omit<Partial<OxillCalendarSettings>, "schedules"> & {
  schedules?: LegacySchedule[];
  shouldConfirmBeforeCreate?: boolean;
  weeklyNoteFormat?: string;
  weeklyNoteFolder?: string;
  weeklyNoteTemplate?: string;
  activeWorkPeriod?: unknown;
};

function mergeNoteSettings(
  defaults: PeriodicNoteSettings,
  value?: Partial<PeriodicNoteSettings>
): PeriodicNoteSettings {
  return {
    folder: typeof value?.folder === "string" ? value.folder : defaults.folder,
    template: typeof value?.template === "string" ? value.template : defaults.template
  };
}

type LegacyPeriod = {
  id: string;
  name: string;
  dayHours?: Record<string, number>;
  color?: string;
  workDays?: number[];
  workHours?: number;
  workColor?: string;
  projectHours?: Record<string, number>;
  projectColor?: string;
};

type LegacySchedule = Omit<CalendarSchedule, "periods"> & {
  kind?: "work" | "project";
  periods: LegacyPeriod[];
};

function migrateDefaultColor(color: string): string {
  if (color.toLowerCase() === "#4f7cff") return "#A8C7FA";
  if (color.toLowerCase() === "#f28c45") return "#F6C7A9";
  return color;
}

function convertPeriods(
  schedule: LegacySchedule,
  source: "work" | "project",
  preserveId = Boolean(schedule.kind)
): CalendarSchedule {
  return {
    id: preserveId ? schedule.id : createId(`schedule-${source}`),
    name: schedule.name,
    startDate: schedule.startDate,
    archivedAt: schedule.archivedAt,
    periods: schedule.periods.map((period) => {
      if (period.dayHours && period.color) {
        return {
          id: period.id,
          name: period.name,
          dayHours: period.dayHours,
          color: migrateDefaultColor(period.color)
        };
      }
      if (source === "project") {
        return {
          id: period.id,
          name: period.name,
          dayHours: period.projectHours ?? {},
          color: period.projectColor ?? "#F6C7A9"
        };
      }
      const hours = Math.max(0, Number(period.workHours) || 0);
      return {
        id: period.id,
        name: period.name,
        dayHours: Object.fromEntries((period.workDays ?? []).map((day) => [String(day), hours])),
        color: period.workColor ?? "#A8C7FA"
      };
    })
  };
}

function migrateSchedules(schedules: LegacySchedule[]): CalendarSchedule[] {
  return schedules.flatMap((schedule) => {
    if (schedule.periods.every((period) => period.dayHours && period.color)) {
      return [convertPeriods(schedule, "work", true)];
    }
    if (schedule.kind) return [convertPeriods(schedule, schedule.kind)];
    return [convertPeriods(schedule, "work"), convertPeriods(schedule, "project")];
  });
}

function migrateWorkPeriod(value: unknown): WorkPeriod | null {
  if (!value || typeof value !== "object") return null;
  const period = value as Partial<WorkPeriod>;
  if (typeof period.startedAt !== "string") return null;
  return {
    id: typeof period.id === "string" ? period.id : createId("work-period"),
    startedAt: period.startedAt,
    endedAt: typeof period.endedAt === "string" ? period.endedAt : null,
    runningSince: typeof period.runningSince === "string" ? period.runningSince : null,
    checkpointAt: typeof period.checkpointAt === "string" ? period.checkpointAt : undefined,
    elapsedMs: typeof period.elapsedMs === "number" && Number.isFinite(period.elapsedMs)
      ? Math.max(0, period.elapsedMs)
      : 0,
    pausedMs: typeof period.pausedMs === "number" && Number.isFinite(period.pausedMs)
      ? Math.max(0, period.pausedMs)
      : 0,
    pausedSince: typeof period.pausedSince === "string"
      ? period.pausedSince
      : period.runningSince || period.endedAt
        ? null
        : moment().toISOString(),
    untimed: period.untimed === true,
    description: typeof period.description === "string" ? period.description : ""
  };
}

export default class OxillCalendarPlugin extends Plugin {
  settings: OxillCalendarSettings = structuredClone(DEFAULT_SETTINGS);
  settingTab!: OxillCalendarSettingTab;
  workTimer!: WorkTimerManager;
  statusCallouts!: StatusCalloutController;
  private saveQueue: Promise<void> = Promise.resolve();

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerView(
      CALENDAR_VIEW_TYPE,
      (leaf: WorkspaceLeaf) => new CalendarView(leaf, this)
    );
    this.registerView(
      WORK_PERIOD_VIEW_TYPE,
      (leaf: WorkspaceLeaf) => new WorkPeriodView(leaf, this)
    );

    this.workTimer = new WorkTimerManager(this);
    await this.workTimer.restorePaused();
    this.statusCallouts = new StatusCalloutController(this);
    this.register(() => this.statusCallouts.destroy());
    this.registerMarkdownPostProcessor((element, context) => {
      const source = this.app.vault.getAbstractFileByPath(context.sourcePath);
      if (source instanceof TFile) this.statusCallouts.renderElement(element, source);
    });
    this.registerEvent(this.app.workspace.on("file-open", () => this.statusCallouts.scheduleRefresh()));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.statusCallouts.scheduleRefresh()));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.statusCallouts.scheduleRefresh()));
    this.registerEvent(this.app.workspace.on("editor-change", () => this.statusCallouts.scheduleRefresh()));
    this.statusCallouts.scheduleRefresh();
    const invalidateNotes = () => {
      invalidateConnectedDailyNotes(this.app);
      this.app.workspace.getLeavesOfType(CALENDAR_VIEW_TYPE).forEach((leaf) => {
        if (leaf.view instanceof CalendarView) leaf.view.refresh();
      });
      this.statusCallouts.scheduleRefresh();
    };
    this.registerEvent(this.app.vault.on("create", invalidateNotes));
    this.registerEvent(this.app.vault.on("delete", invalidateNotes));
    this.registerEvent(this.app.vault.on("rename", invalidateNotes));
    this.registerEvent(this.app.metadataCache.on("changed", invalidateNotes));
    this.registerEvent(this.app.metadataCache.on("resolved", invalidateNotes));
    this.register(() => invalidateConnectedDailyNotes(this.app));

    this.addRibbonIcon("calendar-days", t("Открыть Oxill Calendar", "Open Oxill Calendar"), () => {
      void this.activateView();
    });
    this.addRibbonIcon("timer", t("Рабочие периоды", "Work periods"), () => {
      void this.openWorkPeriodsView();
    });

    this.addCommand({
      id: "open-calendar-view",
      name: t("Открыть календарь", "Open calendar"),
      callback: () => void this.activateView()
    });
    this.addCommand({
      id: "open-daily-note",
      name: t("Открыть дневную заметку", "Open daily note"),
      callback: () => void openPeriodicNote(this.app, this.settings, "daily", moment(), false)
    });
    this.addCommand({
      id: "open-weekly-note",
      name: t("Открыть недельную заметку", "Open weekly note"),
      callback: () => void openPeriodicNote(this.app, this.settings, "weekly", moment(), false)
    });
    this.addCommand({
      id: "open-monthly-note",
      name: t("Открыть месячную заметку", "Open monthly note"),
      callback: () => void openPeriodicNote(this.app, this.settings, "monthly", moment(), false)
    });
    this.addCommand({
      id: "reveal-active-note",
      name: t("Показать активную заметку в календаре", "Reveal active note in calendar"),
      callback: () => {
        const view = this.getCalendarView();
        if (!view) {
          new Notice(t("Сначала откройте Oxill Calendar", "Open Oxill Calendar first"));
          return;
        }
        view.revealActiveNote();
      }
    });
    this.addCommand({
      id: "toggle-work-timer",
      name: t("Запустить рабочий период", "Start work period"),
      callback: () => {
        void this.workTimer.start();
      }
    });
    this.addCommand({
      id: "pause-work-timer",
      name: t("Открыть управление рабочими периодами", "Open work-period controls"),
      callback: () => void this.openWorkPeriodsView()
    });
    this.addCommand({
      id: "open-work-periods",
      name: t("Открыть рабочие периоды", "Open work periods"),
      callback: () => void this.openWorkPeriodsView()
    });

    this.settingTab = new OxillCalendarSettingTab(this.app, this);
    this.addSettingTab(this.settingTab);

  }

  async loadSettings(): Promise<void> {
    const raw = (await this.loadData()) as LegacySettings | null;
    const legacyWeekly: Partial<PeriodicNoteSettings> = {
      folder: raw?.weeklyNoteFolder,
      template: raw?.weeklyNoteTemplate
    };
    Object.keys(legacyWeekly).forEach((key) => {
      if (legacyWeekly[key as keyof PeriodicNoteSettings] === undefined) {
        delete legacyWeekly[key as keyof PeriodicNoteSettings];
      }
    });

    this.settings = {
      language: raw?.language === "en" ? "en" : "ru",
      confirmBeforeCreate:
        raw?.confirmBeforeCreate ?? raw?.shouldConfirmBeforeCreate ?? DEFAULT_SETTINGS.confirmBeforeCreate,
      calendarNumberColorLight: typeof raw?.calendarNumberColorLight === "string"
        ? raw.calendarNumberColorLight
        : DEFAULT_SETTINGS.calendarNumberColorLight,
      calendarNumberColorDark: typeof raw?.calendarNumberColorDark === "string"
        ? raw.calendarNumberColorDark
        : DEFAULT_SETTINGS.calendarNumberColorDark,
      weekStartsOn: raw?.weekStartsOn === "sunday" ? "sunday" : "monday",
      showOnlyCurrentMonth: raw?.showOnlyCurrentMonth === true,
      scheduleDisplayMode: raw?.scheduleDisplayMode === "fill" ? "fill" : "outline",
      statusOutlineEnabled: raw?.statusOutlineEnabled !== false,
      statusesInDailyNotesEnabled: raw?.statusesInDailyNotesEnabled === true,
      dailyWeekdayTemplatesEnabled: raw?.dailyWeekdayTemplatesEnabled === true,
      dailyWeekdayTemplates: raw?.dailyWeekdayTemplates && typeof raw.dailyWeekdayTemplates === "object"
        ? Object.fromEntries(Object.entries(raw.dailyWeekdayTemplates)
          .filter(([weekday, path]) => /^[1-7]$/.test(weekday) && typeof path === "string"))
        : {},
      workTimerEnabled: raw?.workTimerEnabled === true,
      workPeriodReportTemplateFile: typeof raw?.workPeriodReportTemplateFile === "string"
        ? raw.workPeriodReportTemplateFile
        : DEFAULT_SETTINGS.workPeriodReportTemplateFile,
      untimedWorkPeriodReportTemplateFile: typeof raw?.untimedWorkPeriodReportTemplateFile === "string"
        ? raw.untimedWorkPeriodReportTemplateFile
        : DEFAULT_SETTINGS.untimedWorkPeriodReportTemplateFile,
      workPeriodReportTemplate: typeof raw?.workPeriodReportTemplate === "string"
        && raw.workPeriodReportTemplate !== "- {{start}}–{{end}} · {{duration}} — {{description}}"
        ? raw.workPeriodReportTemplate
        : DEFAULT_SETTINGS.workPeriodReportTemplate,
      activeWorkPeriods: Array.isArray(raw?.activeWorkPeriods)
        ? raw.activeWorkPeriods
          .map((period) => migrateWorkPeriod(period))
          .filter((period): period is WorkPeriod => period !== null)
          .slice(0, 2)
        : [migrateWorkPeriod(raw?.activeWorkPeriod)]
          .filter((period): period is WorkPeriod => period !== null),
      pendingWorkPeriods: Array.isArray(raw?.pendingWorkPeriods)
        ? raw.pendingWorkPeriods
          .map((period) => migrateWorkPeriod(period))
          .filter((period): period is WorkPeriod => period !== null)
        : [],
      noteIndicatorColor: typeof raw?.noteIndicatorColor === "string"
        ? raw.noteIndicatorColor
        : DEFAULT_SETTINGS.noteIndicatorColor,
      noteIndicatorBorderWidth: typeof raw?.noteIndicatorBorderWidth === "number"
        ? Math.min(1.5, Math.max(0.5, raw.noteIndicatorBorderWidth))
        : DEFAULT_SETTINGS.noteIndicatorBorderWidth,
      noteIndicatorStyle: raw?.noteIndicatorStyle === "underline" || raw?.noteIndicatorStyle === "line"
        ? raw.noteIndicatorStyle
        : "corner",
      dailyNotesConnectorEnabled: raw?.dailyNotesConnectorEnabled === true,
      dailyNotesConnectorFolder: typeof raw?.dailyNotesConnectorFolder === "string"
        ? raw.dailyNotesConnectorFolder
        : DEFAULT_SETTINGS.dailyNotesConnectorFolder,
      dailyNotesConnectorProperty: typeof raw?.dailyNotesConnectorProperty === "string"
        ? raw.dailyNotesConnectorProperty
        : DEFAULT_SETTINGS.dailyNotesConnectorProperty,
      daily: mergeNoteSettings(DEFAULT_SETTINGS.daily, raw?.daily),
      weekly: mergeNoteSettings(DEFAULT_SETTINGS.weekly, raw?.weekly || legacyWeekly),
      monthly: mergeNoteSettings(DEFAULT_SETTINGS.monthly, raw?.monthly),
      schedules: Array.isArray(raw?.schedules)
        ? migrateSchedules(raw.schedules)
        : [],
      statuses: Array.isArray(raw?.statuses)
        ? raw.statuses.map((status) => ({
          ...status,
          color: status.color === "#7c5cff" ? "#C8B6FF" : status.color
        }))
        : [],
      dayStatuses: raw?.dayStatuses && typeof raw.dayStatuses === "object"
        ? Object.fromEntries(Object.entries(raw.dayStatuses).map(([date, ids]) => [
          date,
          Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string").slice(0, 3) : []
        ]))
        : {},
      dayScheduleOverrides: raw?.dayScheduleOverrides && typeof raw.dayScheduleOverrides === "object"
        ? Object.fromEntries(Object.entries(raw.dayScheduleOverrides)
          .filter(([, overrides]) => overrides && typeof overrides === "object")
          .map(([date, overrides]) => [
            date,
            Object.fromEntries(Object.entries(overrides as Record<string, unknown>)
              .filter(([, periodId]) => periodId === null || typeof periodId === "string"))
          ])) as Record<string, Record<string, string | null>>
        : {}
    };
    setInterfaceLanguage(this.settings.language);
    if (JSON.stringify(raw) !== JSON.stringify(this.settings)) await this.saveData(this.settings);
  }

  async saveSettings(refreshViews = true): Promise<void> {
    const snapshot = structuredClone(this.settings);
    const save = this.saveQueue.then(() => this.saveData(snapshot));
    this.saveQueue = save.catch(() => {});
    await save;
    if (!refreshViews) return;
    this.app.workspace.getLeavesOfType(CALENDAR_VIEW_TYPE).forEach((leaf) => {
      if (leaf.view instanceof CalendarView) leaf.view.refresh();
    });
    this.statusCallouts?.scheduleRefresh();
  }

  private getCalendarView(): CalendarView | null {
    for (const leaf of this.app.workspace.getLeavesOfType(CALENDAR_VIEW_TYPE)) {
      if (leaf.view instanceof CalendarView) return leaf.view;
    }
    return null;
  }

  onunload(): void {
    this.workTimer?.checkpoint(true);
  }

  refreshWorkPeriodViews(): void {
    this.app.workspace.getLeavesOfType(WORK_PERIOD_VIEW_TYPE).forEach((leaf) => {
      if (leaf.view instanceof WorkPeriodView) leaf.view.refresh();
    });
  }

  async openWorkPeriodsView(): Promise<void> {
    let leaf: WorkspaceLeaf | null =
      this.app.workspace.getLeavesOfType(WORK_PERIOD_VIEW_TYPE)[0] ?? null;
    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(true);
      if (!leaf) return;
      await leaf.setViewState({ type: WORK_PERIOD_VIEW_TYPE, active: true });
    }
    await this.app.workspace.revealLeaf(leaf);
  }

  private async activateView(): Promise<void> {
    let leaf: WorkspaceLeaf | null =
      this.app.workspace.getLeavesOfType(CALENDAR_VIEW_TYPE)[0] ?? null;
    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false);
      if (!leaf) return;
      await leaf.setViewState({ type: CALENDAR_VIEW_TYPE, active: true });
    }
    await this.app.workspace.revealLeaf(leaf);
  }
}
