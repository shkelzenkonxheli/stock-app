import Image from "next/image";
import { redirect } from "next/navigation";
import { LoginForm, type LoginError } from "./login-form";
import { prisma } from "@/lib/prisma";
import { createSession, getSessionUser } from "@/lib/auth";
import { staffEmail } from "@/lib/account-login";
import { verifyPassword } from "@/lib/password";

export const metadata = {
  title: "Login",
};

type LoginPageProps = {
  searchParams?: Promise<{
    passwordChanged?: string;
  }>;
};

async function login(_previous: LoginError | null, formData: FormData): Promise<LoginError | null> {
  "use server";

  const loginName = formData.get("email")?.toString().trim().toLowerCase() ?? "";
  const email = loginName.includes("@") ? loginName : staffEmail(loginName);
  const password = formData.get("password")?.toString();

  if (!email || (loginName.includes("@") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginName))) {
    return { field: "email", message: "Shkruaj një emër përdoruesi ose email të vlefshëm." };
  }

  if (!password) {
    return { field: "password", message: "Shkruaj fjalëkalimin." };
  }

  const invalidCredentials = { message: "Përdoruesi, emaili ose fjalëkalimi nuk është i saktë. Kontrolloji dhe provo përsëri." };

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    return invalidCredentials;
  }

  const isPasswordValid = await verifyPassword(password, user.passwordHash);

  if (!isPasswordValid) {
    return invalidCredentials;
  }

  if (!(await createSession(user.id, user.passwordHash))) return invalidCredentials;
  redirect(user.mustChangePassword ? "/password" : "/");
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const currentUser = await getSessionUser();

  if (currentUser) {
    redirect(currentUser.mustChangePassword ? "/password" : "/");
  }

  const usersCount = await prisma.user.count();

  if (usersCount === 0) {
    redirect("/setup");
  }

  const resolvedSearchParams = searchParams ? await searchParams : undefined;

  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-6 sm:px-6 lg:px-8">
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/bg.jpg')" }}
      />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(15,23,42,0.42)_0%,rgba(15,23,42,0.58)_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(251,146,60,0.18)_0%,transparent_28%),radial-gradient(circle_at_top_right,rgba(56,189,248,0.16)_0%,transparent_24%)]" />

      <div className="relative mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-4xl items-center justify-center">
        <section className="w-full max-w-md rounded-[32px] border border-white/35 bg-white/95 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.28)] sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="relative h-16 w-16 overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-sm">
              <Image
                src="/logo.jpg"
                alt="Logo"
                fill
                className="object-cover"
                sizes="64px"
                priority
              />
            </div>
            <p className="mt-3 text-sm font-medium tracking-[0.18em] text-slate-500 uppercase">
              Stock App
            </p>
          </div>
          <h1 className="mt-5 text-center text-3xl font-semibold tracking-tight text-slate-950">
            Login
          </h1>

          {resolvedSearchParams?.passwordChanged === "1" && (
            <p role="status" className="mt-4 text-sm text-emerald-700">Fjalëkalimi u ndryshua. Kyçu me fjalëkalimin e ri.</p>
          )}
          <LoginForm action={login} />
        </section>
      </div>
    </main>
  );
}
