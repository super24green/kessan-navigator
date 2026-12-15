"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/providers";
import { QuestionView } from "@/components/question/question-view";
import type { AnswerOutcome } from "@/components/question/types";
import { Button, LinkButton, Loading, Notice, Pill, Ring } from "@/components/ui";
import { IconClose } from "@/components/icons";
import { LEVEL_LABEL, QUESTION_TYPE_LABEL, type CategoryId, type QuestionType } from "@/lib/content/types";
import { CATEGORY_MAP as CATS } from "@/lib/content/categories";
import { getActiveSession, getAllCards, getAllLogs, getDB, getDeviceId, recordReview, saveSession } from "@/lib/db/local";
import type { LearningSession } from "@/lib/db/schema";
import { planStudy, type StudyMode } from "@/lib/learning/plan";
import { previewIntervals, type CardState } from "@/lib/learning/scheduler";
import type { SessionItem } from "@/lib/learning/session";
import { uuid } from "@/lib/id";

const REASON_LABEL: Record<SessionItem["reason"], string> = { review: "復習", weak: "苦手", new: "新しい問題", stale: "久しぶり" };
const MAX_DURATION = 10 * 60 * 1000;

export function StudyRunner() {
  const params = useSearchParams();
  const router = useRouter();
  const { content, settings, settingsLoaded, scheduler } = useApp();
  const [session, setSession] = useState<LearningSession | null>(null);
  const [reasons, setReasons] = useState<Record<string, SessionItem["reason"]>>({});
  const [card, setCard] = useState<CardState | undefined>();
  const [empty, setEmpty] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(0);
  const busy = useRef(false);

  /** 目標達成後に「もう1セット」を選んだか（同じ画面のまま次のセットを作る） */
  const [extraSet, setExtraSet] = useState(0);
  const urlMode = (params.get("mode") ?? "auto") as StudyMode;
  const mode: StudyMode = extraSet && urlMode === "auto" ? "more" : urlMode;
  const category = params.get("cat") as CategoryId | null;
  const type = params.get("type") as QuestionType | null;
  const termId = params.get("term");
  const resume = params.get("resume") === "1";
  const modeKey = [mode, category, type, termId].filter(Boolean).join(":");
  const exam = mode === "exam" && category ? CATS[category]?.exam : undefined;
  const oneMore = () => {
    setEmpty(null);
    setReasons({});
    setSession(null);
    setExtraSet((n) => n + 1);
  };

  // セッションの準備（前回の続き or 新規作成）
  useEffect(() => {
    if (!content || !settingsLoaded || session) return;
    (async () => {
      const active = await getActiveSession();
      if (!extraSet && active && active.position < active.items.length && (resume || active.mode === modeKey)) {
        setSession(active);
        return;
      }
      if (active && active.status === "active") await saveSession({ ...active, status: "abandoned", endedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      const [cards, logs] = await Promise.all([getAllCards(), getAllLogs()]);
      const plan = planStudy(content.questions, cards, logs, {
        mode, category, type, termId, dailyGoal: settings.dailyGoal, studyCategories: settings.studyCategories as CategoryId[],
      });
      if (!plan.items.length) {
        setEmpty(
          mode === "auto"
            ? `今日の目標（${settings.dailyGoal}問）は達成済みです。追加で学習する場合は分野や形式を選んでください。`
            : mode === "weak"
              ? "苦手な問題はまだありません。学習を進めると、間違えた問題がここに集まります。"
              : mode === "review"
                ? "いま復習が必要な問題はありません。"
                : "出題できる問題がありません。",
        );
        return;
      }
      setReasons(Object.fromEntries(plan.items.map((i) => [i.questionId, i.reason])));
      const now = new Date().toISOString();
      const s: Omit<LearningSession, "synced"> = {
        id: uuid(), startedAt: now, endedAt: null, items: plan.items.map((i) => i.questionId), position: 0, answered: 0, correct: 0,
        durationMs: 0, mode: modeKey, status: "active", updatedAt: now,
      };
      await saveSession(s);
      setSession({ ...s, synced: 0 });
    })().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [content, settingsLoaded, session, mode, category, type, termId, resume, modeKey, settings.dailyGoal, settings.studyCategories, extraSet]);

  const qid = session && session.position < session.items.length ? session.items[session.position] : null;
  const q = qid ? content?.questionMap.get(qid) : undefined;

  useEffect(() => {
    if (!qid) return;
    shownAt.current = Date.now();
    getDB()
      .then((db) => db.get("cards", qid))
      .then(setCard);
  }, [qid]);

  const intervals = useMemo(() => (qid ? previewIntervals(card, qid, new Date(), scheduler) : undefined), [card, qid, scheduler]);

  const onAnswered = useCallback(
    async (o: AnswerOutcome) => {
      if (!session || !qid || busy.current) return;
      busy.current = true;
      try {
        const duration = Math.min(MAX_DURATION, Date.now() - shownAt.current);
        await recordReview(
          { id: uuid(), questionId: qid, grade: o.grade, correct: o.correct, reviewedAt: new Date().toISOString(), durationMs: duration, sessionId: session.id, deviceId: await getDeviceId() },
          scheduler,
        );
        const position = session.position + 1;
        const done = position >= session.items.length;
        const now = new Date().toISOString();
        const next: LearningSession = {
          ...session, position, answered: session.answered + 1, correct: session.correct + (o.correct ? 1 : 0), durationMs: session.durationMs + duration,
          status: done ? "done" : "active", endedAt: done ? now : null, updatedAt: now,
        };
        await saveSession(next);
        setSession(next);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (e) {
        setError("記録の保存に失敗しました：" + (e instanceof Error ? e.message : String(e)));
      } finally {
        busy.current = false;
      }
    },
    [session, qid, scheduler],
  );

  // 問題が削除された等で見つからない場合は飛ばす
  useEffect(() => {
    if (session && qid && content && !content.questionMap.get(qid)) {
      const next = { ...session, position: session.position + 1, updatedAt: new Date().toISOString() };
      saveSession(next).then(() => setSession(next));
    }
  }, [session, qid, content]);

  if (error) return <Notice tone="error">{error}</Notice>;
  if (empty)
    return (
      <div className="py-10 text-center animate-in">
        <p className="text-4xl mb-3" aria-hidden>
          ✓
        </p>
        <p className="font-semibold mb-6">{empty}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {mode === "auto" && (
            <Button onClick={oneMore} data-testid="one-more">
              もう1セット（{settings.dailyGoal}問）
            </Button>
          )}
          <LinkButton href="/study" variant={mode === "auto" ? "secondary" : "primary"}>
            学習メニューへ
          </LinkButton>
          <LinkButton href="/" variant="secondary">
            ホーム
          </LinkButton>
        </div>
      </div>
    );
  if (!session || !content) return <Loading label="問題を準備しています…" />;

  if (session.position >= session.items.length) {
    const acc = session.answered ? session.correct / session.answered : 0;
    return (
      <div className="py-8 text-center animate-in" data-testid="session-done">
        <Ring value={acc} size={120} stroke={10} label={<span className="text-2xl">{Math.round(acc * 100)}%</span>} />
        <h1 className="mt-4 text-2xl font-bold">おつかれさまでした</h1>
        {exam && (
          <p className={`mt-2 font-semibold ${acc >= exam.passRate ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`} data-testid="exam-result">
            {acc >= exam.passRate ? "合格ライン（目安）に到達しました" : `合格ライン（目安 ${Math.round(exam.passRate * 100)}%）まであと少し。間違えた問題を復習しましょう`}
          </p>
        )}
        <p className="text-muted mt-1">
          {session.answered}問に回答・正解 {session.correct}問・{Math.max(1, Math.round(session.durationMs / 60000))}分
        </p>
        <p className="text-sm text-muted mt-3 max-w-sm mx-auto">間違えた問題は短い間隔で、覚えた問題は長い間隔で自動的に復習に出てきます。</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {["auto", "more", "category", "type", "weak", "exam"].includes(mode) && (
            <Button onClick={oneMore} data-testid="one-more">
              {mode === "exam" ? "もう一度テストする" : "もう1セット"}
            </Button>
          )}
          <Button variant="secondary" onClick={() => router.push("/")}>ホームへ</Button>
          <LinkButton href="/stats" variant="secondary">
            学習分析を見る
          </LinkButton>
        </div>
      </div>
    );
  }

  if (!q) return <Loading />;
  const term = content.termMap.get(q.termId);
  const progress = session.position / session.items.length;
  const reason = reasons[q.id] ?? (card ? "review" : "new");

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <Link href="/" aria-label="学習を中断してホームへ（続きから再開できます）" className="tap grid h-9 w-9 place-items-center rounded-full surface-2">
          <IconClose width={18} height={18} />
        </Link>
        <div className="h-2 flex-1 overflow-hidden rounded-full surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={session.items.length} aria-valuenow={session.position}>
          <div className="h-full rounded-full bg-accent-500 transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="text-sm tabular-nums text-muted">
          {session.position + 1}/{session.items.length}
        </span>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        <Pill>{CATS[q.category].name}</Pill>
        <Pill>{QUESTION_TYPE_LABEL[q.type]}</Pill>
        <Pill>{LEVEL_LABEL[q.level]}</Pill>
        <Pill className={reason === "weak" ? "!bg-red-500/12 !text-red-600" : reason === "new" ? "!bg-accent-500/12 !text-accent-600" : ""}>{REASON_LABEL[reason]}</Pill>
        {term && term.status !== "verified" && <Pill className="!bg-amber-500/14 !text-amber-700 dark:!text-amber-300">根拠未確認</Pill>}
      </div>
      <div key={q.id} className="animate-in">
        <QuestionView q={q} onAnswered={onAnswered} intervals={intervals} termName={term?.term} />
      </div>
    </div>
  );
}
