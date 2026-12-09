import { LoginLinkButton } from "@/components/LoginLinkButton";

// Page d'arrivée du lien reçu par email (?token=...). Elle ne valide rien
// toute seule : voir LoginLinkButton.
export default async function ConnexionPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  if (!token) {
    return (
      <div className="space-y-3 py-6 text-center">
        <p className="text-lg font-medium">Lien incomplet</p>
        <a href="/compte" className="text-sm underline">
          Demander un nouveau lien de connexion
        </a>
      </div>
    );
  }
  return <LoginLinkButton token={token} />;
}
