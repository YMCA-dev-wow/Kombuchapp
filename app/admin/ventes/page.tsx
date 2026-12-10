"use client";

import { useEffect, useState } from "react";
import type { Order, Recipe } from "@/lib/types";
import { PendingCustomOrders } from "@/components/admin/PendingCustomOrders";
import { RecipeNameSelect } from "@/components/RecipeNameSelect";

function toDateInputValue(iso: string): string {
  return iso.slice(0, 10);
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

type EditableFields = {
  recipeName: string;
  quantity: number;
  customerName: string;
  createdAt: string;
  orderType: "vendu" | "donne";
  unitAmount: number | null;
  deliveryStatus: "a_livrer" | "livree";
  pickupStatus: "a_recuperer" | "recuperee";
};

// Filtres combinables : à l'intérieur d'un même groupe, une commande doit
// correspondre à AU MOINS UNE option cochée (OU) ; entre groupes, elle doit
// satisfaire TOUS les groupes actifs (ET). Ex : "À récupérer" + "Vendues" =
// commandes vendues dont la bouteille n'est pas encore revenue. La liste ne
// contient que les commandes livrées : les commandes à livrer sont dans la
// zone « À honorer ».
type FilterKey =
  | "a_recuperer" | "recuperee"
  | "vendu" | "donne"
  | "site" | "admin" | "sur_commande";

const FILTER_GROUPS: { label: string; options: { key: FilterKey; label: string }[] }[] = [
  { label: "Bouteille", options: [{ key: "a_recuperer", label: "À récupérer" }, { key: "recuperee", label: "Récupérées" }] },
  { label: "Type", options: [{ key: "vendu", label: "Vendues" }, { key: "donne", label: "Offertes" }] },
  {
    label: "Origine",
    options: [
      { key: "site", label: "Site" },
      { key: "admin", label: "Saisie manuelle" },
      { key: "sur_commande", label: "Sur commande" },
    ],
  },
];

// Une bouteille ne peut être "à récupérer" (ou "récupérée") qu'une fois la
// commande livrée : avant livraison, le statut bouteille n'a pas de sens.
function effectivePickup(order: Pick<Order, "delivery_status" | "pickup_status">) {
  return order.delivery_status === "livree" ? order.pickup_status : null;
}

function matchesKey(order: Order, key: FilterKey): boolean {
  switch (key) {
    case "a_recuperer":
    case "recuperee":
      return effectivePickup(order) === key;
    case "vendu":
    case "donne":
      return order.order_type === key;
    case "site":
    case "admin":
    case "sur_commande":
      return order.created_by === key;
  }
}

function customerKey(name: string): string {
  return name.trim().toLowerCase();
}

export default function AdminVentesPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [formRecipeId, setFormRecipeId] = useState<string>("");
  const [formRecipeName, setFormRecipeName] = useState("");
  const [formQuantity, setFormQuantity] = useState(1);
  const [formCustomerName, setFormCustomerName] = useState("");
  const [formDeliveryDate, setFormDeliveryDate] = useState("");
  const [formDate, setFormDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formType, setFormType] = useState<"vendu" | "donne">("vendu");
  const [formAmount, setFormAmount] = useState<number | "">("");
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFields, setEditFields] = useState<EditableFields | null>(null);
  const [activeFilters, setActiveFilters] = useState<Set<FilterKey>>(new Set());
  // Clients cochés (plusieurs possibles) ; vide = tous les clients.
  const [customerFilter, setCustomerFilter] = useState<Set<string>>(new Set());
  const [showCustomerPicker, setShowCustomerPicker] = useState(false);
  // Commandes cochées pour une modification groupée.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  // Tri de la liste : par date de commande, ou par date de livraison (les
  // commandes sans date de livraison restent à la fin).
  type SortOrder = "desc" | "asc" | "livraison_desc" | "livraison_asc";
  const SORT_STORAGE_KEY = "ventes-liste-tri";
  const SORT_VALUES: SortOrder[] = ["desc", "asc", "livraison_desc", "livraison_asc"];
  // Dernier tri choisi, retenu d'une ouverture à l'autre sur cet appareil.
  const [sortOrder, setSortOrder] = useState<SortOrder>(() => {
    try {
      const saved = typeof window !== "undefined" ? window.localStorage.getItem(SORT_STORAGE_KEY) : null;
      return SORT_VALUES.includes(saved as SortOrder) ? (saved as SortOrder) : "desc";
    } catch {
      return "desc";
    }
  });

  function changeSortOrder(next: SortOrder) {
    setSortOrder(next);
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, next);
    } catch {
      // Stockage indisponible (navigation privée…) : le choix ne sera juste pas retenu.
    }
  }

  function toggleCustomer(key: string) {
    setCustomerFilter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleFilter(key: FilterKey) {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function resetFilters() {
    setActiveFilters(new Set());
    setCustomerFilter(new Set());
  }

  async function loadAll() {
    setLoading(true);
    const [ordersRes, recipesRes] = await Promise.all([
      fetch("/api/admin/orders"),
      fetch("/api/admin/recipes"),
    ]);
    const ordersData = await ordersRes.json();
    const recipesData = await recipesRes.json();
    if (ordersRes.ok) setOrders(ordersData.orders);
    if (recipesRes.ok) setRecipes(recipesData.recipes);
    setLoading(false);
  }

  useEffect(() => {
    // Crée d'abord les livraisons des clients réguliers des 2 prochaines
    // semaines (idempotent), puis charge les ventes. Un échec de la création
    // ne doit jamais empêcher d'afficher les ventes.
    fetch("/api/admin/reguliers/generer", { method: "POST" })
      .catch(() => null)
      .finally(() => {
        loadAll();
      });
  }, []);

  // Un clic (ou un appui) hors de la liste des clients, ou la touche Échap,
  // referme le menu.
  useEffect(() => {
    if (!showCustomerPicker) return;
    function close(e: MouseEvent | TouchEvent) {
      const target = e.target as Element | null;
      if (target?.closest("[data-customer-picker]")) return;
      setShowCustomerPicker(false);
    }
    function closeOnEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setShowCustomerPicker(false);
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [showCustomerPicker]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const recipeName = formRecipeId
      ? recipes.find((r) => r.id === formRecipeId)?.name ?? formRecipeName
      : formRecipeName;

    if (!recipeName.trim()) {
      setError("Choisis une recette ou saisis un nom de recette.");
      return;
    }

    const res = await fetch("/api/admin/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipeId: formRecipeId || null,
        recipeName,
        quantity: formQuantity,
        customerName: formCustomerName,
        createdAt: formDate,
        deliveryDate: formDeliveryDate || null,
        orderType: formType,
        unitAmount: formType === "vendu" && formAmount !== "" ? Number(formAmount) : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Erreur lors de la création.");
      return;
    }
    // Garde-fou : la date de livraison saisie doit se retrouver dans la commande
    // créée ; sinon on le dit clairement plutôt que de la perdre en silence.
    if (formDeliveryDate && data.order?.delivery_date !== formDeliveryDate) {
      window.alert(
        "La commande a été créée, mais sa date de livraison n'a pas été enregistrée. Renseigne-la avec « Modifier » dans la zone « À honorer »."
      );
    }

    setFormRecipeId("");
    setFormRecipeName("");
    setFormQuantity(1);
    setFormCustomerName("");
    setFormDeliveryDate("");
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormType("vendu");
    setFormAmount("");
    setShowForm(false);
    loadAll();
  }

  function startEditing(order: Order) {
    setEditingId(order.id);
    setEditFields({
      recipeName: order.recipe_name_snapshot,
      quantity: order.quantity,
      customerName: order.customer_name,
      createdAt: toDateInputValue(order.created_at),
      orderType: order.order_type,
      unitAmount: order.unit_amount,
      deliveryStatus: order.delivery_status,
      pickupStatus: order.pickup_status,
    });
  }

  async function handleSaveEdit(orderId: string) {
    if (!editFields) return;
    setBusyId(orderId);
    await fetch(`/api/admin/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipeName: editFields.recipeName,
        quantity: editFields.quantity,
        customerName: editFields.customerName,
        createdAt: editFields.createdAt,
        orderType: editFields.orderType,
        unitAmount: editFields.orderType === "donne" ? null : editFields.unitAmount,
        deliveryStatus: editFields.deliveryStatus,
        pickupStatus: editFields.pickupStatus,
      }),
    });
    setEditingId(null);
    setEditFields(null);
    await loadAll();
    setBusyId(null);
  }

  async function handleDelete(orderId: string) {
    const confirmed = window.confirm("Supprimer définitivement cette commande ? Cette action est irréversible.");
    if (!confirmed) return;
    setBusyId(orderId);
    await fetch(`/api/admin/orders/${orderId}`, { method: "DELETE" });
    await loadAll();
    setBusyId(null);
  }

  function matchesFilters(order: Order): boolean {
    if (customerFilter.size > 0 && !customerFilter.has(customerKey(order.customer_name))) return false;
    return FILTER_GROUPS.every((group) => {
      const active = group.options.filter((o) => activeFilters.has(o.key));
      return active.length === 0 || active.some((o) => matchesKey(order, o.key));
    });
  }

  // La liste du dessous est réservée aux commandes livrées ; celles à livrer
  // sont dans la zone « À honorer ».
  const deliveredOrders = orders.filter((o) => o.delivery_status === "livree");

  // Liste des clients (sans doublons, insensible à la casse) pour le filtre.
  const customers = Array.from(
    new Map(
      deliveredOrders.map((o): [string, string] => [customerKey(o.customer_name), o.customer_name.trim()])
    ).entries()
  ).sort((a, b) => a[1].localeCompare(b[1], "fr"));

  const filtersActive = activeFilters.size > 0 || customerFilter.size > 0;

  // Tri par date de la commande (la plus récente d'abord par défaut).
  const visibleOrders = deliveredOrders
    .filter(matchesFilters)
    .sort((a, b) => {
      // Date de commande, plus récentes d'abord.
      const byOrderDate = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      if (sortOrder === "desc") return byOrderDate;
      if (sortOrder === "asc") return -byOrderDate;
      // Date de livraison : sans date = toujours à la fin ; à date égale, par date de commande.
      if (a.delivery_date && b.delivery_date && a.delivery_date !== b.delivery_date) {
        const ascending = a.delivery_date < b.delivery_date ? -1 : 1;
        return sortOrder === "livraison_asc" ? ascending : -ascending;
      }
      if (a.delivery_date && !b.delivery_date) return -1;
      if (!a.delivery_date && b.delivery_date) return 1;
      return byOrderDate;
    });

  // Seules les commandes cochées ET affichées sont modifiées : un filtre qui
  // cache une commande cochée ne doit jamais la laisser modifier par surprise.
  const selectedVisible = visibleOrders.filter((o) => selectedIds.has(o.id));

  type BulkAction = "a_livrer" | "recuperee" | "a_recuperer";

  const BULK_ACTIONS: { key: BulkAction; label: string }[] = [
    // Les commandes de la liste sont toutes livrées : "Remettre à livrer" les
    // renvoie dans la zone « À honorer ».
    { key: "a_livrer", label: "Remettre à livrer" },
    { key: "recuperee", label: "Bouteilles récupérées" },
    { key: "a_recuperer", label: "Bouteilles à récupérer" },
  ];

  // Applique la même modification à toutes les commandes cochées. Le statut
  // bouteille n'a de sens qu'après livraison : les commandes pas encore
  // livrées sont ignorées pour les actions "bouteille".
  async function handleBulk(action: BulkAction) {
    const isDeliveryAction = action === "a_livrer";
    const targets = selectedVisible.filter((o) => {
      if (action === "a_livrer") return o.delivery_status !== "a_livrer";
      return o.delivery_status === "livree" && o.pickup_status !== action;
    });
    const skipped = selectedVisible.length - targets.length;
    if (targets.length === 0) {
      window.alert(
        isDeliveryAction
          ? "Les commandes cochées sont déjà dans cet état."
          : "Rien à modifier : les commandes cochées sont déjà dans cet état, ou pas encore livrées."
      );
      return;
    }
    const label = BULK_ACTIONS.find((a) => a.key === action)?.label.toLowerCase();
    const bottles = targets.reduce((sum, o) => sum + o.quantity, 0);
    const note = skipped > 0 ? `\n(${skipped} commande(s) cochée(s) ignorée(s) : déjà dans cet état ou pas encore livrée(s).)` : "";
    if (!window.confirm(`${label} : ${targets.length} commande(s), ${bottles} bouteille(s) ?${note}`)) return;

    setBulkBusy(true);
    const body = isDeliveryAction ? { deliveryStatus: action } : { pickupStatus: action };
    const results = await Promise.all(
      targets.map((o) =>
        fetch(`/api/admin/orders/${o.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }).then((res) => res.ok)
      )
    );
    const failed = results.filter((ok) => !ok).length;
    if (failed > 0) window.alert(`${failed} commande(s) n'ont pas pu être mises à jour.`);
    setSelectedIds(new Set());
    await loadAll();
    setBulkBusy(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Ventes</h1>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground"
        >
          {showForm ? "Annuler" : "+ Commande manuelle"}
        </button>
      </div>

      {/* Suggestions de noms (clients déjà vus dans les commandes), partagées par le
          formulaire d'ajout et la modification d'une commande existante. */}
      <datalist id="customer-suggestions">
        {customers.map(([key, name]) => (
          <option key={key} value={name} />
        ))}
      </datalist>

      {showForm && (
        <form onSubmit={handleCreate} className="space-y-3 rounded-xl border border-border bg-white/60 p-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Recette</label>
            <select
              value={formRecipeId}
              onChange={(e) => setFormRecipeId(e.target.value)}
              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
            >
              <option value="">-- Recette hors catalogue (saisie libre) --</option>
              {/* Recettes du moment en premier, marquées d'une étoile. */}
              {[...recipes]
                .sort((a, b) => Number(b.is_featured) - Number(a.is_featured))
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.is_featured ? "★ " : ""}
                    {r.name}
                  </option>
                ))}
            </select>
            <p className="mt-1 text-xs text-muted">
              Une commande manuelle ne modifie jamais le stock et n&apos;envoie aucun email. Pour une commande prise
              dans le stock, passe par la boutique.
            </p>
          </div>
          {!formRecipeId && (
            <div>
              <label className="mb-1 block text-sm font-medium">Nom de la recette</label>
              <input
                value={formRecipeName}
                onChange={(e) => setFormRecipeName(e.target.value)}
                className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="flex gap-3">
            <div className="flex-1">
              <label className="mb-1 block text-sm font-medium">Quantité</label>
              <input
                type="number"
                min={1}
                value={formQuantity}
                onChange={(e) => setFormQuantity(Number(e.target.value))}
                className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
              />
            </div>
            <div className="flex-1">
              <label className="mb-1 block text-sm font-medium">Date de commande</label>
              <input
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Date de livraison prévue (optionnel)</label>
            <input
              type="date"
              value={formDeliveryDate}
              onChange={(e) => setFormDeliveryDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Client</label>
            <input
              value={formCustomerName}
              onChange={(e) => setFormCustomerName(e.target.value)}
              list="customer-suggestions"
              autoComplete="off"
              required
              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <label className="mb-1 block text-sm font-medium">Type</label>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value as "vendu" | "donne")}
                className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
              >
                <option value="vendu">Vendu</option>
                <option value="donne">Offert</option>
              </select>
            </div>
            {formType === "vendu" && (
              <div className="flex-1">
                <label className="mb-1 block text-sm font-medium">Montant encaissé (EUR)</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>

          {error && <p className="text-sm text-danger">{error}</p>}
          <button className="w-full rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground">
            Ajouter la commande
          </button>
        </form>
      )}

      <PendingCustomOrders
        recipes={recipes}
        toDeliver={orders.filter((o) => o.status === "confirmee" && o.delivery_status === "a_livrer")}
        onHonored={loadAll}
      />

      {deliveredOrders.length > 0 && (
        <div className="space-y-3 rounded-xl border border-border bg-white/60 p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Trier par date"
              value={sortOrder}
              onChange={(e) => changeSortOrder(e.target.value as SortOrder)}
              className="rounded-lg border border-border bg-white px-2 py-1.5"
            >
              <option value="desc">Commande : récentes d&apos;abord</option>
              <option value="asc">Commande : anciennes d&apos;abord</option>
              <option value="livraison_desc">Livraison : récentes d&apos;abord</option>
              <option value="livraison_asc">Livraison : anciennes d&apos;abord</option>
            </select>
            <button
              type="button"
              data-customer-picker
              onClick={() => setShowCustomerPicker((v) => !v)}
              aria-expanded={showCustomerPicker}
              className={`min-w-0 flex-1 truncate rounded-lg border px-2 py-1.5 text-left ${
                customerFilter.size > 0 ? "border-accent bg-accent/10" : "border-border bg-white"
              }`}
            >
              {customerFilter.size === 0
                ? "Tous les clients"
                : `${customerFilter.size} client${customerFilter.size > 1 ? "s" : ""} sélectionné${customerFilter.size > 1 ? "s" : ""}`}{" "}
              {showCustomerPicker ? "▴" : "▾"}
            </button>
          </div>

          {showCustomerPicker && (
            <div data-customer-picker className="max-h-48 overflow-y-auto rounded-lg border border-border bg-white p-2">
              <button
                type="button"
                onClick={() => setCustomerFilter(new Set())}
                aria-pressed={customerFilter.size === 0}
                className={`mb-1 w-full rounded-full border px-2.5 py-1 text-left ${
                  customerFilter.size === 0 ? "border-accent bg-accent text-accent-foreground" : "border-border bg-white"
                }`}
              >
                Tous les clients
              </button>
              {customers.map(([key, name]) => (
                <label key={key} className="flex items-center gap-2 py-1">
                  <input type="checkbox" checked={customerFilter.has(key)} onChange={() => toggleCustomer(key)} />
                  <span className="min-w-0 truncate">{name}</span>
                </label>
              ))}
            </div>
          )}

          {FILTER_GROUPS.map((group) => (
            <div key={group.label} className="flex flex-wrap items-center gap-1.5">
              <span className="w-16 shrink-0 text-muted">{group.label}</span>
              {group.options.map((option) => {
                const on = activeFilters.has(option.key);
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => toggleFilter(option.key)}
                    aria-pressed={on}
                    className={`rounded-full border px-2.5 py-1 ${
                      on ? "border-accent bg-accent text-accent-foreground" : "border-border bg-white"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          ))}

          <div className="flex items-center justify-between text-muted">
            <span>
              {visibleOrders.length} commande{visibleOrders.length > 1 ? "s" : ""} ·{" "}
              {visibleOrders.reduce((sum, o) => sum + o.quantity, 0)} bouteille
              {visibleOrders.reduce((sum, o) => sum + o.quantity, 0) > 1 ? "s" : ""}
            </span>
            {filtersActive && (
              <button type="button" onClick={resetFilters} className="underline">
                Effacer les filtres
              </button>
            )}
          </div>

          {/* Modification groupée : coche des commandes (ou « Tout cocher » sur les
              commandes affichées, après avoir filtré par client par exemple). */}
          {visibleOrders.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(visibleOrders.map((o) => o.id)))}
                  className="underline"
                >
                  Tout cocher ({visibleOrders.length})
                </button>
                {selectedVisible.length > 0 && (
                  <button type="button" onClick={() => setSelectedIds(new Set())} className="underline">
                    Tout décocher
                  </button>
                )}
                <span className="text-muted">
                  {selectedVisible.length} cochée{selectedVisible.length > 1 ? "s" : ""}
                </span>
              </div>
              {selectedVisible.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {BULK_ACTIONS.map((a) => (
                    <button
                      key={a.key}
                      type="button"
                      onClick={() => handleBulk(a.key)}
                      disabled={bulkBusy}
                      className="rounded-full border border-accent bg-accent px-2.5 py-1 text-accent-foreground disabled:opacity-50"
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-muted">Chargement...</p>
      ) : deliveredOrders.length === 0 ? (
        <p className="text-sm text-muted">Aucune commande livrée pour le moment.</p>
      ) : visibleOrders.length === 0 ? (
        <p className="text-sm text-muted">Aucune commande ne correspond à ces filtres.</p>
      ) : (
        <div className="space-y-3">
          {visibleOrders.map((order) => (
            <div key={order.id} className="rounded-xl border border-border bg-white/60 p-4">
              {editingId === order.id && editFields ? (
                <div className="space-y-2">
                  <RecipeNameSelect
                    ariaLabel="Goût"
                    value={editFields.recipeName}
                    onChange={(name) => setEditFields({ ...editFields, recipeName: name })}
                    names={recipes.map((r) => r.name)}
                    featured={recipes.filter((r) => r.is_featured).map((r) => r.name)}
                    required
                  />
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      value={editFields.quantity}
                      onChange={(e) => setEditFields({ ...editFields, quantity: Number(e.target.value) })}
                      className="w-20 rounded-lg border border-border bg-white px-2 py-2 text-sm"
                    />
                    <input
                      value={editFields.customerName}
                      onChange={(e) => setEditFields({ ...editFields, customerName: e.target.value })}
                      list="customer-suggestions"
                      autoComplete="off"
                      className="flex-1 rounded-lg border border-border bg-white px-3 py-2 text-sm"
                    />
                    <input
                      type="date"
                      value={editFields.createdAt}
                      onChange={(e) => setEditFields({ ...editFields, createdAt: e.target.value })}
                      className="rounded-lg border border-border bg-white px-2 py-2 text-sm"
                    />
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={editFields.orderType}
                      onChange={(e) =>
                        setEditFields({ ...editFields, orderType: e.target.value as "vendu" | "donne" })
                      }
                      className="rounded-lg border border-border bg-white px-2 py-2 text-sm"
                    >
                      <option value="vendu">Vendu</option>
                      <option value="donne">Offert</option>
                    </select>
                    {editFields.orderType === "vendu" && (
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        placeholder="Montant (EUR)"
                        value={editFields.unitAmount ?? ""}
                        onChange={(e) =>
                          setEditFields({
                            ...editFields,
                            unitAmount: e.target.value === "" ? null : Number(e.target.value),
                          })
                        }
                        className="flex-1 rounded-lg border border-border bg-white px-2 py-2 text-sm"
                      />
                    )}
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={editFields.deliveryStatus}
                      onChange={(e) => {
                        const deliveryStatus = e.target.value as "a_livrer" | "livree";
                        // Repasser en "à livrer" remet le statut bouteille à zéro.
                        setEditFields({
                          ...editFields,
                          deliveryStatus,
                          pickupStatus: deliveryStatus === "a_livrer" ? "a_recuperer" : editFields.pickupStatus,
                        });
                      }}
                      className="flex-1 rounded-lg border border-border bg-white px-2 py-2 text-sm"
                    >
                      <option value="a_livrer">À livrer</option>
                      <option value="livree">Livrée</option>
                    </select>
                    {editFields.deliveryStatus === "livree" ? (
                      <select
                        value={editFields.pickupStatus}
                        onChange={(e) =>
                          setEditFields({ ...editFields, pickupStatus: e.target.value as "a_recuperer" | "recuperee" })
                        }
                        className="flex-1 rounded-lg border border-border bg-white px-2 py-2 text-sm"
                      >
                        <option value="a_recuperer">Bouteille à récupérer</option>
                        <option value="recuperee">Bouteille récupérée</option>
                      </select>
                    ) : (
                      <span className="flex flex-1 items-center px-2 text-xs text-muted">
                        Bouteille : après livraison
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleSaveEdit(order.id)}
                      disabled={busyId === order.id}
                      className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-50"
                    >
                      Enregistrer
                    </button>
                    <button
                      onClick={() => {
                        setEditingId(null);
                        setEditFields(null);
                      }}
                      className="rounded-full border border-border px-3 py-1.5 text-xs"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <input
                    type="checkbox"
                    aria-label="Cocher cette commande"
                    checked={selectedIds.has(order.id)}
                    onChange={() => toggleSelected(order.id)}
                    className="mt-1.5 h-4 w-4 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {order.recipe_name_snapshot} x{order.quantity}
                    </p>
                    <p className="text-sm text-muted">
                      {order.customer_name} · commandée le {formatDate(order.created_at)}
                      {order.delivery_date ? ` · livraison le ${formatDate(`${order.delivery_date}T12:00:00`)}` : ""}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {order.order_type === "vendu"
                        ? `Vendu${order.unit_amount ? ` · ${order.unit_amount} EUR` : ""}`
                        : "Offert"}
                      {" · "}
                      {order.created_by === "site"
                        ? "commande site"
                        : order.created_by === "sur_commande"
                          ? "sur commande"
                          : "saisie manuelle"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] ${
                          order.delivery_status === "livree"
                            ? "bg-accent/20 text-accent"
                            : "bg-muted/20 text-muted"
                        }`}
                      >
                        {order.delivery_status === "livree" ? "Livrée" : "À livrer"}
                      </span>
                      {effectivePickup(order) && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] ${
                            effectivePickup(order) === "recuperee"
                              ? "bg-accent/20 text-accent"
                              : "bg-muted/20 text-muted"
                          }`}
                        >
                          {effectivePickup(order) === "recuperee" ? "Bouteille récupérée" : "Bouteille à récupérer"}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      onClick={() => startEditing(order)}
                      className="rounded-full border border-border px-3 py-1.5 text-xs"
                    >
                      Modifier
                    </button>
                    <button
                      onClick={() => handleDelete(order.id)}
                      disabled={busyId === order.id}
                      className="rounded-full border border-danger px-3 py-1.5 text-xs text-danger disabled:opacity-50"
                    >
                      Supprimer
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
