import { describe, expect, it } from "vitest";
import { CATEGORIES, SEED_QUESTIONS, SEED_TERMS, SEED_TERM_MAP, TOTAL_TARGET } from "@/lib/content";
import { validateAll } from "@/lib/content/validate";
import { containsSensitiveData } from "@/lib/security/sensitive";

describe("seed content", () => {
  it("has questions matching per-category targets (688 in total)", () => {
    expect(SEED_QUESTIONS).toHaveLength(TOTAL_TARGET);
    expect(TOTAL_TARGET).toBe(688);
    for (const c of CATEGORIES) {
      expect(SEED_QUESTIONS.filter((q) => q.category === c.id).length, c.name).toBe(c.target);
    }
  });

  it("passes validation without errors", () => {
    const errors = validateAll(SEED_TERMS, SEED_QUESTIONS).filter((i) => i.severity === "error");
    expect(errors).toEqual([]);
  });

  it("every question points to an existing term of the same category", () => {
    for (const q of SEED_QUESTIONS) {
      const t = SEED_TERM_MAP.get(q.termId);
      expect(t, q.id).toBeDefined();
      expect(t!.category, q.id).toBe(q.category);
    }
  });

  it("every term has all required material fields and sources", () => {
    for (const t of SEED_TERMS) {
      for (const f of ["term", "reading", "summary", "detail", "purpose", "example", "usage", "pitfalls", "lastVerified"] as const) {
        expect(String(t[f] ?? "").length, `${t.id}.${f}`).toBeGreaterThan(0);
      }
      expect(t.sources.length, t.id).toBeGreaterThan(0);
      expect(t.related.length, t.id).toBeGreaterThan(0);
    }
  });

  it("covers all three levels in every category", () => {
    for (const c of CATEGORIES) {
      const levels = new Set(SEED_QUESTIONS.filter((q) => q.category === c.id).map((q) => q.level));
      expect([...levels].sort(), c.name).toEqual([1, 2, 3]);
    }
  });

  it("does not contain sensitive-looking data", () => {
    for (const t of SEED_TERMS) expect(containsSensitiveData(JSON.stringify(t)), t.id).toBeNull();
    for (const q of SEED_QUESTIONS) expect(containsSensitiveData(JSON.stringify(q)), q.id).toBeNull();
  });
});
