export interface NotifyPrefs {
  enabled: boolean;
  news: boolean;
  newsTime: string;
  newCards: boolean;
  newTime: string;
  newCount: number;
  review: boolean;
  reviewTime: string;
}

export interface AppSettings {
  dailyGoal: number;
  theme: "system" | "light" | "dark";
  retention: number;
  /** 表示する税務年分（null=現在） */
  fiscalYearView: number | null;
  studyCategories: string[];
  notify: NotifyPrefs;
}

export const DEFAULT_SETTINGS: AppSettings = {
  dailyGoal: 10,
  theme: "system",
  retention: 0.9,
  fiscalYearView: null,
  studyCategories: [],
  notify: { enabled: false, news: true, newsTime: "08:00", newCards: true, newTime: "12:30", newCount: 5, review: true, reviewTime: "19:00" },
};

export const GOAL_OPTIONS = [5, 10, 20, 30, 50] as const;
