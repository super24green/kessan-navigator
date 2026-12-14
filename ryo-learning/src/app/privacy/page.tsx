import { PageHeader } from "@/components/ui";
export const metadata = { title: "データの取り扱い" };
export default function Privacy() {
  return (
    <div className="space-y-4 text-sm leading-relaxed">
      <PageHeader title="データの取り扱い" />
      <section className="card space-y-2 p-4">
        <h2 className="font-semibold">保存するデータ</h2>
        <p>学習記録（回答・自己評価・所要時間）、設定、ブックマーク・閲覧履歴、自作教材、AIチューターとの会話。ログイン時は Supabase に保存され、本人以外は読み書きできません（Row Level Security）。</p>
      </section>
      <section className="card space-y-2 p-4">
        <h2 className="font-semibold">登録してはいけない情報</h2>
        <p>顧問先名、マイナンバー（個人番号）、給与明細、申告書など実際の機密情報は教材・質問に入力しないでください。入力時に個人番号・電話番号・メールアドレス等の形式を検出した場合は保存・送信を止めます（検出は完全ではありません）。</p>
      </section>
      <section className="card space-y-2 p-4">
        <h2 className="font-semibold">AI機能</h2>
        <p>AIチューター・教材生成・記述評価を使うと、入力内容と関連する教材が Anthropic の API に送信されます。AIの回答は参考情報であり、正誤は必ず根拠資料（法令・通達・国税庁の解説）で確認してください。</p>
      </section>
      <section className="card space-y-2 p-4">
        <h2 className="font-semibold">ログ・通知</h2>
        <p>サーバーのログには利用者IDのハッシュ値と処理結果のみを記録し、入力内容やメールアドレスは記録しません。通知には件数のみを表示します。</p>
      </section>
      <section className="card space-y-2 p-4">
        <h2 className="font-semibold">書き出し・削除</h2>
        <p>設定画面から全データを JSON で書き出し・復元できます。アカウント削除を行うと、サーバー上のデータはすべて削除されます。</p>
      </section>
    </div>
  );
}
