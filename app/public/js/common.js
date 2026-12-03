// Shared helpers: JSON fetch + top bar with the signed-in user.
async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error ?? `Request failed with ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Same price format on admin and watch: "$89.00".
const formatPrice = (price) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(price);

async function renderTopbar() {
  const { user } = await api('GET', '/api/me');
  const bar = document.querySelector('header.topbar');
  bar.innerHTML = `
    <span class="brand">Intervideo</span>
    <nav aria-label="Main">
      <a href="/watch/demo">Watch</a>
      ${user.role === 'admin' ? '<a href="/admin">Admin</a>' : ''}
    </nav>
    <span>Signed in as ${user.email}</span>
    <button type="button" id="logout">Sign out</button>`;
  bar.querySelector('#logout').addEventListener('click', async () => {
    await api('POST', '/api/logout');
    location.assign('/login');
  });
  return user;
}
