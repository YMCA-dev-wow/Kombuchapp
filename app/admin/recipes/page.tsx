"use client";

import { useEffect, useState } from "react";
import type { CustomOrder, Recipe } from "@/lib/types";
import { findMatchingRecipe } from "@/lib/matchRecipe";

export default function AdminRecipesPage() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [openRequests, setOpenRequests] = useState<CustomOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [restockAmounts, setRestockAmounts] = useState<Record<string, number>>({});
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState(0);
  const [defaultRestockQuantity, setDefaultRestockQuantity] = useState(6);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");

  async function loadRecipes() {
    setLoading(true);
    const res = await fetch("/api/admin/recipes");
    const data = await res.json();
    if (res.ok) setRecipes(data.recipes);
    // Demandes "sur commande" pas encore honorées, pour avertir au moment
    // du réappro que ces bouteilles sont attendues.
    const reqRes = await fetch("/api/admin/commandes");
    const reqData = await reqRes.json();
    if (reqRes.ok) {
      setOpenRequests(
        (reqData.customOrders as CustomOrder[]).filter(
          (o) => o.status === "en_attente" || o.status === "validee"
        )
      );
    }
    setLoading(false);
  }

  function pendingFor(recipe: Recipe): { count: number; bottles: number } {
    const matching = openRequests.filter((o) => findMatchingRecipe(o.recipe_name, recipes)?.id === recipe.id);
    return { count: matching.length, bottles: matching.reduce((sum, o) => sum + o.quantity, 0) };
  }

  useEffect(() => {
    // Chargement initial des données au montage : cas d'usage explicitement
    // recommandé par React (fetch au mount), la règle react-hooks/set-state-in-effect
    // vise d'autres anti-patterns (état dérivé), pas celui-ci.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadRecipes();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/admin/recipes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, quantity, defaultRestockQuantity }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Erreur lors de la création.");
      return;
    }
    setName("");
    setDescription("");
    setQuantity(0);
    setDefaultRestockQuantity(6);
    setShowForm(false);
    loadRecipes();
  }

  function getRestockAmount(recipe: Recipe): number {
    return restockAmounts[recipe.id] ?? recipe.default_restock_quantity;
  }

  async function handleRestock(recipe: Recipe) {
    const amount = getRestockAmount(recipe);
    if (!amount || amount <= 0) return;

    setBusyId(recipe.id);
    await fetch(`/api/admin/recipes/${recipe.id}/restock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity: amount }),
    });
    await loadRecipes();
    setBusyId(null);
  }

  async function handleToggleActive(recipe: Recipe) {
    setBusyId(recipe.id);
    await fetch(`/api/admin/recipes/${recipe.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !recipe.active }),
    });
    await loadRecipes();
    setBusyId(null);
  }

  // « Recette du moment » : mise en avant dans toutes les listes de choix de goût.
  async function handleToggleFeatured(recipe: Recipe) {
    setBusyId(recipe.id);
    await fetch(`/api/admin/recipes/${recipe.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isFeatured: !recipe.is_featured }),
    });
    await loadRecipes();
    setBusyId(null);
  }

  function startEditing(recipe: Recipe) {
    setEditingId(recipe.id);
    setEditName(recipe.name);
    setEditDescription(recipe.description);
  }

  async function handleSaveEdit(recipe: Recipe) {
    setBusyId(recipe.id);
    await fetch(`/api/admin/recipes/${recipe.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: editName, description: editDescription }),
    });
    setEditingId(null);
    await loadRecipes();
    setBusyId(null);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Recettes</h1>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground"
        >
          {showForm ? "Annuler" : "+ Nouvelle recette"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="space-y-3 rounded-xl border border-border bg-white/60 p-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Nom</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="mb-1 block text-sm font-medium">Stock initial</label>
              <input
                type="number"
                min={0}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
              />
            </div>
            <div className="flex-1">
              <label className="mb-1 block text-sm font-medium">Réappro par défaut</label>
              <input
                type="number"
                min={1}
                value={defaultRestockQuantity}
                onChange={(e) => setDefaultRestockQuantity(Number(e.target.value))}
                className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button className="w-full rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground">
            Créer la recette
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-muted">Chargement...</p>
      ) : (
        <div className="space-y-3">
          {recipes.map((recipe) => (
            <div
              key={recipe.id}
              className={`rounded-xl border p-4 ${
                recipe.is_featured ? "border-amber-300 bg-amber-50" : "border-border bg-white/60"
              }`}
            >
              {editingId === recipe.id ? (
                <div className="space-y-2">
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
                  />
                  <input
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder="Description"
                    className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleSaveEdit(recipe)}
                      disabled={busyId === recipe.id}
                      className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-50"
                    >
                      Enregistrer
                    </button>
                    <button
                      onClick={() => setEditingId(null)}
                      className="rounded-full border border-border px-3 py-1.5 text-xs"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <button onClick={() => startEditing(recipe)} className="text-left">
                    <p className="font-medium underline decoration-dotted">
                      {recipe.is_featured && <span className="mr-1.5 no-underline">★</span>}
                      {recipe.name}
                    </p>
                    {recipe.is_featured && (
                      <p className="text-xs font-medium text-amber-800">Recette du moment</p>
                    )}
                    {recipe.description && (
                      <p className="text-xs text-muted">{recipe.description}</p>
                    )}
                    <p className="mt-0.5 text-xs text-muted">
                      {recipe.quantity} en stock · reappro +{recipe.default_restock_quantity} ·{" "}
                      {recipe.active ? "visible" : "masquée"}
                    </p>
                  </button>
                </div>
              )}

              {editingId !== recipe.id && pendingFor(recipe).count > 0 && (
                <p className="mt-2 rounded-lg bg-danger/10 px-2 py-1.5 text-xs text-danger">
                  ⚠ {pendingFor(recipe).count} demande{pendingFor(recipe).count > 1 ? "s" : ""} en attente pour ce
                  goût ({pendingFor(recipe).bottles} bouteille{pendingFor(recipe).bottles > 1 ? "s" : ""}) : pense à
                  les honorer (onglet Ventes) avant que la boutique ne les écoule.
                </p>
              )}

              {editingId !== recipe.id && (
                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    value={getRestockAmount(recipe)}
                    onChange={(e) =>
                      setRestockAmounts((prev) => ({
                        ...prev,
                        [recipe.id]: Number(e.target.value),
                      }))
                    }
                    aria-label={`Quantité à réapprovisionner pour ${recipe.name}`}
                    className="w-16 rounded-lg border border-border bg-white px-2 py-1.5 text-xs"
                  />
                  <button
                    onClick={() => handleRestock(recipe)}
                    disabled={busyId === recipe.id}
                    className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-50"
                  >
                    Remettre en stock
                  </button>
                  <button
                    onClick={() => handleToggleActive(recipe)}
                    disabled={busyId === recipe.id}
                    className="rounded-full border border-border px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    {recipe.active ? "Masquer" : "Activer"}
                  </button>
                  <button
                    onClick={() => handleToggleFeatured(recipe)}
                    disabled={busyId === recipe.id}
                    aria-pressed={recipe.is_featured}
                    className={`rounded-full border px-3 py-1.5 text-xs disabled:opacity-50 ${
                      recipe.is_featured
                        ? "border-amber-400 bg-amber-200 font-medium text-amber-900"
                        : "border-border"
                    }`}
                  >
                    {recipe.is_featured ? "★ Recette du moment" : "☆ Recette du moment"}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
