const form = document.getElementById('login-form');
const errorBox = document.getElementById('login-error');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.classList.add('hidden');
  try {
    const { user } = await api('POST', '/api/login', {
      email: form.email.value.trim(),
      password: form.password.value,
    });
    const next = new URLSearchParams(location.search).get('next');
    // Only allow same-site relative redirects.
    const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
    location.assign(safeNext ?? (user.role === 'admin' ? '/admin' : '/watch/demo'));
  } catch (err) {
    errorBox.textContent = err.status === 401 ? 'Invalid email or password' : 'Something went wrong';
    errorBox.classList.remove('hidden');
  }
});
