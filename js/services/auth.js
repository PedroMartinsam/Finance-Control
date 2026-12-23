import { db, run } from './api.js';
export const getSession = async () => (await run(db.auth.getSession())).session;
export const signIn = (email, password) => run(db.auth.signInWithPassword({ email, password }));
export const signOut = () => db.auth.signOut({ scope: 'local' });
export const requestReset = (email) => run(db.auth.resetPasswordForEmail(email, { redirectTo: new URL('login.html', location.href.split('#')[0]).href }));
export const setPassword = (password) => run(db.auth.updateUser({ password }));
export const onAuth = (fn) => db.auth.onAuthStateChange(fn);
