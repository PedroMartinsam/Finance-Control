import { db } from '../config/supabase.js';

/** Executa uma consulta e lança o erro, para a tela tratar num lugar só. */
export async function run(query) {
  const { data, error, count } = await query;
  if (error) {
    // sem sessão, o banco responde "sem permissão": para a pessoa, o que aconteceu foi a sessão terminar
    if (error.code === '42501' && !(await db.auth.getSession()).data.session) throw Object.assign(new Error('SEM_SESSAO'), { code: 'P0001' });
    if (error.code === 'PGRST116') throw new Error('NAO_ENCONTRADO');   // pediu um registro e ele não existe mais
    throw error;
  }
  return count === null || count === undefined ? data : { rows: data, count };
}
export const rpc = (name, args) => run(db.rpc(name, args));

const SMALL = 100;
const PAGE = 1000;   // teto do Supabase por requisição: acima disso ele corta sem avisar
/** Busca todas as páginas. build(query) aplica filtros e PRECISA de ordenação estável. */
export async function fetchAll(build) {
  const rows = [];
  for (let from = 0; ;) {
    const page = await run(build().range(from, from + PAGE - 1));
    rows.push(...page);
    if (page.length < SMALL) return rows;
    from += page.length;            // avança pelo que veio: funciona mesmo se "Max rows" do projeto for menor que 1.000
  }
}

const matches = (row, values) => !!row && Object.entries(values).every(([k, v]) => String(row[k]) === String(v) || (row[k] !== null && v !== null && Number(row[k]) === Number(v)));
/** Insere com id gerado no cliente. Se a resposta anterior se perdeu e o item já está lá igual, considera salvo. */
export async function create(table, values) {
  try { return await run(db.from(table).insert(values).select().single()); } catch (e) {
    if (e.code !== '23505') throw e;
    const row = await run(db.from(table).select('*').eq('id', values.id).maybeSingle());
    if (matches(row, values)) return row;
    throw row ? new Error('JA_REGISTRADO') : e;
  }
}
/** Atualiza só se ninguém mudou o registro desde que a tela o leu. */
export async function update(table, item, values, { relative = false } = {}) {
  const rows = await run(db.from(table).update(values).eq('id', item.id).eq('updated_at', item.updated_at).select());
  if (rows.length) return rows[0];
  const row = await run(db.from(table).select('*').eq('id', item.id).maybeSingle());
  if (!relative && matches(row, values)) return row;   // a gravação anterior deu certo e só a resposta se perdeu
  throw new Error(row ? 'DESATUALIZADO' : 'NAO_ENCONTRADO');
}
export { db };
