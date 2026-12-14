import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { Practice } from "./practice";

export const metadata = { title: "実務シミュレーション" };
export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Practice />
    </Suspense>
  );
}
