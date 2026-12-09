import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("notFound");

  return (
    <main className="wrap" data-page="not-found">
      <h1 data-page-title="not-found">{t("title")}</h1>
      <p className="lede">{t("lede")}</p>
      <Link href="/candidatos" data-action="go-candidates">
        {t("goCandidates")}
      </Link>
    </main>
  );
}
