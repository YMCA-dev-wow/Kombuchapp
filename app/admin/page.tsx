import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { NotifyStockButton } from "@/components/admin/NotifyStockButton";
import { generateRecurringOrders } from "@/lib/regulars";
import { countCustomersWithoutOrders } from "@/lib/customerLink";

// Cette page dépend de données live (stock, commandes en attente) et est
// protégée par le proxy (session admin) : elle ne doit jamais être mise
// en cache statiquement au build.
export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  // Crée les livraisons des clients réguliers des 2 prochaines semaines (idempotent).
  await generateRecurringOrders();

  const [
    { count: recipesCount },
    { count: pendingCount },
    { data: activeRecipes },
    { count: customToHonorCount },
    { count: toDeliverCount },
  ] = await Promise.all([
    supabaseAdmin.from("recipes").select("*", { count: "exact", head: true }).eq("active", true),
    supabaseAdmin
      .from("custom_orders")
      .select("*", { count: "exact", head: true })
      .eq("status", "en_attente"),
    supabaseAdmin
      .from("recipes")
      .select("id, name, quantity")
      .eq("active", true)
      .order("name", { ascending: true }),
    supabaseAdmin
      .from("custom_orders")
      .select("*", { count: "exact", head: true })
      .eq("status", "validee"),
    // Commandes déjà enregistrées mais pas encore livrées (toutes origines).
    supabaseAdmin
      .from("orders")
      .select("*", { count: "exact", head: true })
      .eq("status", "confirmee")
      .eq("delivery_status", "a_livrer"),
  ]);

  // Même compteur que la zone « À honorer » de l'onglet Ventes.
  const toHonorCount = (customToHonorCount ?? 0) + (toDeliverCount ?? 0);
  // Comptes clients à associer au nom de leurs commandes précédentes.
  const accountsToLinkCount = await countCustomersWithoutOrders();

  const inStock = (activeRecipes ?? []).filter((r) => r.quantity > 0);
  const outOfStock = (activeRecipes ?? []).filter((r) => r.quantity <= 0);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Tableau de bord</h1>

      <div className="grid grid-cols-2 gap-3">
        <Link
          href="/admin/recipes"
          className="rounded-xl border border-border bg-white/60 p-4"
        >
          <p className="text-2xl font-semibold">{recipesCount ?? 0}</p>
          <p className="text-sm text-muted">recettes actives</p>
        </Link>
        <Link
          href="/admin/commandes"
          className="rounded-xl border border-border bg-white/60 p-4"
        >
          <p className="text-2xl font-semibold">{pendingCount ?? 0}</p>
          <p className="text-sm text-muted">demandes en attente</p>
        </Link>
        {accountsToLinkCount > 0 && (
          <Link
            href="/admin/comptes"
            className="col-span-2 rounded-xl border border-accent/40 bg-accent/5 p-4"
          >
            <p className="text-2xl font-semibold">{accountsToLinkCount}</p>
            <p className="text-sm text-muted">
              compte{accountsToLinkCount > 1 ? "s" : ""} client à associer à ses commandes
            </p>
          </Link>
        )}
        {toHonorCount > 0 && (
          <Link
            href="/admin/ventes"
            className="col-span-2 rounded-xl border border-accent/40 bg-accent/5 p-4"
          >
            <p className="text-2xl font-semibold">{toHonorCount}</p>
            <p className="text-sm text-muted">à honorer ou à livrer</p>
          </Link>
        )}
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">Stock actuel</p>
        {inStock.length === 0 ? (
          <p className="text-sm text-muted">Tout est en rupture de stock pour le moment.</p>
        ) : (
          <div className="space-y-2">
            {inStock.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white/60 p-3"
              >
                <p className="font-medium">{r.name}</p>
                <p className="shrink-0 text-sm text-muted">
                  {r.quantity} bouteille{r.quantity > 1 ? "s" : ""}
                </p>
              </div>
            ))}
          </div>
        )}

        {outOfStock.length > 0 && (
          <details className="rounded-xl border border-border bg-white/60 p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Goûts en rupture de stock ({outOfStock.length})
            </summary>
            <div className="mt-2 space-y-2">
              {outOfStock.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-white/40 p-2 text-sm text-muted"
                >
                  <p>{r.name}</p>
                  <p className="shrink-0">Rupture</p>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      <NotifyStockButton />
    </div>
  );
}
