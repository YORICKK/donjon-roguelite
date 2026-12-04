// Backend Firebase : auth (invité anonyme ou compte Google), Realtime Database pour les salons
// (temps réel), Firestore pour les profils joueurs (inventaire persistant, niveaux débloqués).
import { initializeApp } from 'firebase/app';
import {
  getAuth, signInAnonymously, GoogleAuthProvider, linkWithPopup, signInWithPopup, signInWithCredential,
  signInWithRedirect, linkWithRedirect, getRedirectResult, signOut,
} from 'firebase/auth';
import { getDatabase, ref, onValue, update, get, set, onDisconnect, serverTimestamp } from 'firebase/database';
import { getFirestore, doc, getDoc, setDoc, addDoc, collection, query, orderBy, limit, getDocs, where, updateDoc } from 'firebase/firestore';

const env = import.meta.env;
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.databaseURL && firebaseConfig.projectId);

let app, auth, db, fs;
function ensure() {
  if (!app) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    auth.languageCode = 'fr';
    db = getDatabase(app);
    fs = getFirestore(app);
  }
}

/** Utilisateur déjà connecté (session mémorisée) ou nouvel invité anonyme. */
async function currentOrAnonymous() {
  ensure();
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  return (await signInAnonymously(auth)).user;
}

const describe = (user) => user && {
  uid: user.uid,
  google: !user.isAnonymous && user.providerData.some((p) => p.providerId === 'google.com'),
  email: user.email || null,
  displayName: user.displayName || null,
};

export const firebaseLobbies = {
  mode: 'firebase',
  async exists(code) {
    ensure();
    return (await get(ref(db, `lobbies/${code}/hostUid`))).exists();
  },
  async create(code, data) {
    ensure();
    await set(ref(db, `lobbies/${code}`), { ...data, createdAt: serverTimestamp() });
  },
  subscribe(code, cb) {
    ensure();
    return onValue(ref(db, `lobbies/${code}`), (snap) => cb(snap.val()));
  },
  async update(code, patch) {
    ensure();
    await update(ref(db, `lobbies/${code}`), patch);
  },
  setupPresence(code, uid) {
    ensure();
    const onlineRef = ref(db, `lobbies/${code}/players/${uid}/online`);
    // À chaque (re)connexion : on se remet « en ligne ». Sans ça, une coupure (appli en arrière-plan le temps
    // d'envoyer l'invitation…) laissait le joueur « hors ligne » pour toujours, et il démarrait la partie mort.
    const off = onValue(ref(db, '.info/connected'), (snap) => {
      if (!snap.val()) return;
      onDisconnect(onlineRef).set(false).then(() => set(onlineRef, true));
    });
    return () => { off(); onDisconnect(onlineRef).cancel(); };
  },
};

/** Classement du mode infini (Firestore, une ligne par joueur : son meilleur étage). */
export const firebaseLeaderboard = {
  /** Défi du jour : une ligne par joueur et par jour (son meilleur étage). */
  async submitDaily(day, uid, entry) {
    ensure();
    const ref = doc(fs, 'daily', day, 'scores', uid);
    const old = await getDoc(ref).catch(() => null);
    if (old?.exists() && (old.data().depth || 0) >= entry.depth) return;
    await setDoc(ref, { ...entry, at: Date.now() });
  },
  async topDaily(day, n = 20) {
    ensure();
    const snap = await getDocs(query(collection(fs, 'daily', day, 'scores'), orderBy('depth', 'desc'), limit(n)));
    return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  },
  async submit(uid, entry) {
    ensure();
    await setDoc(doc(fs, 'leaderboard', uid), { ...entry, at: Date.now() });
  },
  async top(n = 20) {
    ensure();
    const snap = await getDocs(query(collection(fs, 'leaderboard'), orderBy('depth', 'desc'), limit(n)));
    return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  },
};

/**
 * Raids asynchrones : chaque maître publie les donjons de ses 3 dernières nuits tenues par partie
 * (dungeons/{uid}_{partie}_{nuit mod 3}) ; un attaquant y envoie ses héros capturés, simule l'assaut chez lui
 * (déterministe), dépose le rapport (raids/{id}) pour le défenseur et marque le donjon vaincu (beaten).
 */
export const firebaseRaids = {
  async publish(id, dungeon) {
    ensure();
    await setDoc(doc(fs, 'dungeons', id), { ...dungeon, updatedAt: Date.now() });
  },
  async list(n = 20) {
    ensure();
    const snap = await getDocs(query(collection(fs, 'dungeons'), orderBy('updatedAt', 'desc'), limit(n)));
    // anciens donjons (un par joueur) : l'identifiant du document est l'uid du maître
    return snap.docs.map((d) => ({ id: d.id, uid: d.data().uid || d.id, ...d.data() }));
  },
  async beat(id, by) {
    ensure();
    await updateDoc(doc(fs, 'dungeons', id), { beaten: true, beatenBy: by, beatenAt: Date.now() });
  },
  async report(raid) {
    ensure();
    const ref = await addDoc(collection(fs, 'raids'), { ...raid, at: Date.now() });
    return ref.id;
  },
  async reportsFor(uid, n = 20) {
    ensure();
    // pas d'index composite : on filtre sur le défenseur et on trie ici
    const snap = await getDocs(query(collection(fs, 'raids'), where('defender', '==', uid), limit(60)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((x, y) => y.at - x.at).slice(0, n);
  },
};

export const firebaseProfiles = {
  mode: 'firebase',
  googleAvailable: true,
  async signIn() {
    return (await currentOrAnonymous()).uid;
  },
  /** Compte déjà mémorisé sur cet appareil (sans en créer), et fin d'une éventuelle redirection Google. */
  async account() {
    ensure();
    await auth.authStateReady();
    // Retour d'une redirection Google (repli quand la fenêtre est bloquée)
    const before = auth.currentUser;
    const previousProfile = before?.isAnonymous ? await this.load(before.uid).catch(() => null) : null;
    try {
      await getRedirectResult(auth);
    } catch (e) {
      if (e.code === 'auth/credential-already-in-use') {
        // Ce compte Google existait déjà : on bascule dessus, l'appelant fusionne la progression de l'invité.
        const res = await signInWithCredential(auth, GoogleAuthProvider.credentialFromError(e));
        return { ...describe(res.user), switched: true, previousProfile };
      }
      console.warn('Retour Google :', e.code);
    }
    return describe(auth.currentUser);
  },
  /**
   * Connexion Google. Si un invité est déjà connecté, son compte est « lié » à Google : même identifiant,
   * même progression. Si ce compte Google existait déjà ailleurs, on bascule dessus (`switched`) et
   * l'appelant fusionne la progression de l'invité.
   * À appeler directement depuis un clic (sinon le navigateur bloque la fenêtre Google).
   */
  async google() {
    ensure();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const user = auth.currentUser;
    const previousUid = user?.uid || null;
    try {
      const res = user?.isAnonymous ? await linkWithPopup(user, provider) : await signInWithPopup(auth, provider);
      return { ...describe(res.user), previousUid, switched: false };
    } catch (e) {
      if (e.code === 'auth/credential-already-in-use') {
        const cred = GoogleAuthProvider.credentialFromError(e);
        const res = await signInWithCredential(auth, cred);
        return { ...describe(res.user), previousUid, switched: true };
      }
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
        // Repli : redirection vers Google (la page se recharge ensuite)
        if (user?.isAnonymous) await linkWithRedirect(user, provider);
        else await signInWithRedirect(auth, provider);
        return null;
      }
      throw e;
    }
  },
  async signOut() {
    ensure();
    await signOut(auth);
  },
  async load(uid) {
    ensure();
    const snap = await getDoc(doc(fs, 'players', uid));
    return snap.exists() ? snap.data() : null;
  },
  async save(uid, profile) {
    ensure();
    await setDoc(doc(fs, 'players', uid), { ...profile, updatedAt: Date.now() }, { merge: true });
  },
};
