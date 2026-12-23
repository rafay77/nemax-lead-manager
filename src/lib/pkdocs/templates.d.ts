export const PLANS: Record<string, { name: string; monthly: number; setup: number; minutes: number; chats: number | null; type: string }>;
export const COMPANY: Record<string, unknown>;
export function contract(d: Record<string, unknown>, assetBase?: string): string;
export function invoice(d: Record<string, unknown>, assetBase?: string): string;
