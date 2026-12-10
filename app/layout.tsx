import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { InstallAppLink } from "@/components/InstallAppLink";
import "./globals.css";

export const metadata: Metadata = {
  title: "YMCA Kombucha",
  description: "Commande ton kombucha maison directement en ligne.",
  // Réglages pour l'appli installée sur iPhone (écran d'accueil).
  appleWebApp: {
    capable: true,
    title: "YMCA Kombucha",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#faf7f2",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <Header />
        <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">{children}</main>
        <footer className="mx-auto w-full max-w-md px-4 py-6 text-center text-xs text-muted">
          {/* Liens en flex-wrap : ils passent à la ligne entre eux, sans jamais se couper en deux
              ni déborder de l'écran (un texte sans espace entre les liens ne pouvait pas se casser). */}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <a href="/decharge-responsabilite.pdf" download className="whitespace-nowrap underline">
              Décharge de responsabilité (PDF)
            </a>
            <Link href="/contact" className="whitespace-nowrap">
              Contact
            </Link>
            <Link href="/compte" className="whitespace-nowrap">
              Mon compte
            </Link>
            <Link href="/admin/login" className="whitespace-nowrap">
              Espace producteur
            </Link>
          </div>
          <InstallAppLink />
        </footer>
      </body>
    </html>
  );
}
