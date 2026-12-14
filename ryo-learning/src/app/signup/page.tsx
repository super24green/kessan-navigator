import { Suspense } from "react";
import { AuthPage } from "../login/auth-form";
export const metadata = { title: "新規登録" };
export default function Page() {
  return (
    <Suspense>
      <AuthPage mode="signup" />
    </Suspense>
  );
}
