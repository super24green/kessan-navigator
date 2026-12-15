import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { StudyRunner } from "./runner";

export const metadata = { title: "学習中" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <StudyRunner />
    </Suspense>
  );
}
