"use client";
import { Icon } from "./Icon";
export function PrintButton() {
  return <button type="button" className="btn btn-sec" onClick={() => window.print()}><Icon name="print" /> Print / save PDF</button>;
}
