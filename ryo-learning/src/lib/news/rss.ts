/** RSS 2.0 / RDF / Atom の最小パーサ（タイトル・リンク・日付・概要のみ取り出す） */
export interface FeedItem {
  title: string;
  link: string;
  publishedAt: string | null;
  description: string;
}

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

function tag(block: string, names: string[]): string {
  for (const n of names) {
    const m = block.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i"));
    if (m) return decode(m[1]);
  }
  return "";
}

export function parseFeed(xml: string, limit = 30): FeedItem[] {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  const out: FeedItem[] = [];
  for (const b of blocks.slice(0, limit)) {
    let link = tag(b, ["link"]);
    if (!link) link = b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "";
    if (!link) link = b.match(/rdf:about="([^"]+)"/i)?.[1] ?? "";
    const date = tag(b, ["pubDate", "dc:date", "updated", "published"]);
    const t = date ? Date.parse(date) : NaN;
    const title = tag(b, ["title"]);
    if (!title || !/^https:\/\//.test(link)) continue;
    out.push({ title: title.slice(0, 300), link, publishedAt: Number.isNaN(t) ? null : new Date(t).toISOString(), description: tag(b, ["description", "summary", "content"]).slice(0, 600) });
  }
  return out;
}
