// Preferências deste navegador (última conta, categorias recentes). Nenhum dado financeiro fica aqui.
export const getPref = (key, fallback = null) => { try { return JSON.parse(localStorage.getItem(`fc:${key}`)) ?? fallback; } catch { return fallback; } };
export const setPref = (key, value) => { try { localStorage.setItem(`fc:${key}`, JSON.stringify(value)); } catch { /* preferência é opcional */ } };
