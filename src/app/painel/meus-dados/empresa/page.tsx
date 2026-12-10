import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompanyScreen } from "@/features/company/company-screen";
import { getCompanyData } from "@/features/company/data";
import { getCompanyPeriod } from "@/features/company/types";
import { getModule } from "@/features/dashboard/modules";
import { ModulePage } from "@/features/portal/module-page";
import portal from "@/features/portal/module-page.module.css";
import { requireProfile } from "@/lib/auth/profile";

export default async function MyCompanyPage({ searchParams }: {
  searchParams: Promise<{ mes?: string | string[] }>;
}) {
  const [profile, { mes }] = await Promise.all([requireProfile(), searchParams]);
  if (profile.role !== "colaborador") notFound();

  const module = getModule(profile.role, "meus-dados");
  if (!module) notFound();

  const period = getCompanyPeriod(mes);
  const company = await getCompanyData(profile, period);
  if (!company) notFound();

  return (
    <ModulePage
      module={{ ...module, title: "Dados da empresa", description: "Consulte os dados do seu vínculo de trabalho." }}
      profile={profile}
      staff={[]}
    >
      <nav aria-label="Navegação do perfil">
        <Link href="/painel/meus-dados" className={portal.back}>
          <ArrowLeft aria-hidden="true" size={16} />
          Voltar a Meus dados
        </Link>
      </nav>
      <CompanyScreen role={profile.role} period={period} {...company} />
    </ModulePage>
  );
}
