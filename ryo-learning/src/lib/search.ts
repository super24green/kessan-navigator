import type { CategoryId, Term } from "./content/types";
import { bigrams, jaccard, normalize } from "./text";

export interface SearchHit {
  term: Term;
  score: number;
  /** どこに一致したか */
  matched: "term" | "reading" | "summary" | "detail" | "similar";
}

interface Indexed {
  term: Term;
  nTerm: string;
  nReading: string;
  nSummary: string;
  nDetail: string;
  grams: Set<string>;
}

/**
 * 用語辞典の検索インデックス。
 * 日本語（表記）・読み仮名・部分一致・類似語（2-gram の Jaccard 類似度）に対応。
 */
export class TermIndex {
  private items: Indexed[];
  constructor(terms: Term[]) {
    this.items = terms.map((t) => ({
      term: t,
      nTerm: normalize(t.term),
      nReading: normalize(t.reading),
      nSummary: normalize(t.summary),
      nDetail: normalize(t.detail),
      grams: bigrams(t.term + t.reading),
    }));
  }

  search(query: string, opts: { category?: CategoryId | null; limit?: number } = {}): SearchHit[] {
    const q = normalize(query);
    const limit = opts.limit ?? 50;
    const pool = opts.category ? this.items.filter((i) => i.term.category === opts.category) : this.items;
    if (!q) return pool.slice(0, limit).map((i) => ({ term: i.term, score: 0, matched: "term" as const }));

    const hits: SearchHit[] = [];
    const qGrams = bigrams(query);
    for (const i of pool) {
      let score = 0;
      let matched: SearchHit["matched"] = "term";
      if (i.nTerm === q || i.nReading === q) score = 100;
      else if (i.nTerm.startsWith(q) || i.nReading.startsWith(q)) {
        score = 80;
        matched = i.nTerm.startsWith(q) ? "term" : "reading";
      } else if (i.nTerm.includes(q)) score = 60;
      else if (i.nReading.includes(q)) {
        score = 55;
        matched = "reading";
      } else if (i.nSummary.includes(q)) {
        score = 35;
        matched = "summary";
      } else if (i.nDetail.includes(q)) {
        score = 20;
        matched = "detail";
      } else {
        // 類似語検索：入力の揺れ（例「げんせんちょうしゅう」と「源泉徴収票」）
        const sim = jaccard(qGrams, i.grams);
        if (sim >= 0.25) {
          score = 10 + sim * 20;
          matched = "similar";
        }
      }
      if (score > 0) {
        // 短い用語ほど「その語そのもの」である可能性が高い
        score += Math.max(0, 5 - i.nTerm.length / 6);
        hits.push({ term: i.term, score, matched });
      }
    }
    return hits.sort((a, b) => b.score - a.score || a.term.term.localeCompare(b.term.term, "ja")).slice(0, limit);
  }

  /** ある用語に似た用語（関連用語以外の発見用） */
  similar(termId: string, limit = 5): Term[] {
    const base = this.items.find((i) => i.term.id === termId);
    if (!base) return [];
    return this.items
      .filter((i) => i.term.id !== termId)
      .map((i) => ({ t: i.term, s: jaccard(base.grams, i.grams) + (i.term.category === base.term.category ? 0.05 : 0) }))
      .filter((x) => x.s > 0.12)
      .sort((a, b) => b.s - a.s)
      .slice(0, limit)
      .map((x) => x.t);
  }
}
