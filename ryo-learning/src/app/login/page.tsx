import { Suspense } from "react";
import { AuthPage } from "./auth-form";
export const metadata = { title: "ログイン" };
export default function Page() {
  return (
    <Suspense>
      <AuthPage mode="login" />
    </Suspense>
  );
}
