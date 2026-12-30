import CustomerDetailsForm from "@/components/admin/CustomerDetailsForm";

export default function NewCustomerPage() {
  return (
    <main className="space-y-3 max-w-xl">
      <h1 className="text-2xl font-bold">לקוח חדש</h1>
      <CustomerDetailsForm />
    </main>
  );
}
