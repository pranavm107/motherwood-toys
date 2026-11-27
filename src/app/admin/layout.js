import AdminShell from "@/components/AdminShell";

export const metadata = {
  title: {
    default: "Admin Dashboard",
    template: "%s | MotherWood Admin",
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLayout({ children }) {
  return <AdminShell>{children}</AdminShell>;
}

