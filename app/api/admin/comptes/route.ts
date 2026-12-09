import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Comptes clients (« Mon compte ») et noms de clients des commandes, pour que le
// producteur associe l'adresse d'un compte au nom utilisé dans ses commandes
// précédentes. Protégé par proxy.ts (session admin).

type OrderRow = { customer_name: string | null; customer_email: string | null; quantity: number };

export async function GET() {
  const [{ data: customers, error }, { data: orders }, { data: regulars }] = await Promise.all([
    supabaseAdmin.from("customers").select("*").order("created_at", { ascending: false }),
    supabaseAdmin.from("orders").select("customer_name, customer_email, quantity").eq("status", "confirmee"),
    supabaseAdmin.from("regular_clients").select("customer_id").not("customer_id", "is", null),
  ]);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (orders ?? []) as OrderRow[];

  // Noms de clients des commandes (regroupés sans tenir compte de la casse), avec
  // les adresses déjà rattachées à ce nom.
  const groups = new Map<string, { label: string; orders: number; bottles: number; emails: Set<string> }>();
  const ordersByEmail = new Map<string, number>();
  for (const row of rows) {
    const label = (row.customer_name ?? "").trim() || "Client inconnu";
    const key = label.toLowerCase();
    const group = groups.get(key) ?? { label, orders: 0, bottles: 0, emails: new Set<string>() };
    group.orders += 1;
    group.bottles += row.quantity;
    const email = row.customer_email?.trim().toLowerCase();
    if (email) {
      group.emails.add(email);
      ordersByEmail.set(email, (ordersByEmail.get(email) ?? 0) + 1);
    }
    groups.set(key, group);
  }

  const regularsByCustomer = new Map<string, number>();
  for (const r of regulars ?? []) {
    const id = r.customer_id as string;
    regularsByCustomer.set(id, (regularsByCustomer.get(id) ?? 0) + 1);
  }

  return NextResponse.json({
    customers: (customers ?? []).map((c) => ({
      id: c.id,
      email: c.email,
      name: c.name,
      created_at: c.created_at,
      last_login_at: c.last_login_at,
      linkedOrders: ordersByEmail.get((c.email as string).toLowerCase()) ?? 0,
      regulars: regularsByCustomer.get(c.id as string) ?? 0,
    })),
    nameGroups: Array.from(groups.entries())
      .map(([key, g]) => ({ key, label: g.label, orders: g.orders, bottles: g.bottles, emails: Array.from(g.emails) }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr")),
  });
}
