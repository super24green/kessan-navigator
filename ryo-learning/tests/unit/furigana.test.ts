import { describe, expect, it } from "vitest";
import { SEED_TERMS } from "@/lib/content";
import { buildDict, HARD_WORDS, segment } from "@/lib/furigana";

const dict = buildDict(SEED_TERMS);
const ruby = (s: ReturnType<typeof segment>) => s.filter((x) => typeof x !== "string") as { base: string; ruby: string }[];

describe("ふりがな", () => {
  it("難しい言葉に読みを付け、長い言葉を優先する", () => {
    const r = ruby(segment("貸倒引当金を計上し、按分する。", dict, "first"));
    expect(r).toContainEqual({ base: "貸倒引当金", ruby: "かしだおれひきあてきん" });
    expect(r).toContainEqual({ base: "按分", ruby: "あんぶん" });
    expect(r.some((x) => x.base === "貸倒")).toBe(false);
  });

  it("「最初の1回」は同じ文章で2回目以降に付けず、「毎回」は毎回付ける", () => {
    const text = "控除の額と控除の順番";
    expect(ruby(segment(text, dict, "first")).filter((x) => x.base === "控除")).toHaveLength(1);
    expect(ruby(segment(text, dict, "all")).filter((x) => x.base === "控除")).toHaveLength(2);
    expect(segment(text, dict, "off")).toEqual([text]);
  });

  it("分割しても元の文章は変わらない", () => {
    for (const t of SEED_TERMS.slice(0, 40)) {
      const joined = segment(t.detail, dict, "all").map((x) => (typeof x === "string" ? x : x.base)).join("");
      expect(joined).toBe(t.detail);
    }
  });

  it("利用者が追加した読みを使える（辞書より優先）", () => {
    const d = buildDict(SEED_TERMS, [{ word: "斟酌", reading: "しんしゃく" }, { word: "顧問先", reading: "こもんさき" }, { word: "abc", reading: "えー" }]);
    expect(ruby(segment("事情を斟酌する", d, "first"))).toEqual([{ base: "斟酌", ruby: "しんしゃく" }]);
    expect(d.map.has("abc")).toBe(false);
  });

  it("辞書の読みはすべてひらがな", () => {
    for (const [w, r] of Object.entries(HARD_WORDS)) expect(r, w).toMatch(/^[\p{Script=Hiragana}ー]+$/u);
  });
});
