"use client";
import dynamic from "next/dynamic";
import { Loading } from "@/components/ui";

/** 問題を乱数で作るため、サーバー描画との不一致を避けてブラウザ側だけで描画する */
const Drill = dynamic(() => import("./drill").then((m) => m.Drill), { ssr: false, loading: () => <Loading /> });

export default function DrillPage() {
  return <Drill />;
}
