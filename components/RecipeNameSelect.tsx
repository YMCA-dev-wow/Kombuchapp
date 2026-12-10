"use client";

import { useState } from "react";

const OTHER = "__autre__";

// Menu déroulant des goûts du catalogue (orthographe et ordre des mots
// garantis), avec une option « Autre » pour une saisie libre quand le goût
// demandé n'existe pas au catalogue. `value` est toujours le nom final.
// `featured` : les « recettes du moment » (celles que le producteur préfère
// voir commander) sont proposées en premier, dans un groupe à part.
// `emptyLabel` : libellé de l'option vide (par défaut « Choisis un goût »).
// `allowOther` : propose (ou non) la saisie libre « Autre ».
export function RecipeNameSelect({
  value,
  onChange,
  names,
  featured = [],
  required,
  disabled,
  ariaLabel,
  emptyLabel = "-- Choisis un goût --",
  allowOther = true,
  className = "w-full rounded-lg border border-border bg-white px-3 py-2 text-sm",
  otherPlaceholder = "Nom du goût",
}: {
  value: string;
  onChange: (name: string) => void;
  names: string[];
  featured?: string[];
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  emptyLabel?: string;
  allowOther?: boolean;
  className?: string;
  otherPlaceholder?: string;
}) {
  const match = names.find((n) => n.trim().toLowerCase() === value.trim().toLowerCase());
  // « Autre » est affiché si l'utilisateur l'a choisi, ou si le nom actuel
  // n'est pas dans le catalogue (ex : "miel" saisi à la main par un client).
  const [pickedOther, setPickedOther] = useState(false);
  const showOther = allowOther && (pickedOther || (value.trim() !== "" && !match));

  function handleSelect(selected: string) {
    if (selected === OTHER) {
      setPickedOther(true);
      if (match) onChange("");
    } else {
      setPickedOther(false);
      onChange(selected);
    }
  }

  const featuredNames = names.filter((n) => featured.includes(n));
  const otherNames = names.filter((n) => !featured.includes(n));
  const option = (name: string) => (
    <option key={name} value={name}>
      {name}
    </option>
  );

  return (
    <div className="space-y-2">
      <select
        aria-label={ariaLabel}
        value={showOther ? OTHER : (match ?? "")}
        onChange={(e) => handleSelect(e.target.value)}
        required={required}
        disabled={disabled}
        className={className}
      >
        <option value="">{emptyLabel}</option>
        {featuredNames.length > 0 ? (
          <>
            <optgroup label="★ Recettes du moment">{featuredNames.map(option)}</optgroup>
            <optgroup label="Autres goûts">{otherNames.map(option)}</optgroup>
          </>
        ) : (
          names.map(option)
        )}
        {allowOther && <option value={OTHER}>Autre (à préciser)</option>}
      </select>
      {showOther && (
        <input
          type="text"
          aria-label={ariaLabel ? `${ariaLabel} (précision)` : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={otherPlaceholder}
          required={required}
          disabled={disabled}
          className={className}
        />
      )}
    </div>
  );
}
