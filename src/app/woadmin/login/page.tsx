import LoginForm from "@/components/admin/LoginForm";

export const dynamic = "force-dynamic";

// Google sign-in is optional: without GOOGLE_CLIENT_ID/SECRET only the
// emailed code is offered (and the provider isn't registered).
export default function AdminLoginPage({ searchParams }: { searchParams: { error?: string; email?: string } }) {
  const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  return <LoginForm error={searchParams.error} email={searchParams.email} googleEnabled={googleEnabled} />;
}
