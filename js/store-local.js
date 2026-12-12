// Armazenamento de DEMONSTRAÇÃO (localStorage). Não é seguro nem compartilhado.
import { SEED, buildSeedTasks, currentMonth } from './model.js';

const KEY = 'folha_demo_v1';
const DEMO_PASS = '1234';

function initial() {
  const comp = '2026-12';
  const tasks = {};
  buildSeedTasks(comp).forEach((t) => (tasks[t.docId] = t));
  const pend = {};
  SEED.pendencias.forEach((p) => (pend[p.id] = p));
  return {
    config: { atual: comp, competencias: [comp], equipe: SEED.equipe },
    tasks,
    pend,
    users: SEED.equipe.map((m, i) => ({
      uid: 'u' + i,
      email: m.nome.toLowerCase() + '@demo.local',
      nome: m.nome,
      perfil: i === 0 ? 'admin' : 'servidor',
    })),
    session: null,
  };
}

export function createStore() {
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)) || initial(); } catch { db = initial(); }
  const subs = new Set();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };
  const emit = () => subs.forEach((f) => f());
  const sub = (fn) => { subs.add(fn); fn(); return () => subs.delete(fn); };
  const commit = () => { persist(); emit(); };
  const curUser = () => db.users.find((u) => u.uid === db.session) || null;
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) { try { db = JSON.parse(e.newValue); emit(); } catch {} }
  });

  return {
    mode: 'demo',
    demoUsers: () => db.users,
    onAuth(cb) {
      const fn = () => cb(curUser());
      subs.add(fn); fn();
      return () => subs.delete(fn);
    },
    async login(email, senha) {
      const u = db.users.find((x) => x.email === String(email).trim().toLowerCase());
      if (!u || senha !== DEMO_PASS) throw { code: 'auth/invalid-credential' };
      db.session = u.uid; commit();
    },
    async logout() { db.session = null; commit(); },
    async resetPassword() { throw new Error('Indisponível no modo demonstração'); },
    subConfig: (cb) => sub(() => cb(db.config)),
    subUsers: (cb) => sub(() => cb(db.users.slice())),
    subTasks: (comp, cb) => sub(() => cb(Object.values(db.tasks).filter((t) => t.competencia === comp).map((t) => ({ ...t })))),
    subPend: (cb) => sub(() => cb(Object.values(db.pend).map((p) => ({ ...p })))),
    async setTask(t) { db.tasks[t.docId] = { ...t }; commit(); },
    async patchTask(docId, patch) { Object.assign(db.tasks[docId], patch); commit(); },
    async delTask(docId) { delete db.tasks[docId]; commit(); },
    async setTasks(list) { list.forEach((t) => (db.tasks[t.docId] = { ...t })); commit(); },
    async setPend(p) { db.pend[p.id] = { ...p }; commit(); },
    async delPend(id) { delete db.pend[id]; commit(); },
    async setConfig(patch) { db.config = { ...db.config, ...patch }; commit(); },
    async createAccount(email, senha, nome, perfil) {
      const uid = 'u' + Date.now();
      db.users.push({ uid, email: email.toLowerCase(), nome, perfil }); commit();
    },
    async setUser(uid, patch) { Object.assign(db.users.find((u) => u.uid === uid), patch); commit(); },
    async delUser(uid) { db.users = db.users.filter((u) => u.uid !== uid); commit(); },
    async resetDemo() { db = initial(); commit(); },
  };
}
