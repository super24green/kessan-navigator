import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { KnowledgeMap } from "./knowledge-map";
export const metadata = { title: "知識マップ" };
export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <KnowledgeMap />
    </Suspense>
  );
}
