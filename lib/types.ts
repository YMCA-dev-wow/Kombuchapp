export type Recipe = {
  id: string;
  name: string;
  description: string;
  quantity: number;
  default_restock_quantity: number;
  active: boolean;
  // « Recette du moment » : mise en avant dans les listes de choix de goût.
  is_featured: boolean;
  created_at: string;
  updated_at: string;
};

export type Order = {
  id: string;
  recipe_id: string | null;
  recipe_name_snapshot: string;
  quantity: number;
  customer_name: string;
  customer_email: string | null;
  status: "confirmee" | "annulee";
  order_type: "vendu" | "donne";
  unit_amount: number | null;
  created_by: "site" | "admin" | "sur_commande";
  delivery_status: "a_livrer" | "livree";
  pickup_status: "a_recuperer" | "recuperee";
  // Bouteilles en seconde fermentation (repère du producteur, zone « À honorer »).
  in_f2: boolean;
  // Date de livraison prévue (AAAA-MM-JJ), optionnelle.
  delivery_date: string | null;
  // Commande créée automatiquement pour un client régulier (et sa date d'origine).
  recurring_id: string | null;
  recurring_date: string | null;
  // Qui a choisi le goût d'une livraison régulière (null = pas encore choisi).
  flavor_set_by: "client" | "admin" | null;
  created_at: string;
};

// Contenu d'une demande "sur commande" que le producteur peut modifier.
export type CustomOrderContent = {
  recipe_name: string;
  details: string;
  quantity: number;
  desired_date: string | null;
};

export type CustomOrder = {
  id: string;
  recipe_name: string;
  details: string;
  quantity: number;
  desired_date: string | null;
  // Demande telle que déposée par le client, renseignée dès la première
  // modification par le producteur (null = jamais modifiée).
  original_request: CustomOrderContent | null;
  customer_name: string;
  customer_email: string | null;
  status: "en_attente" | "validee" | "refusee" | "honoree";
  admin_note: string;
  order_id: string | null;
  honored_at: string | null;
  // Bouteilles en seconde fermentation (repère du producteur, zone « À honorer »).
  in_f2: boolean;
  created_at: string;
};

export type Subscriber = {
  id: string;
  email: string;
  created_at: string;
};

// Client régulier : prend chaque semaine une quantité fixe, le même jour.
export type RegularClient = {
  id: string;
  customer_name: string;
  quantity: number;
  // Jour de livraison ISO : 1 = lundi … 7 = dimanche.
  weekday: number;
  order_type: "vendu" | "donne";
  // Montant total de la livraison (comme pour une commande), optionnel.
  unit_amount: number | null;
  active: boolean;
  // Livraisons sautées (AAAA-MM-JJ) : elles ne sont jamais recréées.
  skipped_dates: string[];
  // Compte client rattaché (le client gère alors lui-même ses livraisons) et
  // auteur de la création.
  customer_id: string | null;
  created_by: "admin" | "client";
  customers?: { email: string; name: string | null } | null;
  created_at: string;
};

// Pause d'un client régulier : de start_date à end_date (null = sans fin).
export type RegularPause = {
  id: string;
  regular_id: string;
  start_date: string;
  end_date: string | null;
  created_by: "admin" | "client";
  created_at: string;
};
