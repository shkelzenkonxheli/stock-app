import { redirect } from "next/navigation";
import { logout } from "@/app/actions/auth";
import { destroySession, getSessionUser } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Ndrysho fjalëkalimin" };

async function changePassword(formData: FormData) {
  "use server";

  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login");

  const current = formData.get("current")?.toString() ?? "";
  const password = formData.get("password")?.toString() ?? "";
  const confirmation = formData.get("confirmation")?.toString() ?? "";

  if (!current || current.length > 1024) redirect("/password?error=current");
  if (password.length > 128 || Array.from(password).length < 12 || !password.trim() || password === current) {
    redirect("/password?error=strength");
  }
  if (password !== confirmation) redirect("/password?error=match");

  const user = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: { passwordHash: true },
  });
  if (!user || !(await verifyPassword(current, user.passwordHash))) redirect("/password?error=current");

  const passwordHash = await hashPassword(password);
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.user.updateMany({
      where: { id: sessionUser.id, passwordHash: user.passwordHash },
      data: { passwordHash, mustChangePassword: false },
    });
    if (!result.count) return false;
    await tx.session.deleteMany({ where: { userId: sessionUser.id } });
    return true;
  });
  if (!updated) redirect("/password?error=current");

  await destroySession();
  redirect("/login?passwordChanged=1");
}

const errors: Record<string, string> = {
  current: "Fjalëkalimi aktual nuk është i saktë.",
  strength: "Zgjidh një fjalëkalim tjetër me 12 deri në 128 karaktere.",
  match: "Fjalëkalimet e reja nuk përputhen.",
};

export default async function PasswordPage({ searchParams }: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const { error } = await searchParams;

  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
        <h1 className="text-xl font-semibold">Ndrysho fjalëkalimin</h1>
        {user.mustChangePassword && (
          <p className="text-sm text-slate-600">Cakto fjalëkalimin tënd para se të hysh në panel.</p>
        )}
        {error && Object.hasOwn(errors, error) && <p role="alert" className="text-sm text-red-700">{errors[error]}</p>}
        <form action={changePassword} className="space-y-4">
          <label className="grid gap-1 text-sm font-medium">
            {user.mustChangePassword ? "Fjalëkalimi i përkohshëm" : "Fjalëkalimi aktual"}
            <input name="current" type="password" autoComplete="current-password" required
              className="rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Fjalëkalimi i ri
            <input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}
              aria-describedby="password-length" className="rounded-lg border border-slate-300 px-3 py-2" />
            <span id="password-length" className="font-normal text-slate-600">Të paktën 12 karaktere.</span>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Përsërite fjalëkalimin e ri
            <input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128}
              className="rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <button className="w-full rounded-lg bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white">Ruaj fjalëkalimin</button>
        </form>
        {user.mustChangePassword && <form action={logout}><button className="text-sm underline">Dil</button></form>}
      </section>
    </main>
  );
}
