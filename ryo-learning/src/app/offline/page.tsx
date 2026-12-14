import Link from "next/link";
export const metadata = { title: "オフライン" };
export default function Offline() {
  return (
    <div className="space-y-4 pt-16 text-center">
      <h1 className="text-xl font-bold">オフラインです</h1>
      <p className="text-sm text-muted">この画面はまだ端末に保存されていません。一度開いた画面と学習・辞典はオフラインでも使えます。</p>
      <Link href="/" className="inline-block rounded-xl bg-accent-500 px-5 py-3 font-semibold text-white">
        ホームへ
      </Link>
    </div>
  );
}
