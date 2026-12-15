import "server-only";
import { SEED_TERMS } from "../content";
import { collectCandidates, articleId } from "./service";
import { LAW_KEYWORDS } from "./sources";

export interface LawCandidate {
  id: string;
  title: string;
  source: string;
  url: string;
  publishedAt: string;
  matchedKeywords: string[];
  affectedTermIds: string[];
}

/** 公的機関の新着から、法改正・制度変更の可能性がある見出しを検出し、影響しそうな教材を推定する */
export async function detectLawChanges(f: typeof fetch = fetch, now = new Date()): Promise<LawCandidate[]> {
  const { items } = await collectCandidates(f, now);
  const out: LawCandidate[] = [];
  for (const it of items) {
    const kws = LAW_KEYWORDS.filter((k) => it.title.includes(k));
    if (!kws.length) continue;
    const text = it.title + it.description;
    const affected = SEED_TERMS.filter((t) => t.fiscalYear !== null || t.validUntil)
      .filter((t) => {
        const name = t.term.replace(/（.*?）/g, "");
        return name.length >= 2 && text.includes(name);
      })
      .map((t) => t.id);
    out.push({ id: articleId(it.link), title: it.title, source: it.source, url: it.link, publishedAt: it.publishedAt ?? now.toISOString(), matchedKeywords: kws, affectedTermIds: affected });
  }
  return out.slice(0, 20);
}
