/* TrussLab API client. The backend URL is baked in at build time (<meta name="api-url">).
 * With no URL the game runs fully offline; online features show an honest "offline" state. */
(function (root) {
  'use strict';
  const meta = document.querySelector('meta[name="api-url"]');
  const base = ((meta && meta.content) || '').replace(/\/+$/, '');
  let token = null;

  async function req(path, opts) {
    if (!base) throw Object.assign(new Error('Online features are not configured'), { code: 'offline' });
    const o = opts || {};
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), o.timeout || 9000);
    try {
      const res = await fetch(base + path, {
        method: o.method || 'GET',
        headers: Object.assign({ 'Content-Type': 'application/json' }, o.auth && token ? { Authorization: 'Bearer ' + token } : {}),
        body: o.body ? JSON.stringify(o.body) : undefined,
        signal: ctrl.signal
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, code: data.code });
      return data;
    } catch (e) {
      if (e.name === 'AbortError') throw Object.assign(new Error('The server took too long to answer'), { code: 'timeout' });
      if (e instanceof TypeError) throw Object.assign(new Error('Can’t reach the TrussLab server'), { code: 'network' });
      throw e;
    } finally { clearTimeout(timer); }
  }

  root.TL = Object.assign(root.TL || {}, {
    api: {
      enabled: !!base,
      base,
      setToken(t) { token = t || null; },
      hasToken() { return !!token; },
      health: () => req('/api/health', { timeout: 5000 }),
      register: (name) => req('/api/players', { method: 'POST', body: { name } }),
      me: () => req('/api/players/me', { auth: true }),
      rename: (name) => req('/api/players/me', { method: 'PATCH', auth: true, body: { name } }),
      getProgress: () => req('/api/progress', { auth: true }),
      putProgress: (data) => req('/api/progress', { method: 'PUT', auth: true, body: { data } }),
      submitScore: (levelId, design) => req('/api/scores', { method: 'POST', auth: true, body: { levelId, design } }),
      leaderboard: (levelId) => req('/api/leaderboard/' + encodeURIComponent(levelId), { auth: !!token }),
      global: () => req('/api/leaderboard-global', { auth: !!token })
    }
  });
})(window);
