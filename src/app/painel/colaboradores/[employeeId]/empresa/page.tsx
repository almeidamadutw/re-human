import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelCommission, saveCommission, saveCompanySettings } from "@/features/company/actions";
import { CompanyScreen } from "@/features/company/company-screen";
import { getCompanyData } from "@/features/company/data";
import { getCompanyPeriod } from "@/features/company/types";
import { getModule } from "@/features/dashboard/modules";
import { ModulePage } from "@/features/portal/module-page";
import portal from "@/features/portal/module-page.module.css";
import { requireProfile } from "@/lib/auth/profile";

export default async function EmployeeCompanyPage({ params, searchParams }: {
  params: Promise<{ employeeId: string }>;
  searchParams: Promise<{ mes?: string | string[] }>;
}) {
  const [profile, { employeeId }, { mes }] = await Promise.all([requireProfile(), params, searchParams]);
  if (profile.role !== "rh") notFound();

  const module = getModule(profile.role, "colaboradores");
  if (!module) notFound();

  const period = getCompanyPeriod(mes);
  const company = await getCompanyData(profile, period, employeeId);
  if (!company) notFound();

  const { employee, data, error } = company;

  return (
    <ModulePage
      module={{ ...module, title: "Dados da empresa", description: employee.fullName }}
      profile={profile}
      staff={[]}
    >
      <nav aria-label="Navegação do cadastro">
        <Link href="/painel/colaboradores" className={portal.back}>
          <ArrowLeft aria-hidden="true" size={16} />
          Voltar a Colaboradores
        </Link>
      </nav>
      <CompanyScreen
        role={profile.role}
        employee={employee}
        period={period}
        data={data}
        error={error}
        saveSettingsAction={saveCompanySettings.bind(null, profile.unitId, employee.id)}
        saveCommissionAction={saveCommission.bind(null, profile.unitId, employee.id, period)}
        cancelCommissionAction={cancelCommission.bind(null, profile.unitId, employee.id, period)}
      />
    </ModulePage>
  );
}
