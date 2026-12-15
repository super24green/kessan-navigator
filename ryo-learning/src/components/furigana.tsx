"use client";
import { Fragment, useMemo } from "react";
import { useApp } from "./providers";
import { buildDict, segment, type FuriganaDict, type Reading } from "@/lib/furigana";

const cache: { key?: unknown; custom?: string; dict?: FuriganaDict } = {};

/** 辞書は教材と利用者の追加分が変わったときだけ作り直す（画面内の全ての Furi で共有） */
function getDict(content: { terms: { term: string; reading: string }[] } | null, custom: Reading[]): FuriganaDict {
  const key = JSON.stringify(custom);
  if (cache.dict && cache.key === content && cache.custom === key) return cache.dict;
  cache.dict = buildDict(content?.terms ?? [], custom);
  cache.key = content;
  cache.custom = key;
  return cache.dict;
}

function useDict(): FuriganaDict {
  const { content, settings } = useApp();
  return getDict(content, settings.customReadings ?? []);
}

/** 文章に設定に応じたふりがなを付けて表示する */
export function Furi({ text, seen }: { text: string | undefined; seen?: Set<string> }) {
  const { settings } = useApp();
  const dict = useDict();
  const mode = settings.furigana ?? "first";
  const parts = useMemo(() => (text ? segment(text, dict, mode, seen ?? new Set()) : [""]), [text, dict, mode, seen]);
  if (parts.length === 1 && typeof parts[0] === "string") return <>{parts[0]}</>;
  return (
    <>
      {parts.map((p, i) =>
        typeof p === "string" ? (
          <Fragment key={i}>{p}</Fragment>
        ) : (
          <ruby key={i}>
            {p.base}
            <rp>（</rp>
            <rt>{p.ruby}</rt>
            <rp>）</rp>
          </ruby>
        ),
      )}
    </>
  );
}
