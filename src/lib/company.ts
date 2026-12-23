import "server-only";
import { db } from "./supabase";

export type Company = { name: string; address: string; email: string; phone: string; website: string; ntn: string };
export const DEFAULT_COMPANY: Company = {
  name: "Nemax AI Pvt. Ltd.", address: "Office 2, Javed Plaza, DHA 1, Islamabad", email: "cs@nemaxai.com", phone: "", website: "nemaxai.com", ntn: "",
};
export async function getCompany(): Promise<Company> {
  const sb = await db();
  const { data } = await sb.from("settings").select("value").eq("key", "company").maybeSingle();
  return { ...DEFAULT_COMPANY, ...((data?.value as Partial<Company>) ?? {}) };
}
