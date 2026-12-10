"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountButton } from "@/components/AccountButton";

// En-tête sur deux lignes : titre + icône de compte, puis sélecteur en pilules
// Boutique / Sur commande (la page courante est en couleur).
export function Header() {
  const pathname = usePathname();
  const tabs = [
    { href: "/", label: "Boutique", active: pathname === "/" },
    { href: "/sur-commande", label: "Sur commande", active: pathname.startsWith("/sur-commande") },
  ];

  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto max-w-md px-4 py-3">
        <div className="flex items-center justify-between">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            YMCA Kombucha
          </Link>
          <AccountButton />
        </div>
        <nav className="mt-2.5 flex gap-1.5 rounded-full bg-border/50 p-1 text-sm">
          {tabs.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={tab.active ? "page" : undefined}
              className={`flex-1 rounded-full px-3 py-1.5 text-center ${
                tab.active ? "bg-accent text-accent-foreground" : "text-foreground/80"
              }`}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
