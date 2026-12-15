import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { Dictionary } from "./dictionary";

export const metadata = { title: "用語辞典" };
export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Dictionary />
    </Suspense>
  );
}
