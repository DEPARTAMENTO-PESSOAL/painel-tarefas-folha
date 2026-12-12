import { firebaseConfig } from './config.js';
import {
  SEED, STATUS, ETAPAS, PEND_STATUS, today, currentMonth, fmtComp, fmtDate,
  docIdOf, newTask, buildSeedTasks, stats, isLate, statusPatch,
} from './model.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stCls = (s) => 'st-' + s.replace(/ /g, '-');
const sCls = (s) => 's-' + s.replace(/ /g, '-');

const S = {
  store: null, user: null, config: null, users: [], tasks: [], pend: [],
  comp: null, route: 'painel', unsubTasks: null,
  fp: { serv: '', status: 'abertas', etapa: '', q: '' }, // filtros do painel
  fs: 'todas', open: new Set(), pendingRender: false, loginMsg: '',
};

/* ---------- Inicialização ---------- */
async function boot() {
  const useFb = !!firebaseConfig.apiKey;
  const mod = await import(useFb ? './store-firebase.js' : './store-local.js');
  S.store = mod.createStore(firebaseConfig);
  S.store.onAuth(onAuth);
  window.addEventListener('hashchange', () => { readRoute(); render(); });
}

let subsStarted = false, subUnsubs = [];
let lastKey = null;
function onAuth(user) {
  const key = user ? `${user.uid}|${user.perfil}|${user.nome}|${!!user.semPerfil}` : '';
  if (key === lastKey) return;
  lastKey = key;
  S.user = user;
  subUnsubs.forEach((u) => u && u()); subUnsubs = []; subsStarted = false;
  if (S.unsubTasks) { S.unsubTasks(); S.unsubTasks = null; }
  if (user && !user.semPerfil) startSubs();
  render();
}

function startSubs() {
  if (subsStarted) return; subsStarted = true;
  subUnsubs.push(S.store.subConfig((c) => {
    S.config = c;
    const comps = cfg().competencias;
    if (!S.comp || !comps.includes(S.comp)) S.comp = cfg().atual;
    resubTasks(); readRoute(); scheduleRender();
  }));
  subUnsubs.push(S.store.subUsers((u) => { S.users = u; scheduleRender(); }));
  subUnsubs.push(S.store.subPend((p) => { S.pend = p; scheduleRender(); }));
}

function resubTasks() {
  if (S.unsubTasks) S.unsubTasks();
  const comp = S.comp;
  S.unsubTasks = S.store.subTasks(comp, (t) => { if (comp === S.comp) { S.tasks = t; scheduleRender(); } });
}

// Configuração com valores padrão (antes da carga inicial no Firebase)
function cfg() {
  const c = S.config || {};
  return {
    atual: c.atual || currentMonth(),
    competencias: c.competencias?.length ? c.competencias : [c.atual || currentMonth()],
    equipe: c.equipe?.length ? c.equipe : SEED.equipe,
    iniciado: !!S.config,
  };
}
const isAdmin = () => S.user?.perfil === 'admin';
const team = () => cfg().equipe;
const canEdit = (t) => isAdmin() || S.user?.nome === t.responsavel;

function readRoute() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'painel';
  S.route = h;
}
const go = (r) => { location.hash = encodeURIComponent(r).replace(/%2F/g, '/'); };

/* ---------- Render ---------- */
function scheduleRender() {
  const a = document.activeElement;
  if (a && $('#app')?.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'checkbox') { S.pendingRender = true; return; }
  render();
}
document.addEventListener('focusout', () => {
  if (S.pendingRender) setTimeout(() => { if (!document.activeElement || !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { S.pendingRender = false; render(); } }, 50);
});

function render() {
  S.pendingRender = false;
  const app = $('#app');
  if (!S.user) return (app.innerHTML = loginView());
  if (S.user.semPerfil) return (app.innerHTML = noProfileView());
  const c = cfg();
  const route = S.route;
  let body = '';
  if (route === 'painel') body = painelView();
  else if (route.startsWith('p/')) body = personView(route.slice(2));
  else if (route === 'pend') body = pendView();
  else if (route === 'admin' && isAdmin()) body = adminView();
  else body = painelView();

  app.innerHTML = `
    ${S.store.mode === 'demo' ? `<div class="demo-bar">⚠️ <b>Modo demonstração</b> — dados salvos apenas neste navegador. Configure o Firebase em <code>js/config.js</code> para uso real da equipe.</div>` : ''}
    <header class="top">
      <h1>Fechamento da Folha de Pagamento<small>Planner de atribuições da equipe</small></h1>
      <label class="who">Competência
        <select id="selComp">${c.competencias.slice().sort().reverse().map((x) => `<option value="${x}" ${x === S.comp ? 'selected' : ''}>${fmtComp(x)}</option>`).join('')}</select>
      </label>
      <div class="who"><span>${esc(S.user.nome)}</span><span class="badge-role">${isAdmin() ? 'Administrador' : 'Servidor'}</span>
        <button class="btn-ghost" data-act="logout">Sair</button></div>
    </header>
    ${tabsView()}
    <main>${body}</main>`;
  const sel = $('#app .active');
  if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function tabsView() {
  const r = S.route;
  const tab = (id, label, extra = '') => `<button class="tab ${r === id || (id === 'painel' && !/^(p\/|pend|admin)/.test(r)) ? 'active' : ''}" data-go="${esc(id)}">${label}${extra}</button>`;
  const pendOpen = S.pend.filter((p) => p.status !== 'Resolvido').length;
  return `<nav class="tabs">
    ${tab('painel', '📊 Painel')}<span class="sep"></span>
    ${team().map((m) => {
      const st = stats(S.tasks.filter((t) => t.responsavel === m.nome));
      const color = st.base && st.done === st.base ? 'var(--ok)' : st.prog || st.done ? 'var(--prog)' : 'var(--pend)';
      return tab('p/' + m.nome, esc(m.nome), `<span class="dot" style="background:${color}"></span>${S.user.nome === m.nome ? '<span class="me">(você)</span>' : ''}`);
    }).join('')}
    <span class="sep"></span>
    ${tab('pend', '⚠️ Pendências' + (pendOpen ? ` (${pendOpen})` : ''))}
    ${isAdmin() ? tab('admin', '⚙️ Administração') : ''}
  </nav>`;
}

/* ---------- Login ---------- */
function loginView() {
  const demo = S.store?.mode === 'demo';
  const quick = demo ? `<div class="quick">${S.store.demoUsers().map((u) => `<button type="button" data-quick="${esc(u.email)}">${esc(u.nome)}${u.perfil === 'admin' ? ' (admin)' : ''}</button>`).join('')}</div>
    <p style="margin:10px 0 0;font-size:12px">Demonstração: senha <b>1234</b> para todos. Clique no nome para preencher o e-mail.</p>` : '';
  return `<div class="login"><div class="card">
    <h1>Fechamento da Folha</h1><p>Entre para acompanhar as atribuições da equipe.</p>
    ${S.loginMsg ? `<div class="alert err">${esc(S.loginMsg)}</div>` : ''}
    <form id="loginForm">
      <div class="f"><label>E-mail</label><input type="email" id="lgEmail" required autocomplete="username"></div>
      <div class="f"><label>Senha</label><input type="password" id="lgPass" required autocomplete="current-password"></div>
      <button class="btn" style="width:100%">Entrar</button>
      ${demo ? '' : '<p style="margin:12px 0 0;text-align:center"><a href="#" data-act="reset">Esqueci minha senha</a></p>'}
    </form>${quick}</div></div>`;
}
const noProfileView = () => `<div class="login"><div class="card"><h1>Acesso pendente</h1>
  <p>Sua conta (${esc(S.user.email)}) ainda não foi vinculada a um perfil. Peça ao administrador para concluir o cadastro.</p>
  <button class="btn" data-act="logout">Sair</button></div></div>`;

function loginError(e) {
  const m = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.', 'auth/too-many-requests': 'Muitas tentativas. Aguarde um pouco e tente novamente.',
    'auth/invalid-email': 'E-mail inválido.',
  };
  return m[e.code] || 'Não foi possível entrar. ' + (e.message || '');
}

/* ---------- Painel ---------- */
function painelView() {
  const all = S.tasks, st = stats(all);
  const late = all.filter(isLate).length;
  const pendOpen = S.pend.filter((p) => p.status !== 'Resolvido').length;
  const etapas = ETAPAS.map((e) => [e, stats(all.filter((t) => t.etapa === e))]);
  let init = '';
  if (isAdmin() && (!cfg().iniciado || !all.length))
    init = `<div class="alert info"><b>Nenhuma atribuição nesta competência (${fmtComp(S.comp)}).</b>
      Carregue as atribuições da planilha ou crie na aba Administração/aba do servidor.
      <button class="btn" style="margin-left:8px" data-act="seed">Carregar atribuições da planilha</button></div>`;
  else if (!all.length) init = `<div class="alert info">Ainda não há atribuições cadastradas para ${fmtComp(S.comp)}. Aguarde o administrador.</div>`;

  return `${init}
  <div class="grid kpis" style="margin-bottom:16px">
    <div class="card hero" style="grid-column:span 2;min-width:260px"><div class="ring" style="--p:${Math.round(st.pct * 100)}" data-label="${Math.round(st.pct * 100)}%"></div>
      <div><h2 style="margin:0">Fechamento ${fmtComp(S.comp)}</h2><span style="color:var(--muted)">${st.done} de ${st.base} atribuições concluídas${st.na ? ` (${st.na} não aplicáveis)` : ''}</span></div></div>
    <div class="card kpi"><b>${st.total}</b><span>Total de atribuições</span></div>
    <div class="card kpi ok"><b>${st.done}</b><span>Concluídas</span></div>
    <div class="card kpi prog"><b>${st.prog}</b><span>Em andamento</span></div>
    <div class="card kpi pend"><b>${st.pend}</b><span>Pendentes</span></div>
    <div class="card kpi late"><b>${late}</b><span>Atrasadas (prazo vencido)</span></div>
  </div>
  ${pendOpen ? `<div class="alert warn">⚠️ Há <b>${pendOpen}</b> ponto(s) de atenção sobre distribuição de atividades. <a href="#pend">Ver pendências</a></div>` : ''}
  <div class="grid cols" style="margin-bottom:16px">
    <div class="card"><h2>Andamento por servidor</h2>
      ${team().map((m) => {
        const s = stats(all.filter((t) => t.responsavel === m.nome));
        return `<div class="row-serv" data-go="p/${esc(m.nome)}"><div class="nm"><b>${esc(m.nome)}</b><small>${esc(m.cargo)}</small></div>
          ${barHtml(s)}<div class="nums"><b>${Math.round(s.pct * 100)}%</b> · ${s.done}/${s.base}</div></div>`;
      }).join('')}
      <div class="legend"><span style="--c:var(--ok)">Concluído</span><span style="--c:var(--prog)">Em andamento</span><span style="--c:var(--pend)">Pendente</span><span style="--c:var(--na)">Não aplicável</span></div>
    </div>
    <div class="card"><h2>Por etapa</h2>
      ${etapas.map(([e, s]) => `<div style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;font-size:14px;margin-bottom:4px"><b>${esc(e)}</b><span>${Math.round(s.pct * 100)}% · ${s.done}/${s.base}</span></div>${barHtml(s)}</div>`).join('')}
    </div>
  </div>
  <div class="card"><h2>O que falta fazer</h2>
    <div class="filters">
      <input id="fpQ" placeholder="Buscar atividade ou código…" value="${esc(S.fp.q)}">
      <select id="fpServ"><option value="">Todos os servidores</option>${team().map((m) => `<option ${S.fp.serv === m.nome ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select>
      <select id="fpStatus"><option value="abertas" ${S.fp.status === 'abertas' ? 'selected' : ''}>Em aberto (pendente + andamento)</option><option value="" ${S.fp.status === '' ? 'selected' : ''}>Todos os status</option>${STATUS.map((x) => `<option ${S.fp.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <select id="fpEtapa"><option value="">Todas as etapas</option>${ETAPAS.map((x) => `<option ${S.fp.etapa === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
    </div>
    <div id="painelTable">${painelTable()}</div>
  </div>`;
}

const barHtml = (s) => {
  const w = (n) => (s.total ? (n / s.total) * 100 : 0);
  return `<div class="bar" title="${s.done} concluídas, ${s.prog} em andamento, ${s.pend} pendentes, ${s.na} N/A"><i class="ok" style="width:${w(s.done)}%"></i><i class="prog" style="width:${w(s.prog)}%"></i><i class="pend" style="width:${w(s.pend)}%"></i><i class="na" style="width:${w(s.na)}%"></i></div>`;
};

function painelTable() {
  const { serv, status, etapa, q } = S.fp;
  const nq = q.trim().toLowerCase();
  const rows = S.tasks.filter((t) =>
    (!serv || t.responsavel === serv) &&
    (!etapa || t.etapa === etapa) &&
    (status === '' || (status === 'abertas' ? t.status === 'Pendente' || t.status === 'Em andamento' : t.status === status)) &&
    (!nq || (t.atividade + ' ' + t.codigo).toLowerCase().includes(nq)))
    .sort((a, b) => a.responsavel.localeCompare(b.responsavel) || a.codigo.localeCompare(b.codigo));
  if (!rows.length) return '<div class="empty">Nenhuma atribuição encontrada com esses filtros 🎉</div>';
  return `<div class="table-wrap"><table><thead><tr><th>Cód.</th><th>Atividade</th><th>Responsável</th><th>Etapa</th><th>Status</th><th>Prazo</th></tr></thead><tbody>
    ${rows.map((t) => `<tr class="click" data-go="p/${esc(t.responsavel)}"><td><span class="code">${esc(t.codigo)}</span></td><td>${esc(t.atividade)}</td><td>${esc(t.responsavel)}</td>
      <td><span class="chip">${t.etapa === ETAPAS[0] ? 'Geral' : 'Secretaria'}</span></td><td><span class="st ${stCls(t.status)}">${t.status}</span></td>
      <td>${t.prazo ? `<span class="${isLate(t) ? 'late' : ''}">${fmtDate(t.prazo)}${isLate(t) ? ' ⚠' : ''}</span>` : '—'}</td></tr>`).join('')}
  </tbody></table></div>`;
}

/* ---------- Aba do servidor (planner) ---------- */
function personView(nome) {
  const m = team().find((x) => x.nome === nome);
  if (!m) return '<div class="empty">Servidor não encontrado.</div>';
  const mine = S.tasks.filter((t) => t.responsavel === nome).sort((a, b) => a.etapa.localeCompare(b.etapa) || a.codigo.localeCompare(b.codigo));
  const s = stats(mine);
  const own = S.user.nome === nome;
  const list = mine.filter((t) => S.fs === 'todas' || t.status === S.fs);
  const chips = ['todas', ...STATUS].map((x) => {
    const n = x === 'todas' ? mine.length : mine.filter((t) => t.status === x).length;
    return `<button class="${S.fs === x ? 'on' : ''}" data-fs="${x}">${x === 'todas' ? 'Todas' : x} (${n})</button>`;
  }).join('');
  const groups = ETAPAS.map((e) => {
    const g = list.filter((t) => t.etapa === e);
    return g.length ? `<h3 style="margin:18px 0 10px;color:var(--muted);font-size:13px;text-transform:uppercase;letter-spacing:.04em">${e}</h3>${g.map(taskCard).join('')}` : '';
  }).join('');
  return `<div class="card person-head">
      <div class="ring" style="--p:${Math.round(s.pct * 100)}" data-label="${Math.round(s.pct * 100)}%"></div>
      <div class="grow"><h2 style="font-size:22px;margin-bottom:2px">${esc(nome)} <span class="chip">${esc(m.cargo)}</span></h2>
        <div style="color:var(--muted);margin-bottom:8px">${s.done} de ${s.base} concluídas · ${s.prog} em andamento · ${s.pend} pendentes</div>${barHtml(s)}</div>
      ${isAdmin() ? `<button class="btn" data-act="newTask" data-who="${esc(nome)}">＋ Nova atribuição</button>` : ''}
    </div>
    ${!own && !isAdmin() ? '<div class="alert info">Você está visualizando as atribuições de outro servidor (somente leitura).</div>' : ''}
    <div class="chips">${chips}</div>
    ${groups || '<div class="card empty">Nenhuma atribuição neste filtro.</div>'}`;
}

function taskCard(t) {
  const edit = canEdit(t), open = S.open.has(t.docId), adm = isAdmin();
  return `<div class="task ${sCls(t.status)}" data-id="${esc(t.docId)}">
    <div class="task-main">
      <input type="checkbox" data-act="check" ${t.status === 'Concluído' ? 'checked' : ''} ${edit ? '' : 'disabled'} title="${edit ? 'Marcar como concluído' : 'Somente leitura'}">
      <div><div class="t-title">${esc(t.atividade)}</div>
        <div class="t-meta"><span class="code">${esc(t.codigo)}</span><span>${esc(t.papel)}</span>
          ${t.prazo ? `<span class="${isLate(t) ? 'late' : ''}">📅 Prazo ${fmtDate(t.prazo)}${isLate(t) ? ' (atrasado)' : ''}</span>` : ''}
          ${t.conclusao ? `<span>✅ ${fmtDate(t.conclusao)}</span>` : ''}${t.obs ? '<span>💬 observação</span>' : ''}</div></div>
      <div class="t-actions">
        <select data-act="status" ${edit ? '' : 'disabled'}>${STATUS.map((x) => `<option ${x === t.status ? 'selected' : ''}>${x}</option>`).join('')}</select>
        <button class="icon-btn" data-act="toggle" title="Detalhes">${open ? '▲' : '▼'}</button>
        ${adm ? `<button class="icon-btn" data-act="editTask" title="Editar">✏️</button><button class="icon-btn danger" data-act="delTask" title="Excluir">🗑</button>` : ''}
      </div></div>
    ${open ? `<div class="task-detail f">
      ${t.criterios ? `<div><label>Observações e critérios</label><div class="crit">${esc(t.criterios)}</div></div>` : ''}
      <div class="dates">
        <div><label>Início</label><input type="date" data-field="inicio" value="${esc(t.inicio)}" ${edit ? '' : 'disabled'}></div>
        <div><label>Prazo ${adm ? '' : '(definido pela chefia)'}</label><input type="date" data-field="prazo" value="${esc(t.prazo)}" ${adm ? '' : 'disabled'}></div>
        <div><label>Conclusão</label><input type="date" data-field="conclusao" value="${esc(t.conclusao)}" ${edit ? '' : 'disabled'}></div></div>
      <div><label>Observações do responsável (pendências, divergências, protocolos…)</label><textarea data-field="obs" ${edit ? '' : 'disabled'}>${esc(t.obs)}</textarea></div>
      ${t.atualizadoEm ? `<div style="font-size:12px;color:var(--muted)">Última atualização: ${new Date(t.atualizadoEm).toLocaleString('pt-BR')} por ${esc(t.atualizadoPor)}</div>` : ''}
    </div>` : ''}</div>`;
}

/* ---------- Pendências de distribuição ---------- */
function pendView() {
  const adm = isAdmin();
  const list = S.pend.slice().sort((a, b) => (a.status === 'Resolvido') - (b.status === 'Resolvido') || a.id.localeCompare(b.id));
  return `<div class="toolbar"><div><h2 style="font-size:20px">Itens sem responsável definido / pontos de atenção</h2>
    <span style="color:var(--muted)">Atividades do roteiro que precisam de decisão da chefia.</span></div>
    ${adm ? '<button class="btn" data-act="newPend">＋ Novo ponto</button>' : ''}</div>
    <div class="card">${list.length ? `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Atividade</th><th>Situação identificada</th><th>Encaminhamento sugerido</th><th>Status</th>${adm ? '<th></th>' : ''}</tr></thead><tbody>
    ${list.map((p) => `<tr data-pid="${esc(p.id)}"><td><span class="code">${esc(p.id)}</span></td><td><b>${esc(p.atividade)}</b></td><td>${esc(p.situacao)}</td><td>${esc(p.encaminhamento)}</td>
      <td>${adm ? `<select data-act="pendStatus" class="f">${PEND_STATUS.map((x) => `<option ${x === p.status ? 'selected' : ''}>${x}</option>`).join('')}</select>` : `<span class="st ${p.status === 'Resolvido' ? 'st-Concluído' : 'st-Pendente'}">${esc(p.status)}</span>`}</td>
      ${adm ? `<td style="white-space:nowrap"><button class="icon-btn" data-act="assignPend">Atribuir…</button> <button class="icon-btn danger" data-act="delPend">🗑</button></td>` : ''}</tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Nenhum ponto de atenção cadastrado.</div>'}</div>`;
}

/* ---------- Administração ---------- */
function adminView() {
  const c = cfg();
  return `<div class="two">
    <div class="card"><h2>Competência</h2>
      <p style="margin-top:0;color:var(--muted)">Competência padrão para todos: <b>${fmtComp(c.atual)}</b></p>
      <div class="inline"><button class="btn sec" data-act="setAtual">Definir ${fmtComp(S.comp)} como padrão</button></div>
      <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
      <h3 style="font-size:14px;margin-bottom:8px">Abrir novo mês</h3>
      <p style="margin:0 0 10px;color:var(--muted);font-size:13px">Copia todas as atribuições de <b>${fmtComp(S.comp)}</b> para o novo mês, zerando status, datas e observações.</p>
      <div class="inline f"><div><label>Novo mês</label><input type="month" id="newComp"></div><button class="btn" data-act="newComp">Criar</button></div>
      ${!S.tasks.length ? `<hr style="border:0;border-top:1px solid var(--line);margin:16px 0"><button class="btn" data-act="seed">Carregar atribuições da planilha em ${fmtComp(S.comp)}</button>` : ''}
    </div>
    <div class="card"><h2>Equipe (abas do painel)</h2>
      ${c.equipe.map((m, i) => `<div class="inline" style="margin-bottom:6px"><span style="flex:1"><b>${esc(m.nome)}</b> <span class="chip">${esc(m.cargo)}</span></span>
        <button class="icon-btn danger" data-act="delMember" data-i="${i}" title="Remover">🗑</button></div>`).join('')}
      <div class="inline f" style="margin-top:12px"><div><label>Nome</label><input id="mNome"></div><div><label>Cargo</label><input id="mCargo" value="Administrativo"></div><button class="btn" data-act="addMember">Adicionar</button></div>
      <p style="font-size:12px;color:var(--muted);margin-bottom:0">O nome precisa ser igual ao usado no cadastro de acesso abaixo.</p>
    </div>
  </div>
  <div class="card" style="margin-top:16px"><h2>Contas de acesso</h2>
    <div class="table-wrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th></th></tr></thead><tbody>
    ${S.users.map((u) => `<tr data-uid="${esc(u.uid)}"><td>${esc(u.nome)}</td><td>${esc(u.email)}</td>
      <td><select data-act="userPerfil" class="f"><option value="servidor" ${u.perfil === 'servidor' ? 'selected' : ''}>Servidor</option><option value="admin" ${u.perfil === 'admin' ? 'selected' : ''}>Administrador</option></select></td>
      <td>${u.uid === S.user.uid ? '' : '<button class="icon-btn danger" data-act="delUser">Remover acesso</button>'}</td></tr>`).join('')}
    </tbody></table></div>
    <h3 style="font-size:14px;margin:18px 0 8px">Criar novo acesso</h3>
    <div class="inline f">
      <div><label>Servidor</label><select id="aNome">${c.equipe.map((m) => `<option>${esc(m.nome)}</option>`).join('')}</select></div>
      <div><label>E-mail</label><input id="aEmail" type="email"></div>
      <div><label>Senha inicial (mín. 6)</label><input id="aPass" type="text"></div>
      <div><label>Perfil</label><select id="aPerfil"><option value="servidor">Servidor</option><option value="admin">Administrador</option></select></div>
      <button class="btn" data-act="addUser">Criar acesso</button></div>
  </div>`;
}

/* ---------- Modal ---------- */
function modal(html) { const m = $('#modal'); m.innerHTML = `<div class="modal">${html}</div>`; m.hidden = false; }
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600); }
const guard = async (fn) => { try { await fn(); } catch (e) { console.error(e); toast('Erro: ' + (e.message || e.code || 'não foi possível salvar')); } };

function taskModal(task, prefill = {}) {
  const edit = !!task;
  const t = task || { codigo: '', etapa: ETAPAS[0], atividade: '', papel: 'Responsável', criterios: '', prazo: '', responsavel: '', ...prefill };
  modal(`<h2>${edit ? 'Editar atribuição' : 'Nova atribuição'}</h2>
    <form id="taskForm" class="f" data-old="${esc(task?.docId || '')}">
      <div class="two"><div><label>Código</label><input name="codigo" value="${esc(t.codigo)}" placeholder="Ex.: G29" required></div>
        <div><label>Etapa</label><select name="etapa">${ETAPAS.map((e) => `<option ${e === t.etapa ? 'selected' : ''}>${e}</option>`).join('')}</select></div></div>
      <div><label>Atividade / conferência</label><input name="atividade" value="${esc(t.atividade)}" required></div>
      <div class="two"><div><label>Papel</label><select name="papel">${['Responsável', 'Conferência', 'Responsável pelo próprio assunto'].map((e) => `<option ${e === t.papel ? 'selected' : ''}>${e}</option>`).join('')}</select></div>
        <div><label>Prazo</label><input type="date" name="prazo" value="${esc(t.prazo)}"></div></div>
      <div><label>${edit ? 'Responsável' : 'Responsável(is) — pode marcar mais de um'}</label>
        ${edit ? `<select name="responsavel">${team().map((m) => `<option ${m.nome === t.responsavel ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select>`
          : `<div class="checks">${team().map((m) => `<label><input type="checkbox" name="resp" value="${esc(m.nome)}" ${m.nome === t.responsavel ? 'checked' : ''}> ${esc(m.nome)}</label>`).join('')}</div>`}</div>
      <div><label>Observações e critérios</label><textarea name="criterios">${esc(t.criterios)}</textarea></div>
      <div class="actions"><button type="button" class="btn sec" data-act="closeModal">Cancelar</button><button class="btn">Salvar</button></div>
    </form>`);
}

/* ---------- Eventos ---------- */
const taskOf = (el) => S.tasks.find((t) => t.docId === el.closest('[data-id]')?.dataset.id);
const stamp = () => ({ atualizadoEm: new Date().toISOString(), atualizadoPor: S.user.nome });

document.addEventListener('click', (e) => {
  const q = e.target.closest('[data-quick]');
  if (q) { $('#lgEmail').value = q.dataset.quick; $('#lgPass').value = '1234'; return; }
  const g = e.target.closest('[data-go]');
  if (g && !e.target.closest('select,button[data-act],input')) { go(g.dataset.go); return; }
  const f = e.target.closest('[data-fs]');
  if (f) { S.fs = f.dataset.fs; render(); return; }
  const a = e.target.closest('[data-act]');
  if (a) act(a, e);
});

async function act(el, ev) {
  const a = el.dataset.act;
  const t = ['toggle', 'editTask', 'delTask'].includes(a) ? taskOf(el) : null;
  switch (a) {
    case 'logout': return S.store.logout();
    case 'reset': ev.preventDefault(); {
      const email = $('#lgEmail').value; if (!email) { S.loginMsg = 'Digite seu e-mail e clique novamente em "Esqueci minha senha".'; return (render()); }
      return guard(async () => { await S.store.resetPassword(email); S.loginMsg = ''; toast('Enviamos um e-mail para redefinir a senha.'); });
    }
    case 'toggle': S.open.has(t.docId) ? S.open.delete(t.docId) : S.open.add(t.docId); return render();
    case 'closeModal': return closeModal();
    case 'newTask': return taskModal(null, { responsavel: el.dataset.who });
    case 'editTask': return taskModal(t);
    case 'delTask': if (confirm(`Excluir a atribuição "${t.atividade}" de ${t.responsavel}?`)) guard(() => S.store.delTask(t.docId)); return;
    case 'newPend': return modal(`<h2>Novo ponto de atenção</h2><form id="pendForm" class="f">
      <div class="two"><div><label>ID</label><input name="id" required placeholder="Ex.: G29"></div><div><label>Status</label><select name="status">${PEND_STATUS.map((x) => `<option>${x}</option>`).join('')}</select></div></div>
      <div><label>Atividade</label><input name="atividade" required></div><div><label>Situação identificada</label><textarea name="situacao"></textarea></div>
      <div><label>Encaminhamento sugerido</label><textarea name="encaminhamento"></textarea></div>
      <div class="actions"><button type="button" class="btn sec" data-act="closeModal">Cancelar</button><button class="btn">Salvar</button></div></form>`);
    case 'assignPend': {
      const p = S.pend.find((x) => x.id === el.closest('[data-pid]').dataset.pid);
      return taskModal(null, { codigo: p.id, atividade: p.atividade, criterios: p.situacao });
    }
    case 'delPend': { const id = el.closest('[data-pid]').dataset.pid; if (confirm('Excluir este ponto de atenção?')) guard(() => S.store.delPend(id)); return; }
    case 'seed': return guard(async () => {
      if (!confirm(`Carregar as ${SEED.tarefas.length} atribuições da planilha em ${fmtComp(S.comp)}?`)) return;
      const c = cfg();
      await S.store.setConfig({ atual: c.atual, competencias: c.competencias.includes(S.comp) ? c.competencias : [...c.competencias, S.comp], equipe: c.equipe });
      await S.store.setTasks(buildSeedTasks(S.comp));
      for (const p of SEED.pendencias) if (!S.pend.find((x) => x.id === p.id)) await S.store.setPend(p);
      toast('Atribuições carregadas.');
    });
    case 'setAtual': return guard(async () => { await S.store.setConfig({ ...baseCfg(), atual: S.comp }); toast('Competência padrão atualizada.'); });
    case 'newComp': {
      const v = $('#newComp').value; if (!v) return toast('Escolha o mês.');
      const c = cfg(); if (c.competencias.includes(v)) return toast('Essa competência já existe.');
      return guard(async () => {
        const novos = S.tasks.map((t) => newTask(v, { ...t, status: 'Pendente', inicio: '', prazo: '', conclusao: '', obs: '' }));
        await S.store.setConfig({ ...baseCfg(), competencias: [...c.competencias, v], atual: v });
        await S.store.setTasks(novos); S.comp = v; resubTasks(); toast(`Competência ${fmtComp(v)} criada.`);
      });
    }
    case 'addMember': {
      const nome = $('#mNome').value.trim(), cargo = $('#mCargo').value.trim() || 'Administrativo';
      if (!nome) return; const c = cfg();
      if (c.equipe.some((m) => m.nome.toLowerCase() === nome.toLowerCase())) return toast('Já existe alguém com esse nome.');
      return guard(() => S.store.setConfig({ ...baseCfg(), equipe: [...c.equipe, { nome, cargo }] }));
    }
    case 'delMember': {
      const m = cfg().equipe[+el.dataset.i];
      if (S.tasks.some((t) => t.responsavel === m.nome)) return toast('Essa pessoa ainda tem atribuições. Reatribua ou exclua antes de remover.');
      if (confirm(`Remover ${m.nome} da equipe?`)) guard(() => S.store.setConfig({ ...baseCfg(), equipe: cfg().equipe.filter((x) => x !== m && x.nome !== m.nome) }));
      return;
    }
    case 'addUser': {
      const nome = $('#aNome').value, email = $('#aEmail').value, pass = $('#aPass').value, perfil = $('#aPerfil').value;
      if (!email || pass.length < 6) return toast('Informe e-mail e senha com no mínimo 6 caracteres.');
      return guard(async () => { await S.store.createAccount(email, pass, nome, perfil); $('#aEmail').value = ''; $('#aPass').value = ''; toast('Acesso criado.'); });
    }
    case 'delUser': { const row = el.closest('[data-uid]'); if (confirm('Remover o acesso deste usuário?')) guard(() => S.store.delUser(row.dataset.uid)); return; }
  }
}
// Mantém campos existentes da configuração ao gravar (importante na 1ª gravação)
const baseCfg = () => { const c = cfg(); return { atual: c.atual, competencias: c.competencias, equipe: c.equipe }; };

document.addEventListener('change', (e) => {
  const el = e.target, a = el.dataset.act;
  if (a === 'check' || a === 'status') {
    const t = taskOf(el); if (!t) return;
    const s = a === 'check' ? (el.checked ? 'Concluído' : t.inicio ? 'Em andamento' : 'Pendente') : el.value;
    guard(() => S.store.patchTask(t.docId, { ...statusPatch(t, s), ...stamp() }));
  } else if (el.dataset.field) {
    const t = taskOf(el); if (!t) return;
    guard(() => S.store.patchTask(t.docId, { [el.dataset.field]: el.value, ...stamp() })).then(() => el.dataset.field === 'obs' && toast('Observação salva.'));
  } else if (a === 'pendStatus') {
    const p = S.pend.find((x) => x.id === el.closest('[data-pid]').dataset.pid);
    guard(() => S.store.setPend({ ...p, status: el.value }));
  } else if (a === 'userPerfil') {
    guard(() => S.store.setUser(el.closest('[data-uid]').dataset.uid, { perfil: el.value }));
  } else if (el.id === 'selComp') {
    S.comp = el.value; S.tasks = []; resubTasks(); render();
  } else if (el.id === 'fpServ') { S.fp.serv = el.value; $('#painelTable').innerHTML = painelTable(); }
  else if (el.id === 'fpStatus') { S.fp.status = el.value; $('#painelTable').innerHTML = painelTable(); }
  else if (el.id === 'fpEtapa') { S.fp.etapa = el.value; $('#painelTable').innerHTML = painelTable(); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'fpQ') { S.fp.q = e.target.value; $('#painelTable').innerHTML = painelTable(); }
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'loginForm') {
    try { S.loginMsg = ''; await S.store.login($('#lgEmail').value, $('#lgPass').value); }
    catch (err) { S.loginMsg = loginError(err); render(); }
  } else if (f.id === 'taskForm') {
    const d = Object.fromEntries(new FormData(f));
    const old = f.dataset.old ? S.tasks.find((t) => t.docId === f.dataset.old) : null;
    guard(async () => {
      if (old) {
        const upd = { ...old, ...d, codigo: d.codigo.trim() };
        upd.docId = docIdOf(S.comp, upd.responsavel, upd.codigo);
        if (upd.docId !== old.docId) { if (S.tasks.some((t) => t.docId === upd.docId)) throw new Error('Já existe essa atribuição para o responsável.'); await S.store.setTask(upd); await S.store.delTask(old.docId); }
        else await S.store.setTask(upd);
      } else {
        const resp = new FormData(f).getAll('resp');
        if (!resp.length) throw new Error('Escolha ao menos um responsável.');
        const list = resp.filter((r) => !S.tasks.some((t) => t.docId === docIdOf(S.comp, r, d.codigo))).map((r) => newTask(S.comp, { ...d, codigo: d.codigo.trim(), responsavel: r }));
        if (!list.length) throw new Error('Essa atribuição já existe para os responsáveis escolhidos.');
        await S.store.setTasks(list);
      }
      closeModal(); toast('Atribuição salva.');
    });
  } else if (f.id === 'pendForm') {
    const d = Object.fromEntries(new FormData(f));
    guard(async () => { await S.store.setPend({ ...d, id: d.id.trim() }); closeModal(); });
  }
});
$('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });

boot();
