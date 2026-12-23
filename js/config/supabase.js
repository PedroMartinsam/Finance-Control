import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

/** Devolve uma mensagem se a configuração estiver incompleta ou perigosa; senão, null. */
export function configProblem() {
  if (/SEU-PROJETO/.test(SUPABASE_URL) || /SUA-CHAVE/.test(SUPABASE_KEY)) return 'Preencha a URL e a chave do seu projeto em js/config/config.js.';
  if (isSecretKey(SUPABASE_KEY)) return 'A chave em js/config/config.js é secreta e dá acesso total aos dados. Troque pela chave publishable e revogue a secreta no painel do Supabase.';
  const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '';
  if (!csp.includes(new URL(SUPABASE_URL).origin)) return 'O endereço na linha Content-Security-Policy de index.html e login.html precisa ser o mesmo de js/config/config.js.';
  return null;
}

function isSecretKey(key) {
  if (key.startsWith('sb_secret_')) return true;
  try { return JSON.parse(atob(key.split('.')[1])).role === 'service_role'; } catch { return false; }
}

const isLogin = document.documentElement.dataset.page === 'login';
export const db = configProblem() ? null : window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: isLogin, flowType: 'implicit' },
});
