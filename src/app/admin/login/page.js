import AdminLoginClient from "@/components/AdminLoginClient";

export const metadata = {
  title: "Admin Sign In",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLoginPage() {
  return (
    <section className="mx-auto flex max-w-md flex-col justify-center px-4 py-16 sm:py-24">
      <div className="rounded-3xl border border-[#E6DDD0] bg-white p-7 shadow-xs sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
          MotherWood Toys
        </p>
        <h1 className="mt-1.5 font-serif text-3xl text-[#35251D]">
          Administrator Access
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#5C4E43]">
          Sign in with your verified Appwrite administrator account to manage
          MotherWood media and catalogue assets.
        </p>

        <div className="mt-6">
          <AdminLoginClient />
        </div>
      </div>
    </section>
  );
}

