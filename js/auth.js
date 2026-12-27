import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { app } from "./firebase-config.js";

export const auth = getAuth(app);
const provider = new GoogleAuthProvider();

// Demande le choix du compte à chaque connexion (utile sur postes partagés en classe)
provider.setCustomParameters({
  prompt: "select_account"
});

/**
 * Ouvre la fenêtre de connexion Google.
 * Aucun domaine n'est affiché ni codé en dur côté HTML/JS.
 */
export async function loginWithGoogle() {
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

/**
 * Déconnecte proprement l'utilisateur courant.
 */
export async function logout() {
  await signOut(auth);
}

/**
 * Écoute les changements d'état d'authentification.
 * @param {(user: import("firebase/auth").User | null) => void} callback
 */
export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

/**
 * Traduit les erreurs Firestore/Auth en messages neutres
 * sans exposer le nom du domaine autorisé.
 */
export function getAuthErrorMessage(error) {
  const code = error?.code || "";
  console.error("[AuthError]", code, error);

  switch (code) {
    case "permission-denied":
      return "Accès refusé : utilisez votre compte établissement autorisé.";
    case "auth/popup-closed-by-user":
      return "Connexion annulée.";
    case "auth/popup-blocked":
      return "Fenêtre de connexion bloquée par le navigateur. Autorisez les popups pour ce site.";
    case "auth/unauthorized-domain":
      return "Domaine non autorisé dans Firebase Authentication.";
    case "auth/operation-not-allowed":
      return "Connexion Google non activée dans Firebase Authentication.";
    case "auth/network-request-failed":
      return "Problème réseau. Vérifiez la connexion et réessayez.";
    default:
      return code
        ? `Connexion impossible (${code}).`
        : "Impossible de vous connecter pour le moment.";
  }
}