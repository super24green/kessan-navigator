"use client";
import { useMemo } from "react";
import { useApp } from "@/components/providers";
import { getAllCards, getAllLogs } from "@/lib/db/local";
import { computeStats, type Stats } from "@/lib/stats";
import { useLive } from "./useLive";

export function useLearningData() {
  const logs = useLive(getAllLogs, ["logs"]);
  const cards = useLive(getAllCards, ["cards"]);
  return { logs, cards };
}

/** 学習統計（記録や教材が変わると自動更新） */
export function useStats(): Stats | null {
  const { content } = useApp();
  const { logs, cards } = useLearningData();
  return useMemo(() => {
    if (!content || !logs || !cards) return null;
    return computeStats({ logs, cards, questions: content.questions, terms: content.terms });
  }, [content, logs, cards]);
}
