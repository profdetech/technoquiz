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
  if (code === "permission-denied") {
    return "Accès refusé : utilisez votre compte établissement autorisé.";
  }
  if (code === "auth/popup-closed-by-user") {
    return "Connexion annulée.";
  }
  if (code === "auth/network-request-failed") {
    return "Problème réseau. Vérifiez la connexion et réessayez.";
  }
  return "Impossible de vous connecter pour le moment.";
}