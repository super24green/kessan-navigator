import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { TermEditor } from "./term-editor";
export const metadata = { title: "教材の編集" };
export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <TermEditor />
    </Suspense>
  );
}
