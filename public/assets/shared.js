const API = {
  async request(url, options = {}) {
    const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Lỗi máy chủ (${response.status})`);
    return data;
  },
  get: (url) => API.request(url),
  post: (url, body) => API.request(url, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) }),
  put: (url, body) => API.request(url, { method: 'PUT', body: JSON.stringify(body) }),
  del: (url) => API.request(url, { method: 'DELETE' })
};
function toast(message, type = '') {
  const old = document.querySelector('.toast'); if (old) old.remove();
  const el = document.createElement('div'); el.className = `toast ${type}`; el.innerHTML = I(type==='error'?'stop':'check'); el.appendChild(document.createTextNode(message)); document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}
function esc(value = '') { return String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
async function currentUser() { return (await API.get('/api/me')).user; }
async function logout() { try { await API.post('/api/auth/logout', {}); } finally { location.href = '/'; } }
function formatDuration(sec) { const n = Math.max(0, Math.floor(Number(sec) || 0)); return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`; }
function initials(name = '') { return name.slice(0, 1).toUpperCase() || 'H'; }
