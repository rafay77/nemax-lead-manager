import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";

export default async function Home() {
  const me = await requireStaff();
  redirect(me.role === "admin" ? "/dashboard" : "/queue");
}
