import { ler, adicionar, gravar, criarAba } from './sheets.mjs';
import { acharAcesso, norm, ativo } from './auth.mjs';

export const ETAPAS = ['Fechado', 'Aguardando documentação', 'Aguardando auditoria', 'Aguardando digitação', 'Aguardando pagamento', 'Pago'];
export const FIN = ['Imóvel', 'Automóveis', 'Agro', 'Capital de giro', 'Construção', 'Quitar financiamento'];
export const FONTE = ['Tráfego', 'Repescagem', 'Discador', 'Indicação', 'Instagram', 'Cliente carteira', 'Orgânico'];
export const CLI = ['ID', 'Telefone', 'Nome', 'Sexo', 'Tel', 'Finalidade', 'Fonte', 'Crédito', 'Entrada', 'Parcela', 'Observações', 'Nº de cadastros', 'Status', 'SDR', 'Closer', 'Cadastrado em', 'Atualizado em', 'Pago em'];
export const AG = ['ID', 'Telefone', 'Closer', 'SDR (quem agendou)', 'Início', 'Fim', 'Status', 'Resultado', 'Parecer da closer', 'Confirmação da manhã', 'Confirmação de 20 min', 'Criado em', 'Atualizado em'];
// Aba Leads: quem a Deia (WhatsApp) qualificou com interesse. A Paula chama e marca o andamento.
// colunas novas ficam sempre no fim (a Deia e o resto continuam lendo as de antes)
export const LEADS_NOVAS = ['Chamou em', 'Último contato', 'Tentativas', 'Voltar a falar em', 'Objetivo', 'Faixa de crédito', 'Faixa de entrada', 'Faixa de parcela', 'E-mail', 'Campanha / anúncio', 'ID Meta', 'Motivo', 'Temperatura'];
export const LEADCFG_PADRAO = { resp: '', chamouAuto: true, horasSemChamar: 1, diasParado: 3, temp: true, tentMax: 5, msg: 'Oi, {nome}! Aqui é {closer}, da Flow Capital. Vi que você pediu informações sobre cota de repasse. Ainda está procurando?', motivos: ['Sem interesse', 'Sem condição financeira', 'Já comprou', 'Fora do perfil', 'Número errado', 'Outro'], metaChamadas: 10, meetMsg: false, negDias: 3, docDias: 3, msgNoShow:'Oi, {nome}! Tudo bem? Vi que não conseguimos nos falar na reunião. Quer que eu remarque um novo horário?' };
export const LEADS = ['ID', 'Telefone', 'Nome', 'Tipo', 'Crédito', 'Entrada', 'Parcela', 'Prazo', 'Contemplada', 'Experiência', 'O que disse', 'Observação da Deia', 'Etapa na Deia', 'Origem', 'Status', 'Responsável', 'Obs da Paula', 'Recebido em', 'Atualizado em', 'Quem mexeu', 'Nosso número', ...LEADS_NOVAS];
export const ST_LEAD = ['Novo', 'Chamou', 'Agendou', 'Sem retorno', 'Fechou', 'Descartado'];
const DIAS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];

export class Erro extends Error { constructor(msg, status = 400, extra = {}) { super(msg); this.status = status; this.extra = extra; } }

/* ---------- utilidades ---------- */
export const agora = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 16);
export const hojeStr = () => agora().slice(0, 10);
export const fone = (s) => String(s == null ? '' : s).replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
export const num = (v) => { if (typeof v === 'number') return v; const t = String(v || '').replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, ''); return t ? parseFloat(t) : 0; };
export const hm = (v) => { if (typeof v === 'number' && v < 1) { const t = Math.round(v * 1440); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); } const m = String(v || '').match(/(\d{1,2}):(\d{2})/); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
export const minutos = (s) => { const [h, m] = hm(s).split(':').map(Number); return h * 60 + m; };
export const dataIso = (s) => { s = String(s || '').trim(); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`; m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
export const somaMin = (dt, n) => { const t = minutos(dt.slice(11)) + n; return dt.slice(0, 11) + String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
export const diaSemana = (d) => DIAS[new Date(d + 'T12:00:00Z').getUTCDay()];
export const trava = (status) => ETAPAS.includes(status);
const id = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const letra = (n) => { let s = ''; n++; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };

function objs(v) {
  if (!v || !v.length) return [];
  const h = v[0].map((x) => String(x == null ? '' : x).trim());
  return v.slice(1).map((r, i) => { const o = { _linha: i + 2 }; h.forEach((c, j) => { if (c) o[c] = r[j] == null ? '' : r[j]; }); return o; })
    .filter((o) => Object.keys(o).some((k) => k !== '_linha' && o[k] !== ''));
}
const linhaDe = (cols, o) => cols.map((c) => (o[c] == null ? '' : o[c]));

/* ---------- horários livres do closer num dia ---------- */
export function slotsDoDia(disp, closer, data) {
  const meus = disp.filter((d) => norm(d.Closer) === norm(closer) && norm(d.Ativo) !== 'nao' && norm(d.Ativo) !== 'n');
  const dow = diaSemana(data);
  let jan = meus.filter((d) => norm(d.Tipo) === 'semanal' && norm(d['Dia da semana']).startsWith(dow.slice(0, 3))).map((d) => [minutos(d['Início']), minutos(d.Fim)]);
  jan = jan.concat(meus.filter((d) => norm(d.Tipo) === 'extra' && dataIso(d.Data) === data).map((d) => [minutos(d['Início']), minutos(d.Fim)]));
  const blq = meus.filter((d) => norm(d.Tipo) === 'bloqueio' && dataIso(d.Data) === data).map((d) => [minutos(d['Início']), minutos(d.Fim)]);
  const out = new Set();
  for (const [a, b] of jan) for (let t = a; t + 30 <= b; t += 30) if (!blq.some(([x, y]) => t < y && t + 30 > x)) out.add(t);
  return [...out].sort((x, y) => x - y).map((t) => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'));
}

/* ---------- configuração de leads (a Config da planilha manda; o padrão preenche o que faltar) ---------- */
const sim = (v, pad) => (v === '' || v == null ? pad : ['sim', 's', 'true', '1', 'x'].includes(norm(v)));
const inteiro = (v, pad, min, max) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : pad; };
export function leadCfg(cfg, pessoas) {
  const P = LEADCFG_PADRAO;
  const resp = String(cfg.lead_responsavel || '').trim();
  const motivos = String(cfg.lead_motivos || '').split('|').map((x) => x.trim()).filter(Boolean);
  return {
    resp: pessoas.some((p) => p.perfil !== 'sdr' && norm(p.nome) === norm(resp)) ? pessoas.find((p) => norm(p.nome) === norm(resp)).nome : '',
    chamouAuto: sim(cfg.lead_chamou_auto, P.chamouAuto), horasSemChamar: inteiro(cfg.lead_horas_sem_chamar, P.horasSemChamar, 1, 72), diasParado: inteiro(cfg.lead_dias_parado, P.diasParado, 1, 60),
    temp: sim(cfg.lead_temperatura, P.temp), tentMax: inteiro(cfg.lead_tentativas_max, P.tentMax, 2, 20), msg: String(cfg.lead_mensagem || '').trim() || P.msg,
    motivos: motivos.length ? motivos.slice(0, 12) : P.motivos, metaChamadas: inteiro(cfg.meta_chamadas_dia, P.metaChamadas, 0, 500), meetMsg: sim(cfg.meet_na_mensagem, P.meetMsg),
    negDias: inteiro(cfg.neg_dias_parada, P.negDias, 1, 60), docDias: inteiro(cfg.doc_dias_parada, P.docDias, 1, 60), msgNoShow: String(cfg.lead_msg_noshow || '').trim() || P.msgNoShow, msgNoShow: String(cfg.lead_msg_noshow || '').trim() || P.msgNoShow,
  };
}

/* ---------- carrega tudo e identifica quem está chamando ---------- */
// opts.log: o Log só é lido quando alguém abre o histórico de um cliente (ele só cresce e deixava tudo lento)
export async function carregar(chave, opts = {}) {
  const [[acessos, clientes, agenda, config, log = []], [disp]] = await Promise.all([
    ler(["'Acessos'!A1:H100", "'Clientes'!A1:R", "'Agenda'!A1:M", "'Config'!A1:C100", ...(opts.log ? ["'Log'!A1:E"] : [])], 'raw'),
    ler(["'Disponibilidade'!A1:G"], 'fmt'),
  ]);
  // a aba Leads pode ainda não existir (é criada no primeiro lead que chega)
  let leads = [], leadsCab = 0;
  try { const lv = (await ler([`'Leads'!A1:${letra(LEADS.length - 1)}`], 'raw'))[0] || []; leadsCab = (lv[0] || []).length; leads = objs(lv); } catch { leads = []; leadsCab = 0; }
  const eu = acharAcesso(acessos, chave);
  if (!eu) throw new Erro('Link inválido ou desativado. Fale com o gestor.', 401);
  const ah = (acessos[0] || []).map(norm);
  const ix = { nome: ah.indexOf('nome'), perfil: ah.indexOf('perfil'), ativo: ah.indexOf('ativo'), meet: ah.findIndex((x) => x.includes('meet')) };
  const pessoas = acessos.slice(1).filter((r) => r[ix.nome] && ativo(r[ix.ativo])).map((r, i) => ({ nome: String(r[ix.nome]).trim(), perfil: norm(r[ix.perfil]).startsWith('gest') ? 'gestor' : norm(r[ix.perfil]).startsWith('sdr') ? 'sdr' : 'closer', meet: ix.meet >= 0 ? String(r[ix.meet] || '').trim() : '', _linha: acessos.indexOf(r) + 1 }));
  const closers = pessoas.filter((p) => p.perfil !== 'sdr');
  const cfg = {}; objs(config).forEach((r) => { cfg[String(r.Item).trim()] = r.Valor; });
  const meta = {}; pessoas.forEach((p) => { meta[p.nome] = num(cfg['meta_reunioes_' + p.nome]); });
  const metaProsp = {}; pessoas.forEach((p) => { metaProsp[p.nome] = num(cfg['meta_prospeccao_' + p.nome]); });
  const config_ = { meta, metaProsp, metaCred: num(cfg.meta_credito), superCred: num(cfg.super_meta_credito), folgas: String(cfg.folgas || '').split(/[\s,;]+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)), leads: leadCfg(cfg, pessoas) };
  return { eu, pessoas, closers, cfg, config: config_, clientes: objs(clientes), agenda: objs(agenda), disp: objs(disp), log: objs(log), acessosRaw: acessos, leads, leadsCab };
}

/* ---------- formato que o painel recebe ---------- */
export function paraFront(ctx) {
  const logs = {};
  ctx.log.forEach((r) => { const t = fone(r.Telefone); if (!t) return; (logs[t] = logs[t] || []).unshift({ em: String(r['Data e hora']), por: r.Quem, o: r['Ação'] }); });
  const clientes = ctx.clientes.map((r) => ({
    Telefone: fone(r.Telefone), Nome: String(r.Nome || ''), Sexo: r.Sexo || '', Tel: String(r.Tel || '').padStart(4, '0').slice(-4), Finalidade: r.Finalidade || '', Fonte: r.Fonte || '',
    Credito: num(r['Crédito']), Entrada: num(r.Entrada), Parcela: num(r.Parcela), Obs: String(r['Observações'] || ''), cad: num(r['Nº de cadastros']) || 1,
    Status: r.Status || 'Novo', SDR: r.SDR || '', Closer: r.Closer || '', PagoEm: dataIso(r['Pago em']), Atual: String(r['Atualizado em'] || '').slice(0, 16), Log: (logs[fone(r.Telefone)] || []).slice(0, 60),
  }));
  const agenda = ctx.agenda.map((r) => ({
    ID: r.ID, Telefone: fone(r.Telefone), Closer: r.Closer || '', SDR: r['SDR (quem agendou)'] || '', ini: String(r['Início'] || '').slice(0, 16), Status: r.Status || '',
    Resultado: r.Resultado || '', Parecer: r['Parecer da closer'] || '', manha: String(r['Confirmação da manhã'] || ''), min20: String(r['Confirmação de 20 min'] || ''),
  }));
  const disp = ctx.disp.map((d) => ({ Closer: d.Closer, Tipo: d.Tipo, Dia: d['Dia da semana'], Data: dataIso(d.Data), Ini: hm(d['Início']), Fim: hm(d.Fim), Ativo: d.Ativo, L: d._linha }));
  const leads = (ctx.leads || []).map((r) => ({
    ID: r.ID, Telefone: fone(r.Telefone), Nome: String(r.Nome || ''), Tipo: r.Tipo || '', Credito: num(r['Crédito']), Entrada: num(r.Entrada), Parcela: num(r.Parcela),
    Prazo: String(r.Prazo || ''), Contemplada: String(r.Contemplada || ''), Experiencia: String(r['Experiência'] || ''), Disse: String(r['O que disse'] || ''), ObsDeia: String(r['Observação da Deia'] || ''),
    EtapaDeia: String(r['Etapa na Deia'] || ''), Origem: String(r.Origem || ''), Status: r.Status || 'Novo', Responsavel: String(r['Responsável'] || ''), Obs: String(r['Obs da Paula'] || ''),
    Recebido: String(r['Recebido em'] || ''), Atualizado: String(r['Atualizado em'] || ''), Quem: String(r['Quem mexeu'] || ''), Tf: String(r['Nosso número'] || '').padStart(4, '0').slice(-4).replace(/^0000$/, ''),
    Chamou: String(r['Chamou em'] || '') || (r.Status && r.Status !== 'Novo' ? String(r['Atualizado em'] || '') : ''), Ultimo: String(r['Último contato'] || ''), Tent: num(r.Tentativas), Ret: String(r['Voltar a falar em'] || ''), Obj: String(r.Objetivo || ''),
    CredF: String(r['Faixa de crédito'] || ''), EntF: String(r['Faixa de entrada'] || ''), ParF: String(r['Faixa de parcela'] || ''), Mail: String(r['E-mail'] || ''), Camp: String(r['Campanha / anúncio'] || ''), Motivo: String(r.Motivo || ''), Temp: String(r.Temperatura || ''),
  }));
  return { leads, eu: ctx.eu, pessoas: ctx.pessoas.map((p) => ({ nome: p.nome, perfil: p.perfil })), closers: ctx.closers.map((p) => ({ nome: p.nome, meet: p.meet })), config: ctx.config, clientes, agenda, disp, agora: agora(), listas: { FIN, FONTE } };
}

/* ---------- validações ---------- */
function validarCampos(c) {
  const t = (x) => String(x == null ? '' : x).trim();
  if (!t(c.nome)) throw new Erro('Preencha o nome completo.');
  if (!['F', 'M'].includes(c.sexo)) throw new Erro('Escolha o sexo.');
  if (!/^\d{4}$/.test(t(c.tf))) throw new Erro('Preencha o Tel: os 4 últimos dígitos do nosso número que está falando com o cliente.');
  if (!FIN.includes(c.fin)) throw new Erro('Escolha a finalidade.');
  if (!FONTE.includes(c.fonte)) throw new Erro('Escolha a fonte de prospecção.');
  if (!(num(c.cred) > 0)) throw new Erro('Preencha o crédito desejado.');
  if (t(c.obs).length < 3) throw new Erro('Preencha as observações adicionais.');
}

async function logar(ctx, tel, texto) { await adicionar('Log', [[agora(), ctx.eu.nome, texto, tel, '']]).catch(() => {}); }
const achaCli = (ctx, tel) => ctx.clientes.find((r) => fone(r.Telefone) === tel);
const ativa = (a) => norm(a.Status) === 'agendada';
const cliGravar = (r) => gravar(`'Clientes'!A${r._linha}:${letra(CLI.length - 1)}${r._linha}`, [linhaDe(CLI, r)]);
const agGravar = (r) => gravar(`'Agenda'!A${r._linha}:${letra(AG.length - 1)}${r._linha}`, [linhaDe(AG, r)]);

function conferirHorario(ctx, closer, inicio, ignorarId) {
  const cl = ctx.closers.find((x) => norm(x.nome) === norm(closer));
  if (!cl) throw new Erro('Closer inválido.');
  const d = dataIso(String(inicio).slice(0, 10)), h = hm(String(inicio).slice(11));
  const ini = d + ' ' + h;
  if (!d || !h || ini <= agora()) throw new Erro('Horário inválido ou já passou.');
  if (!slotsDoDia(ctx.disp, cl.nome, d).includes(h)) throw new Erro('Fora da agenda do closer.', 409);
  if (ctx.agenda.some((a) => ativa(a) && a.ID !== ignorarId && norm(a.Closer) === norm(cl.nome) && String(a['Início']).slice(0, 16) === ini)) throw new Erro('Esse horário acabou de ser ocupado.', 409);
  return { cl, ini };
}
/** Reuniões agendadas cujo horário já acabou e ainda não têm resultado (cancelar/reagendar também resolvem). */
const pendentes = (ctx, nome, ignorarId) => ctx.agenda.filter((a) => ativa(a) && a.ID !== ignorarId && norm(a.Closer) === norm(nome) && somaMin(String(a['Início']).slice(0, 16), 30) <= agora())
  .sort((x, y) => (String(x['Início']) < String(y['Início']) ? -1 : 1));
function travaPendencia(ctx, ignorarId) {
  if (ctx.eu.perfil === 'sdr') return;
  const p = pendentes(ctx, ctx.eu.nome, ignorarId)[0];
  if (!p) return;
  const cli = achaCli(ctx, fone(p.Telefone));
  const q = String(p['Início']);
  throw new Erro(`Conclua o resultado pendente da reunião de ${cli ? cli.Nome : p.Telefone} (${q.slice(8, 10)}/${q.slice(5, 7)} às ${q.slice(11, 16)}) antes de agendar. Registre o resultado, reagende ou cancele.`, 409, { pendencia: true });
}
const podeMexer = (ctx, a) => ctx.eu.perfil === 'gestor' || (ctx.eu.perfil === 'closer' && norm(a.Closer) === norm(ctx.eu.nome)) || (ctx.eu.perfil === 'sdr' && norm(a['SDR (quem agendou)']) === norm(ctx.eu.nome));
const ehCloserDe = (ctx, a) => ctx.eu.perfil === 'gestor' || (ctx.eu.perfil === 'closer' && norm(a.Closer) === norm(ctx.eu.nome));

const leadGravar = (r) => gravar(`'Leads'!A${r._linha}:${letra(LEADS.length - 1)}${r._linha}`, [linhaDe(LEADS, r)]);
const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

/** Aceita 'YYYY-MM-DD HH:MM', 'YYYY-MM-DDTHH:MM' ou ISO com fuso; devolve 'YYYY-MM-DD HH:MM' no horário de São Paulo ('' se não entender). */
function dataHora(v) {
  const x = String(v == null ? '' : v).trim();
  if (!x) return '';
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(x)) return x.replace('T', ' ');
  const d = new Date(x);
  return isNaN(d) ? '' : d.toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 16);
}
/** Quem recebe o lead: a closer escolhida no envio, senão a da Configuração, senão a primeira closer (não o gestor). */
function respPadrao(ctx, nome) {
  const por = (n) => ctx.closers.find((x) => n && norm(x.nome) === norm(n));
  return (por(nome) || por(ctx.config.leads.resp) || ctx.closers.find((x) => x.perfil === 'closer') || ctx.closers[0] || { nome: '' }).nome;
}
/** A aba Leads é criada no primeiro lead; se faltar coluna nova no cabeçalho, completa (só no fim). */
async function garantirLeads(ctx) {
  if (!ctx.leadsCab) { await criarAba('Leads', LEADS); ctx.leadsCab = LEADS.length; }
  else if (ctx.leadsCab < LEADS.length) { await gravar(`'Leads'!A1:${letra(LEADS.length - 1)}1`, [LEADS]); ctx.leadsCab = LEADS.length; }
}
/** Cliente chegou numa etapa de venda fechada: o lead dele vira "Fechou" sozinho. */
async function sincronizarLead(ctx, tel, status) {
  if (!trava(status)) return;
  const ld = (ctx.leads || []).find((r) => fone(r.Telefone) === tel);
  if (!ld || ld.Status === 'Fechou') return;
  await leadGravar({ ...ld, Status: 'Fechou', 'Voltar a falar em': '', 'Chamou em': ld['Chamou em'] || agora(), 'Atualizado em': agora(), 'Quem mexeu': ctx.eu.nome }).catch(() => {});
}

/* ---------- ações ---------- */
export const acoes = {
  // Chega do sistema de WhatsApp (chave da Deia, perfil SDR) ou de uma ligação do Instagram (Zapier/Make com uma chave de SDR).
  // Mesmo telefone = mesma linha: atualiza os dados e o que a pessoa disse, mas nunca mexe no Status nem na Obs que a Paula marcou.
  async receberLead(ctx, c) {
    if (!['sdr', 'gestor'].includes(ctx.eu.perfil)) throw new Erro('Só a SDR (ou o gestor) manda lead.', 403);
    const tel = fone(c.telefone);
    if (tel.length < 10 || tel.length > 11) throw new Erro('Telefone inválido.');
    const t = agora();
    const dados = {
      Telefone: tel, Nome: txt(c.nome, 80), Tipo: txt(c.tipo, 40), 'Crédito': num(c.cred) || '', Entrada: num(c.ent) || '', Parcela: num(c.par) || '', Prazo: txt(c.prazo, 60),
      Contemplada: txt(c.contemplada, 20), 'Experiência': txt(c.experiencia, 60), 'O que disse': txt(c.resumo, 500), 'Observação da Deia': txt(c.obs, 200), 'Etapa na Deia': txt(c.etapa, 40),
      Origem: txt(c.origem, 80) || 'WhatsApp', 'Atualizado em': t, 'Nosso número': /^\d{4}$/.test(String(c.tf || '')) ? String(c.tf) : '',
      Objetivo: txt(c.objetivo, 60), 'Faixa de crédito': txt(c.faixa_credito, 40), 'Faixa de entrada': txt(c.faixa_entrada, 40), 'Faixa de parcela': txt(c.faixa_parcela, 40),
      'E-mail': txt(c.email, 80), 'Campanha / anúncio': txt(c.campanha, 120), 'ID Meta': txt(c.id_meta, 40),
    };
    await garantirLeads(ctx);
    const ex = ctx.leads.find((r) => fone(r.Telefone) === tel || (dados['ID Meta'] && String(r['ID Meta'] || '') === dados['ID Meta']));
    if (ex) {
      // valor/tipo vazio no envio não apaga o que já tinha
      for (const k of Object.keys(dados)) if (dados[k] === '' && ex[k] !== '' && ex[k] != null) delete dados[k];
      await leadGravar({ ...ex, ...dados });
      return { id: ex.ID, status: ex.Status || 'Novo', msg: 'Lead atualizado.' };
    }
    const novo = { ID: id('L'), ...dados, Status: 'Novo', 'Responsável': respPadrao(ctx, c.closer), 'Obs da Paula': '', 'Recebido em': dataHora(c.recebido) || t, 'Quem mexeu': ctx.eu.nome };
    await adicionar('Leads', [linhaDe(LEADS, novo)]);
    await logar(ctx, tel, 'Lead com interesse chegou do WhatsApp');
    return { id: novo.ID, status: 'Novo', msg: 'Lead recebido.' };
  },

  // Lead digitado na mão: só nome e telefone são obrigatórios
  async novoLead(ctx, c) {
    const tel = fone(c.telefone), nome = txt(c.nome, 80);
    if (nome.length < 2) throw new Erro('Preencha o nome.');
    if (tel.length < 10 || tel.length > 11) throw new Erro('Telefone inválido. Use DDD + número.');
    if (ctx.leads.some((r) => fone(r.Telefone) === tel)) throw new Erro('Esse telefone já está em Leads.', 409);
    if (achaCli(ctx, tel)) throw new Erro('Esse telefone já é cliente.', 409);
    await garantirLeads(ctx);
    const t = agora();
    const novo = { ID: id('L'), Telefone: tel, Nome: nome, Tipo: FIN.includes(c.tipo) ? c.tipo : '', 'Crédito': num(c.cred) || '', Origem: 'Manual', Status: 'Novo', 'Responsável': respPadrao(ctx), 'Obs da Paula': txt(c.obs, 500), 'Recebido em': t, 'Atualizado em': t, 'Quem mexeu': ctx.eu.nome };
    await adicionar('Leads', [linhaDe(LEADS, novo)]);
    await logar(ctx, tel, 'Lead cadastrado na mão');
    return { msg: 'Lead salvo. Já está em "Pra chamar".' };
  },

  // Planilha inteira (o painel já normaliza as colunas no navegador). Ignora telefone que já está em Leads, em Clientes ou repetido no arquivo.
  async importarLeads(ctx, c) {
    const rows = Array.isArray(c.linhas) ? c.linhas : [];
    if (!rows.length) throw new Erro('A planilha veio vazia.');
    if (rows.length > 2000) throw new Erro('Passou de 2.000 linhas. Divida a planilha em partes.');
    const arq = txt(c.arquivo, 60) || 'planilha';
    await garantirLeads(ctx);
    const t = agora();
    const tels = new Set(ctx.leads.map((r) => fone(r.Telefone))), idsMeta = new Set(ctx.leads.map((r) => String(r['ID Meta'] || '')).filter(Boolean)), clis = new Set(ctx.clientes.map((r) => fone(r.Telefone)));
    const res = { ok: 0, lead: 0, cli: 0, rep: 0, inv: 0, total: rows.length };
    const novas = [];
    for (const r of rows) {
      const tel = fone(r.tel), nome = txt(r.nome, 80), idm = txt(r.idx, 40);
      if (tel.length < 10 || tel.length > 11 || nome.length < 2) { res.inv++; continue; }
      if (novas.some((x) => x.Telefone === tel)) { res.rep++; continue; }
      if (tels.has(tel) || (idm && idsMeta.has(idm))) { res.lead++; continue; }
      if (clis.has(tel)) { res.cli++; continue; }
      novas.push({ ID: id('L') + novas.length, Telefone: tel, Nome: nome, Tipo: '', 'Crédito': num(r.cred) || '', Entrada: num(r.ent) || '', Parcela: num(r.par) || '', Origem: 'Planilha: ' + arq, Status: 'Novo', 'Responsável': respPadrao(ctx),
        'Recebido em': dataHora(r.rec) || t, 'Atualizado em': t, 'Quem mexeu': ctx.eu.nome, Objetivo: txt(r.obj, 60), 'Faixa de crédito': txt(r.credF, 40), 'Faixa de entrada': txt(r.entF, 40), 'Faixa de parcela': txt(r.parF, 40),
        'E-mail': txt(r.mail, 80), 'Campanha / anúncio': txt(r.camp, 120), 'ID Meta': idm, 'Obs da Paula': txt(r.obs, 500) });
      res.ok++;
    }
    for (let i = 0; i < novas.length; i += 400) await adicionar('Leads', novas.slice(i, i + 400).map((n) => linhaDe(LEADS, n)));
    await logar(ctx, '', `Importou a planilha ${arq}: ${res.ok} leads novos, ${res.lead} já estavam em Leads, ${res.cli} já eram clientes`);
    return { ...res, msg: `${res.ok} leads importados.` };
  },

  // Clicou em WhatsApp: conta a tentativa e, se estiver ligado, marca "Chamou" com data e hora
  async chamouLead(ctx, c) {
    const tel = fone(c.telefone), ex = ctx.leads.find((r) => fone(r.Telefone) === tel);
    if (!ex) throw new Erro('Lead não encontrado.', 404);
    await garantirLeads(ctx);
    const t = agora(), auto = ctx.config.leads.chamouAuto;
    const novo = { ...ex, 'Último contato': t, Tentativas: (num(ex.Tentativas) || 0) + 1, 'Atualizado em': t, 'Quem mexeu': ctx.eu.nome };
    if (auto && (ex.Status || 'Novo') === 'Novo') { novo.Status = 'Chamou'; if (!novo['Chamou em']) novo['Chamou em'] = t; }
    await leadGravar(novo);
    await logar(ctx, tel, `Lead: chamou no WhatsApp (${novo.Tentativas}ª tentativa)`);
    return { status: novo.Status || 'Novo', tentativas: novo.Tentativas, msg: 'Chamada registrada.' };
  },

  async leadStatus(ctx, c) {
    const tel = fone(c.telefone);
    const ex = ctx.leads.find((r) => fone(r.Telefone) === tel);
    if (!ex) throw new Erro('Lead não encontrado.', 404);
    if (c.status != null && !ST_LEAD.includes(c.status)) throw new Erro('Status inválido.');
    await garantirLeads(ctx);
    const t = agora();
    const novo = { ...ex, 'Atualizado em': t, 'Quem mexeu': ctx.eu.nome };
    const partes = [];
    if (c.status != null) {
      novo.Status = c.status; partes.push(`marcou ${c.status}`);
      if (c.status !== 'Novo' && !novo['Chamou em']) novo['Chamou em'] = t;
      if (['Novo', 'Agendou', 'Fechou', 'Descartado', 'Sem retorno'].includes(c.status)) novo['Voltar a falar em'] = '';
      if (c.status === 'Descartado' && c.motivo != null) novo.Motivo = txt(c.motivo, 60);
      if (c.status === 'Novo') novo.Motivo = '';
    }
    if (c.temp != null) { if (!['Quente', 'Morno', 'Frio', ''].includes(c.temp)) throw new Erro('Temperatura inválida.'); novo.Temperatura = c.temp; partes.push(c.temp ? `marcou ${c.temp}` : 'tirou a temperatura'); }
    if (c.obs != null) { novo['Obs da Paula'] = txt(c.obs, 500); partes.push(`anotou "${txt(c.obs, 100)}"`); }
    if (c.ret != null) {
      const r = c.ret === '' ? '' : dataHora(c.ret);
      if (c.ret !== '' && !r) throw new Erro('Data de retorno inválida.');
      novo['Voltar a falar em'] = r; partes.push(r ? `voltar a falar em ${r.slice(8, 10)}/${r.slice(5, 7)} ${r.slice(11)}` : 'tirou a data de retorno');
    }
    if (c.responsavel != null) {
      if (ctx.eu.perfil !== 'gestor') throw new Erro('Só o gestor passa o lead pra outra pessoa.', 403);
      const p = ctx.closers.find((x) => norm(x.nome) === norm(c.responsavel));
      if (!p) throw new Erro('Escolha uma closer.');
      novo['Responsável'] = p.nome; partes.push(`passou pra ${p.nome}`);
    }
    await leadGravar(novo);
    await logar(ctx, tel, 'Lead: ' + (partes.join(', ') || 'atualizado'));
    return { msg: c.status != null ? `Lead marcado como ${c.status}.` : c.ret != null ? 'Retorno salvo.' : c.responsavel != null ? 'Lead passado.' : 'Observação salva.' };
  },

  // Editar os dados do lead antes (ou depois) de chamar; guarda quem mexeu e o que mudou
  async editarLead(ctx, c) {
    const tel = fone(c.telefone), ex = ctx.leads.find((r) => fone(r.Telefone) === tel);
    if (!ex) throw new Erro('Lead não encontrado.', 404);
    const nome = txt(c.nome, 80);
    if (nome.length < 2) throw new Erro('Preencha o nome.');
    await garantirLeads(ctx);
    const t = agora(), novo = { ...ex, 'Atualizado em': t, 'Quem mexeu': ctx.eu.nome };
    const mud = [], set = (k, rot, v) => { if (String(ex[k] == null ? '' : ex[k]) !== String(v)) { mud.push(rot); novo[k] = v; } };
    set('Nome', 'nome', nome); set('Tipo', 'tipo', FIN.includes(c.tipo) ? c.tipo : ''); set('Crédito', 'crédito', num(c.cred) || ''); set('Entrada', 'entrada', num(c.ent) || ''); set('Parcela', 'parcela', num(c.par) || '');
    set('Objetivo', 'objetivo', txt(c.obj, 60)); set('E-mail', 'e-mail', txt(c.mail, 80));
    if (!mud.length) return { msg: 'Nada mudou.' };
    await leadGravar(novo);
    await logar(ctx, tel, 'Lead: editou ' + mud.join(', '));
    return { msg: 'Lead atualizado.' };
  },

  // Histórico de um cliente (o Log inteiro só é lido aqui)
  async historico(ctx, c) {
    const tel = fone(c.telefone);
    return { log: ctx.log.filter((r) => fone(r.Telefone) === tel).reverse().slice(0, 60).map((r) => ({ em: String(r['Data e hora']), por: r.Quem, o: r['Ação'] })) };
  },

  async salvarCliente(ctx, c) {
    const tel = fone(c.telefone);
    if (tel.length < 10 || tel.length > 11) throw new Erro('Telefone inválido. Use DDD + número.');
    validarCampos(c);
    const ex = achaCli(ctx, tel), t = agora(), agendar = !!c.inicio;
    const et = !agendar && ['Negociação', ...ETAPAS.filter((x) => x !== 'Fechado')].includes(c.etapa) ? c.etapa : '';
    const clEt = et ? ctx.closers.find((x) => norm(x.nome) === norm(c.closer)) : null;
    if (et && !clEt) throw new Erro('Escolha o closer desse cliente.');
    const etDados = et ? { Status: et, Closer: clEt.nome, 'Pago em': et === 'Pago' ? hojeStr() : '' } : {};
    if (agendar) travaPendencia(ctx);
    if (ex && trava(ex.Status)) throw new Erro(`Esse cliente já está como ${ex.Status}. Não dá pra agendar de novo.`, 409);
    let h = null;
    if (agendar) {
      h = conferirHorario(ctx, c.closer, c.inicio);
      const jaTem = ctx.agenda.find((a) => ativa(a) && fone(a.Telefone) === tel && String(a['Início']) > t);
      if (jaTem && !c.forcar) throw new Erro(`Esse cliente já tem reunião em ${jaTem['Início'].slice(8, 10)}/${jaTem['Início'].slice(5, 7)} às ${jaTem['Início'].slice(11, 16)}. Marcar outra mesmo assim?`, 409, { aviso: true });
    }
    const dados = { Telefone: tel, Nome: String(c.nome).trim(), Sexo: c.sexo, Tel: String(c.tf).trim(), Finalidade: c.fin, Fonte: c.fonte, 'Crédito': num(c.cred), Entrada: num(c.ent), Parcela: num(c.par), 'Observações': String(c.obs).trim(), 'Atualizado em': t };
    let cadN = 1;
    if (ex) { cadN = (num(ex['Nº de cadastros']) || 1) + 1; await cliGravar({ ...ex, ...dados, 'Nº de cadastros': cadN, ...(agendar ? { Status: 'Reunião agendada', Closer: h.cl.nome } : etDados) }); }
    else await adicionar('Clientes', [linhaDe(CLI, { ID: id('C'), ...dados, 'Nº de cadastros': 1, Status: agendar ? 'Reunião agendada' : 'Novo', SDR: ctx.eu.nome, Closer: agendar ? h.cl.nome : '', 'Cadastrado em': t, 'Pago em': '', ...(agendar ? {} : etDados) })]);
    await logar(ctx, tel, ex ? `Novo cadastro do mesmo telefone (${cadN}x), dados atualizados` : 'Cadastro do cliente');
    if (agendar) {
      await adicionar('Agenda', [linhaDe(AG, { ID: id('A'), Telefone: tel, Closer: h.cl.nome, 'SDR (quem agendou)': ctx.eu.nome, 'Início': h.ini, Fim: somaMin(h.ini, 30), Status: 'Agendada', 'Criado em': t, 'Atualizado em': t })]);
      await logar(ctx, tel, `Agendou reunião com ${h.cl.nome} em ${h.ini.slice(8, 10)}/${h.ini.slice(5, 7)} às ${h.ini.slice(11)}`);
    }
    // veio da aba Leads: marca o lead como agendado (ou chamado)
    const ld = (ctx.leads || []).find((r) => fone(r.Telefone) === tel);
    if (ld && !['Fechou', 'Descartado'].includes(ld.Status)) await leadGravar({ ...ld, Status: agendar ? 'Agendou' : (ld.Status === 'Novo' ? 'Chamou' : ld.Status), 'Chamou em': ld['Chamou em'] || t, 'Voltar a falar em': agendar ? '' : ld['Voltar a falar em'], 'Atualizado em': t, 'Quem mexeu': ctx.eu.nome }).catch(() => {});
    if (et) await sincronizarLead(ctx, tel, et);
    return { msg: (ex ? `Cliente já existia (cadastro nº ${cadN}), dados atualizados. ` : 'Cliente cadastrado. ') + (et ? `Etapa: ${et}.` : agendar ? `Reunião marcada com ${h.cl.nome} em ${h.ini.slice(8, 10)}/${h.ini.slice(5, 7)} às ${h.ini.slice(11)}.` : 'Sem reunião marcada ainda.'), agendou: agendar };
  },

  async editarCliente(ctx, c) {
    const tel = fone(c.telefone), ex = achaCli(ctx, tel);
    if (!ex) throw new Erro('Cliente não encontrado.', 404);
    validarCampos(c);
    await cliGravar({ ...ex, Nome: String(c.nome).trim(), Sexo: c.sexo, Tel: String(c.tf).trim(), Finalidade: c.fin, Fonte: c.fonte, 'Crédito': num(c.cred), Entrada: num(c.ent), Parcela: num(c.par), 'Observações': String(c.obs).trim(), 'Atualizado em': agora() });
    await logar(ctx, tel, 'Editou os dados do cliente');
    return { msg: 'Cliente atualizado.' };
  },

  async cancelar(ctx, c) {
    const a = ctx.agenda.find((x) => x.ID === c.id);
    if (!a) throw new Erro('Reunião não encontrada.', 404);
    if (!podeMexer(ctx, a)) throw new Erro('Você não pode mexer nessa reunião.', 403);
    if (!ativa(a)) throw new Erro('Só dá pra cancelar reunião agendada.', 409);
    const t = agora(), tel = fone(a.Telefone);
    await agGravar({ ...a, Status: 'Cancelada', 'Atualizado em': t });
    const cli = achaCli(ctx, tel);
    if (cli && norm(cli.Status) === norm('Reunião agendada') && !ctx.agenda.some((x) => x.ID !== a.ID && ativa(x) && fone(x.Telefone) === tel)) await cliGravar({ ...cli, Status: 'Novo', 'Atualizado em': t });
    await logar(ctx, tel, `Cancelou a reunião de ${String(a['Início']).slice(8, 10)}/${String(a['Início']).slice(5, 7)} às ${String(a['Início']).slice(11, 16)}`);
    return { msg: 'Reunião cancelada.' };
  },

  async reagendar(ctx, c) {
    const a = ctx.agenda.find((x) => x.ID === c.id);
    if (!a) throw new Erro('Reunião não encontrada.', 404);
    if (!podeMexer(ctx, a)) throw new Erro('Você não pode mexer nessa reunião.', 403);
    const tel = fone(a.Telefone), t = agora();
    const ok = ativa(a) || (norm(a.Status) === 'faltou' && !ctx.agenda.some((x) => ativa(x) && fone(x.Telefone) === tel));
    if (!ok) throw new Erro('Essa reunião não pode ser reagendada.', 409);
    const cli = achaCli(ctx, tel);
    if (cli && trava(cli.Status)) throw new Erro(`Esse cliente já está como ${cli.Status}.`, 409);
    travaPendencia(ctx, a.ID);
    const h = conferirHorario(ctx, a.Closer, c.inicio, a.ID);
    if (ativa(a)) await agGravar({ ...a, Status: 'Reagendada', 'Atualizado em': t });
    await adicionar('Agenda', [linhaDe(AG, { ID: id('A'), Telefone: tel, Closer: a.Closer, 'SDR (quem agendou)': a['SDR (quem agendou)'], 'Início': h.ini, Fim: somaMin(h.ini, 30), Status: 'Agendada', 'Criado em': t, 'Atualizado em': t })]);
    if (cli) await cliGravar({ ...cli, Status: 'Reunião agendada', 'Atualizado em': t });
    await logar(ctx, tel, `Reagendou para ${h.ini.slice(8, 10)}/${h.ini.slice(5, 7)} às ${h.ini.slice(11)}`);
    return { msg: `Reagendado para ${h.ini.slice(8, 10)}/${h.ini.slice(5, 7)} às ${h.ini.slice(11)}. A reunião antiga fica no histórico.` };
  },

  async resultado(ctx, c) {
    const a = ctx.agenda.find((x) => x.ID === c.id);
    if (!a) throw new Erro('Reunião não encontrada.', 404);
    if (!ehCloserDe(ctx, a)) throw new Erro('Só a closer da reunião (ou o gestor) registra o resultado.', 403);
    if (!ativa(a)) throw new Erro('Essa reunião já tem resultado ou foi cancelada.', 409);
    const mapa = { compareceu: ['Realizada', 'Negociação'], fechado: ['Realizada', 'Aguardando documentação'], perdido: ['Realizada', 'Perdido'], faltou: ['Faltou', 'No-show'] }[c.resultado];
    if (!mapa) throw new Erro('Escolha o resultado da reunião.');
    const parecer = String(c.parecer || '').trim();
    if (parecer.length < 5) throw new Erro('O parecer da closer é obrigatório. Escreva o que aconteceu na reunião.');
    const t = agora(), tel = fone(a.Telefone);
    await agGravar({ ...a, Status: mapa[0], Resultado: c.resultado, 'Parecer da closer': parecer, 'Atualizado em': t });
    const cli = achaCli(ctx, tel);
    if (cli && norm(cli.Status) !== 'pago') await cliGravar({ ...cli, Status: mapa[1], 'Atualizado em': t });
    await logar(ctx, tel, `Resultado da reunião: ${c.resultado}. Parecer: ${parecer}`);
    await sincronizarLead(ctx, tel, mapa[1]);
    return { msg: 'Resultado e parecer salvos.' };
  },

  async etapa(ctx, c) {
    const tel = fone(c.telefone), cli = achaCli(ctx, tel);
    if (!cli) throw new Erro('Cliente não encontrado.', 404);
    if (!['Negociação', ...ETAPAS.filter((x) => x !== 'Fechado'), 'Perdido'].includes(c.etapa)) throw new Erro('Etapa inválida.');
    const semCloser = !cli.Closer && ctx.eu.perfil !== 'sdr' ? { Closer: ctx.eu.nome } : {};
    await cliGravar({ ...cli, ...semCloser, Status: c.etapa, 'Atualizado em': agora(), 'Pago em': c.etapa === 'Pago' ? hojeStr() : '' });
    await logar(ctx, tel, `Mudou a etapa da venda para ${c.etapa}`);
    await sincronizarLead(ctx, tel, c.etapa);
    return { msg: `Etapa atualizada: ${c.etapa}.` };
  },

  async confirmar(ctx, c) {
    const a = ctx.agenda.find((x) => x.ID === c.id);
    if (!a) throw new Erro('Reunião não encontrada.', 404);
    if (!ehCloserDe(ctx, a)) throw new Erro('Só a closer da reunião (ou o gestor) confirma com o cliente.', 403);
    const col = c.tipo === 'manha' ? 'Confirmação da manhã' : 'Confirmação de 20 min';
    await agGravar({ ...a, [col]: agora(), 'Atualizado em': agora() });
    return { msg: 'Marcado como enviado.' };
  },

  async liberarHorario(ctx, c) {
    if (ctx.eu.perfil === 'sdr') throw new Erro('Só closer e gestor mexem nos horários.', 403);
    const cl = ctx.closers.find((x) => norm(x.nome) === norm(c.closer));
    if (!cl) throw new Erro('Escolha o closer.');
    if (ctx.eu.perfil === 'closer' && norm(cl.nome) !== norm(ctx.eu.nome)) throw new Erro('Você só mexe nos seus horários.', 403);
    const d = dataIso(c.data), ini = hm(c.ini), fim = hm(c.fim);
    if (!d || d < hojeStr()) throw new Erro('Escolha uma data de hoje em diante.');
    if (!ini || !fim || minutos(ini) >= minutos(fim)) throw new Erro('O horário final precisa ser depois do inicial.');
    const tipo = c.tipo === 'bloqueio' ? 'Bloqueio' : 'Extra';
    await adicionar('Disponibilidade', [[cl.nome, tipo, '', d, ini, fim, 'sim']]);
    await logar(ctx, '', `${tipo === 'Extra' ? 'Liberou horário' : 'Bloqueou horário'} de ${cl.nome} em ${d.slice(8, 10)}/${d.slice(5, 7)}, ${ini} às ${fim}`);
    return { msg: tipo === 'Extra' ? 'Horário liberado. Já dá pra agendar nele.' : 'Horário bloqueado.' };
  },

  async removerHorario(ctx, c) {
    if (ctx.eu.perfil === 'sdr') throw new Erro('Só closer e gestor mexem nos horários.', 403);
    const r = ctx.disp.find((x) => x._linha === Number(c.linha));
    if (!r || !['extra', 'bloqueio'].includes(norm(r.Tipo))) throw new Erro('Horário não encontrado.', 404);
    if (ctx.eu.perfil === 'closer' && norm(r.Closer) !== norm(ctx.eu.nome)) throw new Erro('Você só mexe nos seus horários.', 403);
    await gravar(`'Disponibilidade'!G${r._linha}`, [['não']]);
    await logar(ctx, '', `Removeu ${norm(r.Tipo) === 'extra' ? 'horário extra' : 'bloqueio'} de ${r.Closer} em ${dataIso(r.Data).slice(8, 10)}/${dataIso(r.Data).slice(5, 7)}`);
    return { msg: 'Horário removido.' };
  },

  async salvarConfig(ctx, c) {
    if (ctx.eu.perfil !== 'gestor') throw new Erro('Só o gestor muda as configurações.', 403);
    const lin = {}; objs(await ler(["'Config'!A1:C100"]).then((x) => x[0])).forEach((r) => { lin[String(r.Item).trim()] = r._linha; });
    const set = async (k, v, expl) => { if (lin[k]) await gravar(`'Config'!B${lin[k]}`, [[v]]); else { await adicionar('Config', [[k, v, expl || '']]); } };
    if (c.meta) for (const [nome, n] of Object.entries(c.meta)) { if (ctx.pessoas.some((p) => p.nome === nome)) await set('meta_reunioes_' + nome, Math.max(0, parseInt(n, 10) || 0), 'Reuniões realizadas por dia útil'); }
    if (c.metaProsp) for (const [nome, n] of Object.entries(c.metaProsp)) { if (ctx.pessoas.some((p) => p.nome === nome)) await set('meta_prospeccao_' + nome, Math.max(0, parseInt(n, 10) || 0), 'Prospecção própria: reuniões realizadas por dia útil'); }
    if (c.metaCred != null) await set('meta_credito', num(c.metaCred), 'Meta de crédito pago no mês (por pessoa)');
    if (c.superCred != null) await set('super_meta_credito', num(c.superCred), 'Super meta de crédito pago no mês');
    if (c.leads) {
      const L = c.leads, P = LEADCFG_PADRAO, sn = (v) => (v ? 'sim' : 'não'), ni = (v, d, mx = 365) => Math.min(mx, Math.max(0, parseInt(v, 10) || 0) || d);
      if (c.leads.padrao) {
        for (const [k, v] of Object.entries({ lead_responsavel: '', lead_chamou_auto: 'sim', lead_horas_sem_chamar: P.horasSemChamar, lead_dias_parado: P.diasParado, lead_temperatura: 'sim', lead_tentativas_max: P.tentMax, lead_mensagem: P.msg, lead_motivos: P.motivos.join('|'), meta_chamadas_dia: P.metaChamadas, meet_na_mensagem: 'não', neg_dias_parada: P.negDias, doc_dias_parada: P.docDias, lead_msg_noshow: P.msgNoShow })) await set(k, v, 'Leads (padrão)');
      } else {
        if (L.resp != null) await set('lead_responsavel', ctx.closers.some((x) => x.nome === L.resp) ? L.resp : '', 'Quem recebe os leads novos');
        if (L.chamouAuto != null) await set('lead_chamou_auto', sn(L.chamouAuto), 'Marcar "Chamou" ao clicar no WhatsApp');
        if (L.horasSemChamar != null) await set('lead_horas_sem_chamar', ni(L.horasSemChamar, 1, 720), 'Horas até o lead novo virar alerta');
        if (L.diasParado != null) await set('lead_dias_parado', ni(L.diasParado, 3), 'Dias sem mexer até o lead virar alerta');
        if (L.temp != null) await set('lead_temperatura', sn(L.temp), 'Mostrar Quente/Morno/Frio');
        if (L.tentMax != null) await set('lead_tentativas_max', ni(L.tentMax, 5, 50), 'Tentativas até sugerir "Sem retorno"');
        if (L.msg != null) await set('lead_mensagem', txt(L.msg, 500) || P.msg, 'Mensagem de abertura ({nome}, {closer})');
        if (Array.isArray(L.motivos)) await set('lead_motivos', L.motivos.map((m) => txt(m, 40)).filter(Boolean).join('|') || P.motivos.join('|'), 'Motivos de descarte');
        if (L.metaChamadas != null) await set('meta_chamadas_dia', Math.max(0, parseInt(L.metaChamadas, 10) || 0), 'Meta de leads chamados por dia (0 = desligado)');
        if (L.meetMsg != null) await set('meet_na_mensagem', sn(L.meetMsg), 'Link do Meet na mensagem de confirmação');
        if (L.negDias != null) await set('neg_dias_parada', ni(L.negDias, 3), 'Dias parado em Negociação até alertar');
        if (L.msgNoShow != null) await set('lead_msg_noshow', txt(L.msgNoShow, 500) || P.msgNoShow, 'Mensagem pra recuperar no-show ({nome})');
        if (L.docDias != null) await set('doc_dias_parada', ni(L.docDias, 3), 'Dias parado em Documentação até alertar');
      }
    }
    if (c.folgas != null) await set('folgas', (c.folgas || []).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).join(', '), 'Dias sem expediente');
    if (c.meets) {
      const ah = ctx.acessosRaw[0].map(norm), col = ah.findIndex((x) => x.includes('meet'));
      if (col >= 0) for (const [nome, link] of Object.entries(c.meets)) { const p = ctx.pessoas.find((x) => x.nome === nome); if (p) await gravar(`'Acessos'!${letra(col)}${p._linha}`, [[String(link || '').trim()]]); }
    }
    await logar(ctx, '', 'Mudou as configurações');
    return { msg: 'Configurações salvas.' };
  },
};
