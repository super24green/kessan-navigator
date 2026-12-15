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
  /** ふりがな：なし／同じ文章で最初の1回／毎回 */
  furigana: "off" | "first" | "all";
  /** 利用者が追加した読み（辞書にない言葉） */
  customReadings: { word: string; reading: string }[];
  notify: NotifyPrefs;
}

export const DEFAULT_SETTINGS: AppSettings = {
  dailyGoal: 10,
  theme: "system",
  retention: 0.9,
  fiscalYearView: null,
  studyCategories: [],
  furigana: "first",
  customReadings: [],
  notify: { enabled: false, news: true, newsTime: "08:00", newCards: true, newTime: "12:30", newCount: 5, review: true, reviewTime: "19:00" },
};

export const GOAL_OPTIONS = [5, 10, 20, 30, 50] as const;
