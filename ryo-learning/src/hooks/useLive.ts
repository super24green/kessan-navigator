"use client";
import { useEffect, useRef, useState } from "react";
import { onChange } from "@/lib/db/local";
import type { RyoDB } from "@/lib/db/schema";

/**
 * IndexedDB の値を読み、指定ストアが変わったら再読込する。
 * 読み込み前は undefined。
 */
export function useLive<T>(fn: () => Promise<T>, stores: (keyof RyoDB)[], deps: unknown[] = []): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const key = stores.join(",");
  useEffect(() => {
    let alive = true;
    const run = () =>
      fnRef
        .current()
        .then((v) => alive && setValue(v))
        .catch((e) => console.error("useLive", e));
    run();
    const off = onChange((changed) => {
      if (changed.some((s) => key.split(",").includes(String(s)))) run();
    });
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps]);
  return value;
}
