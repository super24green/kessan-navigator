import { describe, expect, it } from "vitest";
import { gradeCloze, gradeJournal, gradeNumeric, autoGrade } from "@/lib/learning/grading";
import { parseJapaneseNumber, normalize } from "@/lib/text";

describe("割合計算・数値の採点", () => {
  it("日本語の数値表記を解釈する", () => {
    expect(parseJapaneseNumber("17,000")).toBe(17000);
    expect(parseJapaneseNumber("１万７千円")).toBe(17000);
    expect(parseJapaneseNumber("1.7万")).toBe(17000);
    expect(parseJapaneseNumber("12.5%")).toBe(12.5);
    expect(parseJapaneseNumber("▲20")).toBe(-20);
    expect(parseJapaneseNumber("2億5000万")).toBe(250000000);
    expect(parseJapaneseNumber("abc")).toBeNull();
    expect(parseJapaneseNumber("")).toBeNull();
  });
  it("100万円の1.7%は17,000円", () => {
    const q = { answer: 17000, tolerance: 0 };
    expect(gradeNumeric(q, "17000").correct).toBe(true);
    expect(gradeNumeric(q, "1.7万円").correct).toBe(true);
    expect(gradeNumeric(q, "1700").correct).toBe(false);
  });
  it("ポイント差・増減率は許容誤差内で正解", () => {
    expect(gradeNumeric({ answer: 0.4, tolerance: 0.001 }, "0.4").correct).toBe(true);
    expect(gradeNumeric({ answer: 20, tolerance: 0.05 }, "20%").correct).toBe(true);
    expect(gradeNumeric({ answer: 33.3, tolerance: 0.05 }, "33.33").correct).toBe(true);
    expect(gradeNumeric({ answer: 33.3, tolerance: 0.05 }, "33").correct).toBe(false);
  });
});

describe("穴埋めの採点", () => {
  it("全角・半角・カナかなの揺れを吸収", () => {
    expect(gradeCloze({ accepted: ["前日"] }, " 前日 ")).toBe(true);
    expect(gradeCloze({ accepted: ["2500"] }, "２,５００")).toBe(true);
    expect(gradeCloze({ accepted: ["インボイス"] }, "いんぼいす")).toBe(true);
    expect(gradeCloze({ accepted: ["前日"] }, "当日")).toBe(false);
    expect(gradeCloze({ accepted: ["前日"] }, "")).toBe(false);
  });
  it("normalize は記号と空白を除く", () => {
    expect(normalize("「源泉 徴収」")).toBe("源泉徴収");
  });
});

describe("仕訳問題の採点", () => {
  const q = {
    lines: [
      { side: "debit" as const, account: "消耗品費", amount: 10000, tax: "課税10%" as const },
      { side: "debit" as const, account: "仮払消費税", amount: 1000, tax: "対象外" as const },
      { side: "credit" as const, account: "現金", amount: 11000, tax: "対象外" as const },
    ],
  };
  it("行の順序が違っても正解", () => {
    const r = gradeJournal(q, [
      { side: "credit", account: "現金", amount: 11000, tax: "対象外" },
      { side: "debit", account: "仮払消費税", amount: 1000, tax: "対象外" },
      { side: "debit", account: "消耗品費", amount: 10000, tax: "課税10%" },
    ]);
    expect(r.correct).toBe(true);
    expect(r.score).toBe(1);
    expect(r.balanced).toBe(true);
  });
  it("同じ科目を分割入力しても合算して判定", () => {
    const r = gradeJournal(q, [
      { side: "debit", account: "消耗品費", amount: 10000, tax: "課税10%" },
      { side: "debit", account: "仮払消費税", amount: 1000, tax: "対象外" },
      { side: "credit", account: "現金", amount: 5000, tax: "対象外" },
      { side: "credit", account: "現金", amount: 6000, tax: "対象外" },
    ]);
    expect(r.correct).toBe(true);
  });
  it("金額違い・税区分違い・不足・余分を指摘し部分点を付ける", () => {
    const r = gradeJournal(q, [
      { side: "debit", account: "消耗品費", amount: 11000, tax: "課税10%" },
      { side: "debit", account: "仮払消費税", amount: 1000, tax: "課税10%" },
      { side: "credit", account: "普通預金", amount: 11000, tax: "対象外" },
    ]);
    expect(r.correct).toBe(false);
    const v = Object.fromEntries(r.expected.map((e) => [e.line.account, e.verdict]));
    expect(v).toEqual({ 消耗品費: "amount", 仮払消費税: "tax", 現金: "missing" });
    expect(r.extra.map((e) => e.account)).toEqual(["普通預金"]);
    expect(r.score).toBe(0);
    expect(r.balanced).toBe(false);
  });
  it("貸借不一致を検出", () => {
    const r = gradeJournal(q, [{ side: "debit", account: "消耗品費", amount: 100, tax: "課税10%" }]);
    expect(r.balanced).toBe(false);
  });
  it("消費税区分を問わない仕訳（簿記3級形式）は税区分を採点しない", () => {
    const nq = { noTax: true, lines: [
      { side: "debit" as const, account: "備品", amount: 150000, tax: "対象外" as const },
      { side: "credit" as const, account: "未払金", amount: 150000, tax: "対象外" as const },
    ] };
    const r = gradeJournal(nq, [
      { side: "debit", account: "備品", amount: 150000, tax: "課税10%" },
      { side: "credit", account: "未払金", amount: 150000, tax: "対象外" },
    ]);
    expect(r.correct).toBe(true);
    expect(gradeJournal({ lines: nq.lines }, [
      { side: "debit", account: "備品", amount: 150000, tax: "課税10%" },
      { side: "credit", account: "未払金", amount: 150000, tax: "対象外" },
    ]).correct).toBe(false);
  });
  it("自動採点を理解度に変換", () => {
    expect(autoGrade(false)).toBe(1);
    expect(autoGrade(true)).toBe(3);
    expect(autoGrade(true, 4)).toBe(4);
  });
});
