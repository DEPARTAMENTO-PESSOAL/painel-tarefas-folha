// Armazenamento real: Firebase Authentication + Cloud Firestore
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged,
  createUserWithEmailAndPassword, sendPasswordResetEmail,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, collection, doc, getDoc, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, where, writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { clean } from './model.js';

export function createStore(cfg) {
  const app = initializeApp(cfg);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const err = (e) => console.error(e);

  return {
    mode: 'firebase',
    onAuth(cb) {
      return onAuthStateChanged(auth, async (u) => {
        if (!u) return cb(null);
        try {
          const s = await getDoc(doc(db, 'usuarios', u.uid));
          cb(s.exists() ? { uid: u.uid, email: u.email, ...s.data() } : { uid: u.uid, email: u.email, semPerfil: true });
        } catch (e) { err(e); cb({ uid: u.uid, email: u.email, semPerfil: true }); }
      });
    },
    login: (email, senha) => signInWithEmailAndPassword(auth, email.trim(), senha),
    logout: () => signOut(auth),
    resetPassword: (email) => sendPasswordResetEmail(auth, email.trim()),

    subConfig: (cb) => onSnapshot(doc(db, 'config', 'geral'), (s) => cb(s.exists() ? s.data() : null), err),
    subUsers: (cb) => onSnapshot(collection(db, 'usuarios'), (s) => cb(s.docs.map((d) => ({ uid: d.id, ...d.data() }))), err),
    subTasks: (comp, cb) =>
      onSnapshot(query(collection(db, 'tarefas'), where('competencia', '==', comp)),
        (s) => cb(s.docs.map((d) => ({ docId: d.id, ...d.data() }))), err),
    subPend: (cb) => onSnapshot(collection(db, 'pendencias'), (s) => cb(s.docs.map((d) => ({ ...d.data() }))), err),

    setTask: (t) => setDoc(doc(db, 'tarefas', t.docId), clean(t)),
    patchTask: (docId, patch) => updateDoc(doc(db, 'tarefas', docId), patch),
    delTask: (docId) => deleteDoc(doc(db, 'tarefas', docId)),
    async setTasks(list) {
      for (let i = 0; i < list.length; i += 400) {
        const b = writeBatch(db);
        list.slice(i, i + 400).forEach((t) => b.set(doc(db, 'tarefas', t.docId), clean(t)));
        await b.commit();
      }
    },
    setPend: (p) => setDoc(doc(db, 'pendencias', p.id), p),
    delPend: (id) => deleteDoc(doc(db, 'pendencias', id)),
    setConfig: (patch) => setDoc(doc(db, 'config', 'geral'), patch, { merge: true }),

    // Cria o login em um app secundário para não deslogar o administrador
    async createAccount(email, senha, nome, perfil) {
      const sec = initializeApp(cfg, 'secundario-' + Date.now());
      const secAuth = getAuth(sec);
      const cred = await createUserWithEmailAndPassword(secAuth, email.trim(), senha);
      await signOut(secAuth);
      await setDoc(doc(db, 'usuarios', cred.user.uid), { email: email.trim().toLowerCase(), nome, perfil });
    },
    setUser: (uid, patch) => updateDoc(doc(db, 'usuarios', uid), patch),
    delUser: (uid) => deleteDoc(doc(db, 'usuarios', uid)),
  };
}
