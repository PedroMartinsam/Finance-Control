import { dateBR } from './format.js';
const MESSAGES = {
  SEM_SESSAO: 'Sua sessão terminou. Entre de novo para continuar.', NAO_ENCONTRADO: 'Este registro não existe mais. A tela foi atualizada.',
  DATA_FUTURA: 'A data não pode estar no futuro para algo já pago ou recebido.', CATEGORIA_INVALIDA: 'Escolha uma categoria válida para este tipo de lançamento.',
  CONTA_INVALIDA: 'Escolha uma conta ou um cartão válido.', JA_REGISTRADO: 'Este lançamento já foi salvo com outros dados. Feche esta janela para ver a versão gravada.',
  DESATUALIZADO: 'Houve uma mudança em outra aba ou aparelho. Feche esta janela e abra de novo: a tela já foi atualizada.', JA_PAGO: 'Esta conta já está paga. Desfaça o pagamento antes de mudar.',
  CANCELADO: 'Esta conta está cancelada. Reative antes de pagar.', ESTORNO_EXCEDE: 'O total de estornos não pode passar do valor da compra.',
  TEM_ESTORNO: 'Esta compra tem estorno. Exclua o estorno primeiro.', EM_USO: 'Há lançamentos ligados a este item. Arquive em vez de excluir.',
  ESCRITA_DIRETA: 'Operação não permitida.', CONTA_COM_RECORRENCIA: 'Há recorrências ativas nesta conta. Encerre ou mude de conta antes de arquivar.',
  DATAS_DA_FATURA: 'O fechamento precisa ficar entre os fechamentos da fatura anterior e da seguinte, e o vencimento depois dele.',
};
const PG = { 23505: 'Já existe um item com este nome.', 23503: 'Há lançamentos ligados a este item. Arquive em vez de excluir.', 23514: 'Algum valor está fora do permitido. Confira os campos.', 22003: 'O valor é grande demais.', 22007: 'Data inválida.', 22008: 'Data inválida.', 42501: 'Sem permissão. Confira se os quatro arquivos SQL foram executados.', PGRST202: 'O banco está sem as funções do sistema. Execute os quatro arquivos SQL do README.', PGRST205: 'O banco está sem as tabelas do sistema. Execute os quatro arquivos SQL do README.', '42P01': 'O banco está sem as tabelas do sistema. Execute os quatro arquivos SQL do README.' };

/** Traduz erros do Supabase, do banco e de rede para uma frase que diz o que fazer. */
export function explain(error) {
  const msg = error?.message || '';
  if (msg === 'DATA_ANTES_DO_SALDO_INICIAL') return error.details ? `Esta conta começa em ${dateBR(error.details)}. Use uma data a partir desse dia ou mude o início da conta em Ajustes.` : 'Há lançamentos anteriores a essa data. Escolha uma data inicial mais antiga.';
  if (msg === 'VALOR_ACIMA_DA_DIVIDA') return `O valor é maior que o saldo em aberto do cartão (R$ ${String(error.details || '').replace('.', ',')}).`;
  if (msg === 'DADOS_INVALIDOS') return `Confira este campo: ${error.details || 'há um valor inválido'}.`;
  if (MESSAGES[msg]) return MESSAGES[msg];
  if (isNetwork(error)) return 'Sem conexão com o servidor. O que você digitou continua aqui: verifique a internet e tente de novo.';
  if (isExpired(error)) return MESSAGES.SEM_SESSAO;
  const auth = { invalid_credentials: 'E-mail ou senha incorretos.', email_not_confirmed: 'Confirme seu e-mail antes de entrar.', weak_password: 'Use uma senha mais longa, com pelo menos 10 caracteres.', same_password: 'A nova senha precisa ser diferente da atual.', over_request_rate_limit: 'Muitas tentativas. Espere alguns minutos.', over_email_send_rate_limit: 'Muitos e-mails enviados. Espere alguns minutos.' };
  return auth[error?.code] || PG[error?.code] || 'Não foi possível concluir. Tente de novo em instantes.';
}
/** A tela mostrava algo que já mudou no banco: vale reler tudo. */
export const isStale = (e) => ['DESATUALIZADO', 'JA_REGISTRADO', 'JA_PAGO', 'NAO_ENCONTRADO', 'CANCELADO', 'VALOR_ACIMA_DA_DIVIDA'].includes(e?.message);
export const isNetwork = (e) => !navigator.onLine || /fetch|network|load failed|timeout/i.test(e?.message || '') || e?.name === 'AuthRetryableFetchError';
export const isExpired = (e) => e?.message === 'SEM_SESSAO' || e?.code === 'PGRST301' || e?.code === 'PGRST303' || /jwt expired/i.test(e?.message || '');
