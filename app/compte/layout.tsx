import type { Metadata } from "next";

// L'espace client est personnel : il ne doit pas apparaître dans les moteurs de recherche.
export const metadata: Metadata = {
  title: "Mon compte · YMCA Kombucha",
  robots: { index: false, follow: false },
};

export default function CompteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
