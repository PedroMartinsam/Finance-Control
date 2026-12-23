import { refresh } from '../services/store.js';
/** Chame depois de gravar: relê os cadastros no banco e redesenha a tela atual. */
export async function changed() {
  await refresh();
  document.dispatchEvent(new CustomEvent('data-changed'));
}
