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
          <a href="/decharge-responsabilite.pdf" download className="underline">
            Décharge de responsabilité (PDF)
          </a>
          <span className="px-2">&middot;</span>
          <Link href="/contact">Contact</Link>
          <span className="px-2">&middot;</span>
          <Link href="/compte">Mon compte</Link>
          <span className="px-2">&middot;</span>
          <Link href="/admin/login">Espace producteur</Link>
          <InstallAppLink />
        </footer>
      </body>
    </html>
  );
}
