import { acquireLead } from "@/app/actions";
import { Icon } from "./Icon";
import { SubmitButton } from "./SubmitButton";

// Take charge of a free lead. Everyone sees who pressed it.
export function Acquire({ leadId, ret, big }: { leadId: number; ret: string; big?: boolean }) {
  return (
    <form action={acquireLead} className={big ? "lm-acq lm-acq-big" : "lm-acq"}>
      <input type="hidden" name="lead_id" value={leadId} /><input type="hidden" name="return" value={ret} />
      <SubmitButton busy="Acquiring…" className="btn btn-pri lm-acq-b"><Icon name="hand" size={big ? 18 : 14} /> {big ? "Acquire this lead" : "Acquire"}</SubmitButton>
    </form>
  );
}
