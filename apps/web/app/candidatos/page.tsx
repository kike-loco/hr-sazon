import { getTranslations } from "next-intl/server";
import { Board } from "@/components/board";

export default async function CandidatesPage() {
  const t = await getTranslations("candidates");

  return (
    <div className="page-stack" data-page="candidates">
      <header className="page-head">
        <h1 data-page-title="candidates">{t("title")}</h1>
        <p className="lede">{t("lede")}</p>
      </header>
      <Board />
    </div>
  );
}
