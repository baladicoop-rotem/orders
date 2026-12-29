import { redirect } from "next/navigation";

export default function ReportsPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  redirect(`/woadmin/reports/suppliers${searchParams.date ? `?date=${searchParams.date}` : ""}`);
}
