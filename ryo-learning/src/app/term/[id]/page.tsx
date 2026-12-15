import { TermDetail } from "./term-detail";

export const metadata = { title: "用語" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TermDetail id={decodeURIComponent(id)} />;
}
