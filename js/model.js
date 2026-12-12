// Modelo de dados e utilitários compartilhados
import { SEED } from './seed.js';

export { SEED };
export const STATUS = ['Pendente', 'Em andamento', 'Concluído', 'Não aplicável'];
export const ETAPAS = ['Conferência geral', 'Conferência por secretaria'];
export const PEND_STATUS = ['A definir', 'A confirmar', 'Resolvido'];

export const slug = (s) =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const currentMonth = () => today().slice(0, 7);
export const fmtComp = (c) => (c ? `${c.slice(5)}/${c.slice(0, 4)}` : '');
export const fmtDate = (d) => (d ? d.split('-').reverse().join('/') : '');

export const docIdOf = (comp, resp, codigo) => `${comp}_${slug(resp)}_${slug(codigo)}`;

export function newTask(comp, t) {
  return {
    competencia: comp,
    codigo: t.codigo,
    etapa: t.etapa || ETAPAS[0],
    atividade: t.atividade || '',
    papel: t.papel || 'Responsável',
    criterios: t.criterios || '',
    responsavel: t.responsavel,
    status: t.status || 'Pendente',
    inicio: t.inicio || '',
    prazo: t.prazo || '',
    conclusao: t.conclusao || '',
    obs: t.obs || '',
    atualizadoEm: '',
    atualizadoPor: '',
    docId: docIdOf(comp, t.responsavel, t.codigo),
  };
}

export const buildSeedTasks = (comp) => SEED.tarefas.map((t) => newTask(comp, t));

// Remove campos auxiliares antes de gravar
export function clean(task) {
  const { docId, ...rest } = task;
  Object.keys(rest).forEach((k) => rest[k] === undefined && delete rest[k]);
  return rest;
}

export function stats(list) {
  const c = (s) => list.filter((t) => t.status === s).length;
  const total = list.length;
  const done = c('Concluído'), prog = c('Em andamento'), pend = c('Pendente'), na = c('Não aplicável');
  const base = total - na;
  return { total, done, prog, pend, na, base, pct: base > 0 ? done / base : 0 };
}

export const isLate = (t) => !!t.prazo && t.prazo < today() && t.status !== 'Concluído' && t.status !== 'Não aplicável';

// Patch ao mudar status (preenche datas automaticamente)
export function statusPatch(task, s) {
  const p = { status: s };
  if (s === 'Concluído') {
    if (!task.conclusao) p.conclusao = today();
    if (!task.inicio) p.inicio = today();
  } else {
    p.conclusao = '';
  }
  if (s === 'Em andamento' && !task.inicio) p.inicio = today();
  return p;
}
