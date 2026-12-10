import "server-only";
import { Resend } from "resend";
import { unsubscribeUrl } from "@/lib/unsubscribe";
import { formatDesiredDate, type CustomOrderChange } from "@/lib/customOrderChanges";

// =======================================================================
// Couche de NOTIFICATIONS, pensée pour rester modulaire.
//
// Aujourd'hui : un seul "canal" est branché -> l'email via Resend.
// Plus tard : il suffira d'ajouter un nouveau canal (ex: WebPushChannel)
// dans le tableau `channels` ci-dessous pour envoyer aussi des
// notifications Web Push (PWA), SANS toucher au reste du code (routes
// API, pages...) qui appelle uniquement `notify(event)`.
//
// IMPORTANT : chaque destinataire (producteur / client) reçoit un email
// envoyé dans un appel SÉPARÉ à Resend. Si on les groupe dans un seul
// envoi (un seul "to" avec plusieurs adresses), un problème sur UNE
// adresse (ex: domaine d'envoi non vérifié, adresse invalide) fait
// échouer l'envoi en entier -- y compris pour l'autre destinataire.
// En les séparant, chaque email réussit ou échoue indépendamment.
// =======================================================================

export type NotificationEvent =
  | {
      type: "nouvelle_commande_stock";
      recipeName: string;
      quantity: number;
      customerName: string;
      customerEmail?: string | null;
    }
  | {
      type: "nouvelle_demande_sur_commande";
      recipeName: string;
      quantity: number;
      // Demande portant sur plusieurs goûts (une ligne par goût) : un seul
      // email récapitule l'ensemble. Absent = un seul goût (recipeName/quantity).
      items?: { recipeName: string; quantity: number }[];
      desiredDate?: string | null;
      customerName: string;
      customerEmail?: string | null;
    }
  | {
      type: "commande_personnalisee_validee" | "commande_personnalisee_refusee";
      recipeName: string;
      customerEmail?: string | null;
      adminNote?: string;
      // Validation d'une demande modifiée par le producteur : ce qui a changé
      // par rapport à la demande initiale, et la commande telle que validée.
      changes?: CustomOrderChange[];
      quantity?: number;
      desiredDate?: string | null;
    }
  | {
      // Un client vient de créer son compte (« Mon compte ») : le producteur
      // associe son adresse au nom utilisé dans ses commandes précédentes.
      type: "nouveau_compte_client";
      email: string;
    }
  | {
      // Demande "sur commande" honorée : les bouteilles sont prêtes.
      type: "commande_sur_commande_prete";
      recipeName: string;
      quantity: number;
      customerName: string;
      customerEmail?: string | null;
    };

export interface NotificationChannel {
  name: string;
  send(event: NotificationEvent): Promise<void>;
}

// -----------------------------------------------------------------------
// Canal EMAIL (Resend) - actif par défaut.
// Nécessite RESEND_API_KEY + RESEND_FROM_EMAIL + ADMIN_NOTIFICATION_EMAIL
// dans .env.local. Si absents, le canal se contente d'un log (pas de crash).
//
// ATTENTION : avec l'adresse d'essai onboarding@resend.dev (domaine non
// vérifié dans Resend), l'envoi vers de vrais destinataires n'est PAS
// fiable. Vérifie ton propre nom de domaine dans Resend (Domains > Add
// domain) et utilise une adresse comme contact@tondomaine.fr dans
// RESEND_FROM_EMAIL dès que possible -- voir GUIDE_DEMARRAGE.md.
// -----------------------------------------------------------------------
const resendApiKey = process.env.RESEND_API_KEY;
const resend = resendApiKey ? new Resend(resendApiKey) : null;
const rawFromEmail = process.env.RESEND_FROM_EMAIL ?? "onboarding@resend.dev";
// Nom d'expéditeur affiché ("YMCA Kombucha") plutôt qu'une adresse nue :
// meilleur pour la confiance des destinataires ET pour les filtres anti-spam.
const fromEmail = rawFromEmail.includes("<") ? rawFromEmail : `YMCA Kombucha <${rawFromEmail}>`;
const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
// Adresse de réponse OPTIONNELLE (variable RESEND_REPLY_TO). Elle doit être
// sur le même domaine que l'expéditeur (ex: contact@ymcakombucha.com) :
// un Reply-To vers une messagerie gratuite (Gmail...) alors que le mail
// part d'un autre domaine est fortement pénalisé par les anti-spam
// (règle SpamAssassin FREEMAIL_FORGED_REPLYTO, -2.5 points).
const replyTo = process.env.RESEND_REPLY_TO || undefined;

// Version texte brut générée à partir du HTML : un email "HTML seul" est
// un signal négatif pour les filtres anti-spam.
function htmlToText(html: string): string {
  return html
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, "$2 : $1")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type Message = { to: string; subject: string; html: string };

function buildMessages(event: NotificationEvent): Message[] {
  const messages: Message[] = [];

  switch (event.type) {
    case "nouvelle_commande_stock": {
      if (adminEmail) {
        messages.push({
          to: adminEmail,
          subject: `Nouvelle commande : ${event.recipeName} x${event.quantity}`,
          html: `<p>Commande confirmée pour <strong>${event.customerName}</strong></p>
                 <p>${event.quantity} x ${event.recipeName}</p>`,
        });
      }
      if (event.customerEmail) {
        messages.push({
          to: event.customerEmail,
          subject: `Commande confirmée : ${event.recipeName} x${event.quantity}`,
          html: `<p>Merci ${event.customerName} ! Ta commande de ${event.quantity} x ${event.recipeName} est confirmée.</p>
                 <p>Pense à venir la récupérer sous 7 jours.</p>`,
        });
      }
      break;
    }
    case "nouvelle_demande_sur_commande": {
      const items =
        event.items && event.items.length > 0
          ? event.items
          : [{ recipeName: event.recipeName, quantity: event.quantity }];
      const multiple = items.length > 1;
      const listHtml = `<ul>${items
        .map((i) => `<li>${i.quantity} x ${escapeHtml(i.recipeName)}</li>`)
        .join("")}</ul>`;
      if (adminEmail) {
        messages.push({
          to: adminEmail,
          subject: `Nouvelle demande "sur commande" de ${event.customerName}`,
          html: multiple
            ? `<p><strong>${escapeHtml(event.customerName)}</strong> demande :</p>${listHtml}
               ${event.desiredDate ? `<p>Date souhaitée : ${event.desiredDate}</p>` : ""}`
            : `<p><strong>${event.customerName}</strong> demande ${event.quantity} x ${event.recipeName}</p>
               ${event.desiredDate ? `<p>Date souhaitée : ${event.desiredDate}</p>` : ""}`,
        });
      }
      if (event.customerEmail) {
        messages.push({
          to: event.customerEmail,
          subject: multiple
            ? `Ta demande "sur commande" a bien été reçue`
            : `Ta demande "${event.recipeName}" a bien été reçue`,
          html: multiple
            ? `<p>Merci ${escapeHtml(event.customerName)} ! Ta demande a bien été reçue :</p>${listHtml}
               <p>Elle est en attente de validation manuelle, tu recevras un email dès que c'est fait.</p>`
            : `<p>Merci ${event.customerName} ! Ta demande de ${event.quantity} x ${event.recipeName} a bien été reçue.</p>
               <p>Elle est en attente de validation manuelle, tu recevras un email dès que c'est fait.</p>`,
        });
      }
      break;
    }
    case "commande_personnalisee_validee":
    case "commande_personnalisee_refusee": {
      if (event.customerEmail) {
        const validee = event.type === "commande_personnalisee_validee";
        // Récapitulatif des modifications convenues avec le client (si la
        // demande a été modifiée avant validation).
        const changesHtml =
          validee && event.changes && event.changes.length > 0
            ? `<p>Suite à notre échange, voici ce qui a été modifié par rapport à ta demande initiale :</p>
               <ul>${event.changes
                 .map(
                   (c) =>
                     `<li>${escapeHtml(c.label)} : ${escapeHtml(c.before)} → <strong>${escapeHtml(c.after)}</strong></li>`
                 )
                 .join("")}</ul>
               <p>Ta commande validée : ${event.quantity ?? ""} x ${escapeHtml(event.recipeName)}${
                 event.desiredDate !== undefined ? `, date souhaitée : ${escapeHtml(formatDesiredDate(event.desiredDate))}` : ""
               }.</p>`
            : "";
        messages.push({
          to: event.customerEmail,
          subject: validee
            ? `Ta commande "${event.recipeName}" est validée !`
            : `À propos de ta demande "${event.recipeName}"`,
          html: `<p>${validee ? "Bonne nouvelle, ta demande a été validée." : "Ta demande n'a malheureusement pas pu être validée."}</p>
                 ${changesHtml}
                 ${event.adminNote ? `<p>${event.adminNote}</p>` : ""}`,
        });
      }
      break;
    }
    case "nouveau_compte_client": {
      if (adminEmail) {
        const siteUrl = process.env.SITE_URL ?? "https://ymcakombucha.com";
        messages.push({
          to: adminEmail,
          subject: `Nouveau compte client : ${event.email}`,
          html: `<p>Un client vient de créer son compte : <strong>${escapeHtml(event.email)}</strong>.</p>
                 <p>Associe cette adresse au nom que tu avais noté dans ses commandes précédentes, pour qu'il retrouve son historique et ses statistiques :</p>
                 <p><a href="${siteUrl}/admin/comptes">Ouvrir « Comptes clients »</a></p>`,
        });
      }
      break;
    }
    case "commande_sur_commande_prete": {
      if (event.customerEmail) {
        messages.push({
          to: event.customerEmail,
          subject: `Ta commande "${event.recipeName}" est prête !`,
          html: `<p>Bonne nouvelle ${event.customerName} : tes ${event.quantity} x ${event.recipeName} sont prêtes !</p>
                 <p>Pense à venir les récupérer sous 7 jours.</p>`,
        });
      }
      break;
    }
  }

  return messages;
}

const emailChannel: NotificationChannel = {
  name: "email",
  async send(event) {
    if (!resend) {
      console.log("[notifications:email] RESEND_API_KEY absent, notification ignorée:", event);
      return;
    }
    const messages = buildMessages(event);
    if (messages.length === 0) return;

    await Promise.all(
      messages.map(async (message) => {
        try {
          const { error } = await resend.emails.send({
            from: fromEmail,
            to: [message.to],
            replyTo,
            subject: message.subject,
            html: message.html,
            text: htmlToText(message.html),
          });
          if (error) {
            // On ne bloque jamais une commande à cause d'un email qui échoue,
            // mais on log l'erreur précise renvoyée par Resend (visible dans
            // les logs Vercel) pour pouvoir diagnostiquer (ex: domaine non
            // vérifié, adresse invalide...).
            console.error(`[notifications:email] échec d'envoi à ${message.to}:`, error);
          }
        } catch (err) {
          console.error(`[notifications:email] échec d'envoi à ${message.to}:`, err);
        }
      })
    );
  },
};

// -----------------------------------------------------------------------
// Canal WEB PUSH (PWA) - PLACEHOLDER pour une prochaine itération.
// Pour l'activer : implémenter send() (ex: avec la lib `web-push`),
// stocker les abonnements push des utilisateurs en base, puis ajouter
// `pushChannel` au tableau `channels` plus bas. Aucune autre partie du
// code n'a besoin de changer.
// -----------------------------------------------------------------------
// const pushChannel: NotificationChannel = {
//   name: "web-push",
//   async send(event) {
//     // TODO: envoyer une notification push aux abonnés concernés
//   },
// };

const channels: NotificationChannel[] = [emailChannel /*, pushChannel */];

export async function notify(event: NotificationEvent): Promise<void> {
  await Promise.all(channels.map((c) => c.send(event)));
}

// -----------------------------------------------------------------------
// DIFFUSION "nouveau stock disponible" : envoyée manuellement par le
// producteur à toute la liste d'abonnés (voir /api/subscribe et la table
// `subscribers`). Simple invitation à aller voir le site, sans détailler
// le stock dans le contenu du message.
//
// On utilise l'API "batch" de Resend (jusqu'à 100 emails par appel), ce
// qui correspond justement à la limite du plan gratuit (100 emails/jour) :
// une diffusion complète tient dans un seul quota journalier tant que la
// liste d'abonnés ne dépasse pas 100 personnes.
// -----------------------------------------------------------------------
const BATCH_SIZE = 100;

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

// Echappe le minimum necessaire pour inserer sans risque un texte libre
// (saisi par le producteur) dans le HTML de l'email.
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function sendStockAvailableBroadcast(
  emails: string[],
  siteUrl: string,
  customMessage?: string | null
): Promise<{ sent: number }> {
  if (!resend) {
    console.log("[notifications:email] RESEND_API_KEY absent, diffusion ignorée.");
    return { sent: 0 };
  }
  if (emails.length === 0) {
    return { sent: 0 };
  }

  const trimmedMessage = customMessage?.trim();
  // Le message custom (annonce de nouveaux gouts, pause de production...)
  // est affiche tel quel avant l'invitation standard a consulter la
  // boutique, avec les retours a la ligne preserves.
  const messageHtml = trimmedMessage
    ? `<p style="white-space:pre-line">${escapeHtml(trimmedMessage)}</p>`
    : "";

  let sent = 0;
  for (const batch of chunk(emails, BATCH_SIZE)) {
    try {
      const { error } = await resend.batch.send(
        batch.map((email) => {
          const unsubUrl = unsubscribeUrl(email, siteUrl);
          const html = `<p>Du nouveau kombucha vient d'arriver en stock !</p>
                 ${messageHtml}
                 <p><a href="${siteUrl}">Va jeter un œil à la boutique</a> avant qu'il n'y en ait plus.</p>
                 <p style="margin-top:24px;font-size:12px;color:#888888">
                   <a href="${unsubUrl}">Se désinscrire de ces alertes</a>
                 </p>`;
          return {
            from: fromEmail,
            to: [email],
            replyTo,
            subject: "Nouveau stock de kombucha disponible !",
            html,
            text: htmlToText(html),
            // Désinscription "en un clic" (RFC 8058) exigée par Gmail/Yahoo
            // pour les envois groupés : affiche leur propre bouton
            // "Se désabonner" et évite le classement en spam.
            headers: {
              "List-Unsubscribe": `<${unsubUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          };
        })
      );
      if (error) {
        console.error("[notifications:email] échec de la diffusion", error);
      } else {
        sent += batch.length;
      }
    } catch (err) {
      console.error("[notifications:email] échec de la diffusion", err);
    }
  }

  return { sent };
}

// -----------------------------------------------------------------------
// EMAIL DE BIENVENUE : envoyé une seule fois, juste après l'inscription
// aux alertes. Le site invite la personne à vérifier qu'il est bien arrivé
// en boîte principale ; si ce n'est pas le cas, le mail lui-même (et le
// site) expliquent comment le sortir des spams / promotions. Les gestes
// "non spam" et "ajout aux contacts" apprennent à sa messagerie à laisser
// passer les futures alertes de stock.
// -----------------------------------------------------------------------
export async function sendWelcomeEmail(email: string, siteUrl: string): Promise<void> {
  if (!resend) {
    console.log("[notifications:email] RESEND_API_KEY absent, email de bienvenue ignoré.");
    return;
  }
  const sender = rawFromEmail.replace(/^.*<|>$/g, "");
  const unsubUrl = unsubscribeUrl(email, siteUrl);
  const html = `<p>Bienvenue ! Ton inscription aux alertes de YMCA Kombucha est bien enregistrée.</p>
                <p>Tu recevras un email à chaque arrivée de nouveau stock.</p>
                <p><strong>Pour être sûr(e) de ne rien rater :</strong></p>
                <p>1. Ajoute l'adresse ${sender} à tes contacts.<br>
                   2. Si ce mail est arrivé dans tes <strong>spams</strong>, clique sur « Signaler comme non-spam ».<br>
                   3. S'il est dans l'onglet <strong>Promotions</strong> de Gmail, fais-le glisser vers l'onglet <strong>Principale</strong> et accepte quand Gmail propose de le faire pour les prochains messages.</p>
                <p><a href="${siteUrl}">Voir la boutique</a></p>
                <p style="margin-top:24px;font-size:12px;color:#888888">
                  <a href="${unsubUrl}">Se désinscrire de ces alertes</a>
                </p>`;
  try {
    const { error } = await resend.emails.send({
      from: fromEmail,
      to: [email],
      replyTo,
      subject: "Bienvenue chez YMCA Kombucha",
      html,
      text: htmlToText(html),
      headers: {
        "List-Unsubscribe": `<${unsubUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
    if (error) console.error(`[notifications:email] échec du mail de bienvenue à ${email}:`, error);
  } catch (err) {
    console.error(`[notifications:email] échec du mail de bienvenue à ${email}:`, err);
  }
}

// -----------------------------------------------------------------------
// FORMULAIRE DE CONTACT (page /contact)
// - au producteur : le message, avec "Répondre" qui va directement à
//   l'auteur (Reply-To = son adresse) ;
// - à l'auteur : accusé de réception avec une copie de son message.
// -----------------------------------------------------------------------
export async function sendContactMessage(input: {
  name: string;
  email: string;
  message: string;
}): Promise<{ ok: boolean }> {
  if (!resend || !adminEmail) {
    console.log("[notifications:email] RESEND_API_KEY ou ADMIN_NOTIFICATION_EMAIL absent, message de contact ignoré.");
    return { ok: false };
  }
  const name = escapeHtml(input.name);
  const email = escapeHtml(input.email);
  const messageHtml = `<p style="white-space:pre-line;border-left:3px solid #7a8450;padding-left:10px">${escapeHtml(input.message)}</p>`;

  const adminHtml = `<p>Nouveau message de <strong>${name || "(nom non renseigné)"}</strong> (${email}) via le formulaire de contact :</p>
                     ${messageHtml}
                     <p>Clique sur « Répondre » pour lui écrire directement.</p>`;
  const authorHtml = `<p>Bonjour${name ? ` ${name}` : ""},</p>
                      <p>Ton message a bien été envoyé à YMCA Kombucha. Je te réponds dès que possible.</p>
                      <p>Pour rappel, voici ce que tu as écrit :</p>
                      ${messageHtml}`;

  const toAdmin = await resend.emails.send({
    from: fromEmail,
    to: [adminEmail],
    replyTo: input.email,
    subject: `Message de contact : ${input.name || input.email}`,
    html: adminHtml,
    text: htmlToText(adminHtml),
  });
  if (toAdmin.error) {
    console.error("[notifications:email] échec du message de contact (producteur):", toAdmin.error);
    return { ok: false };
  }

  const toAuthor = await resend.emails.send({
    from: fromEmail,
    to: [input.email],
    replyTo,
    subject: "Ton message à YMCA Kombucha a bien été envoyé",
    html: authorHtml,
    text: htmlToText(authorHtml),
  });
  if (toAuthor.error) {
    // Le producteur a bien reçu le message : on ne bloque pas pour l'accusé.
    console.error(`[notifications:email] échec de l'accusé de réception à ${input.email}:`, toAuthor.error);
  }
  return { ok: true };
}

// -----------------------------------------------------------------------
// CONNEXION CLIENT (espace « Mon compte ») : un lien à usage unique, valable
// quelques minutes, et un code à 6 chiffres équivalent (utile dans l'appli
// installée sur iPhone, où un lien s'ouvrirait dans Safari et non dans l'appli).
// -----------------------------------------------------------------------
export async function sendLoginEmail(
  email: string,
  link: string,
  code: string,
  validMinutes: number,
  isNewAccount = false
): Promise<void> {
  if (!resend) {
    console.log("[notifications:email] RESEND_API_KEY absent, email de connexion ignoré.");
    return;
  }
  // Première connexion = création du compte : on prévient que l'historique des
  // commandes passées apparaît après l'association faite à la main par le producteur.
  const welcomeNote = isNewAccount
    ? `<p>C'est ta première connexion, bienvenue ! Si tu as déjà passé commande auprès de moi, ton historique et tes statistiques seront visibles sur ton compte <strong>sous 24 h</strong> : le temps pour moi de relier tes commandes précédentes à cette adresse.</p>`
    : "";
  const html = `<p>Bonjour,</p>
                ${welcomeNote}
                <p>Voici ton lien pour te connecter à ton espace YMCA Kombucha :</p>
                <p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#7a8450;color:#ffffff;border-radius:999px;text-decoration:none">Me connecter</a></p>
                <p>Ce lien est valable ${validMinutes} minutes et ne fonctionne qu'une seule fois.</p>
                <p>Tu utilises l'appli installée sur ton téléphone ? Saisis plutôt ce code dans la page de connexion : <strong style="font-size:18px;letter-spacing:2px">${code}</strong></p>
                <p style="font-size:12px;color:#888888">Si tu n'as pas demandé ce lien, ignore simplement ce message : personne ne peut se connecter sans lui.</p>`;
  try {
    const { error } = await resend.emails.send({
      from: fromEmail,
      to: [email],
      replyTo,
      subject: "Ton lien de connexion à YMCA Kombucha",
      html,
      text: htmlToText(html),
    });
    if (error) console.error(`[notifications:email] échec du mail de connexion à ${email}:`, error);
  } catch (err) {
    console.error(`[notifications:email] échec du mail de connexion à ${email}:`, err);
  }
}
