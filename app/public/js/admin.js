const form = document.getElementById('create-form');
const optionsBox = document.getElementById('options');
const createError = document.getElementById('create-error');
const list = document.getElementById('poll-list');
const listEmpty = document.getElementById('list-empty');
const listError = document.getElementById('list-error');

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- Create form ----------
function addOptionInput() {
  const n = optionsBox.querySelectorAll('input').length + 1;
  const row = document.createElement('div');
  row.innerHTML = `
    <label for="option-${n}">Option ${n}</label>
    <input id="option-${n}" name="option">`;
  optionsBox.append(row);
}

function resetForm() {
  form.question.value = '';
  optionsBox.innerHTML = '';
  addOptionInput();
  addOptionInput();
}

function showAlert(el, message) {
  el.textContent = message;
  el.classList.toggle('hidden', !message);
}

document.getElementById('add-option').addEventListener('click', addOptionInput);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showAlert(createError, '');
  try {
    await api('POST', '/api/polls', {
      eventId: form.eventId.value,
      question: form.question.value,
      options: [...optionsBox.querySelectorAll('input')].map((i) => i.value),
    });
    resetForm();
    await loadPolls();
  } catch (err) {
    showAlert(createError, err.message);
  }
});

// ---------- Poll list ----------
async function loadPolls() {
  const { polls } = await api('GET', '/api/polls');
  listEmpty.classList.toggle('hidden', polls.length > 0);
  list.innerHTML = polls.map((p) => `
    <li data-poll-id="${p.id}">
      <span class="q">${escapeHtml(p.question)}</span>
      <span class="event">${escapeHtml(p.eventId)}</span>
      <span class="status ${p.status}">${p.status}</span>
      <button type="button" data-action="start" ${p.status === 'draft' ? '' : 'disabled'}>Start</button>
      <button type="button" data-action="close" ${p.status === 'active' ? '' : 'disabled'}>Close</button>
      <button type="button" data-action="delete">Delete</button>
    </li>`).join('');
}

list.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.closest('li').dataset.pollId;
  const { action } = button.dataset;
  showAlert(listError, '');
  try {
    if (action === 'delete') await api('DELETE', `/api/polls/${id}`);
    else await api('POST', `/api/polls/${id}/${action}`);
    await loadPolls();
  } catch (err) {
    showAlert(listError, err.message);
  }
});

// ---------- Shopping ads ----------
const adForm = document.getElementById('ad-form');
const adCreateError = document.getElementById('ad-create-error');
const adList = document.getElementById('ad-list');
const adsEmpty = document.getElementById('ads-empty');
const adListError = document.getElementById('ad-list-error');

adForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showAlert(adCreateError, '');
  try {
    await api('POST', '/api/ads', {
      eventId: adForm.eventId.value,
      product: adForm.product.value,
      // valueAsNumber is NaN for an empty field (sent as null): the API rejects it instead of
      // the form silently turning "" into 0.
      price: adForm.price.valueAsNumber,
      url: adForm.url.value,
      showAt: adForm.showAt.valueAsNumber,
    });
    adForm.product.value = '';
    adForm.price.value = '';
    adForm.url.value = '';
    adForm.showAt.value = '0';
    await loadAds();
  } catch (err) {
    showAlert(adCreateError, err.message);
  }
});

async function loadAds() {
  const { ads } = await api('GET', '/api/ads');
  adsEmpty.classList.toggle('hidden', ads.length > 0);
  adList.innerHTML = ads.map((a) => `
    <li data-ad-id="${a.id}">
      <span class="q">${escapeHtml(a.product)} · ${formatPrice(a.price)}</span>
      <span class="event">${escapeHtml(a.eventId)}</span>
      <span>at ${a.showAt}s</span>
      <button type="button" data-action="delete-ad">Delete</button>
    </li>`).join('');
}

adList.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action="delete-ad"]');
  if (!button) return;
  showAlert(adListError, '');
  try {
    await api('DELETE', `/api/ads/${button.closest('li').dataset.adId}`);
    await loadAds();
  } catch (err) {
    showAlert(adListError, err.message);
  }
});

// ---------- Paywalls ----------
const paywallForm = document.getElementById('paywall-form');
const paywallSetError = document.getElementById('paywall-set-error');
const paywallSaved = document.getElementById('paywall-saved');
const paywallList = document.getElementById('paywall-list');
const paywallsEmpty = document.getElementById('paywalls-empty');
const paywallListError = document.getElementById('paywall-list-error');

paywallForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showAlert(paywallSetError, '');
  paywallSaved.classList.add('hidden');
  try {
    await api('PUT', `/api/events/${encodeURIComponent(paywallForm.eventId.value)}/paywall`, {
      name: paywallForm.name.value,
      price: paywallForm.price.valueAsNumber,
    });
    paywallForm.name.value = '';
    paywallForm.price.value = '';
    await loadPaywalls();
    paywallSaved.classList.remove('hidden');
  } catch (err) {
    showAlert(paywallSetError, err.message);
  }
});

async function loadPaywalls() {
  const { paywalls } = await api('GET', '/api/paywalls');
  paywallsEmpty.classList.toggle('hidden', paywalls.length > 0);
  paywallList.innerHTML = paywalls.map((p) => `
    <li data-event-id="${escapeHtml(p.eventId)}">
      <span class="q">${escapeHtml(p.name)} · ${formatPrice(p.price)}</span>
      <span class="event">${escapeHtml(p.eventId)}</span>
      <button type="button" data-action="delete-paywall">Delete</button>
    </li>`).join('');
}

paywallList.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action="delete-paywall"]');
  if (!button) return;
  showAlert(paywallListError, '');
  paywallSaved.classList.add('hidden');
  try {
    await api('DELETE', `/api/events/${encodeURIComponent(button.closest('li').dataset.eventId)}/paywall`);
    await loadPaywalls();
  } catch (err) {
    showAlert(paywallListError, err.message);
  }
});

// ---------- Boot ----------
(async () => {
  await renderTopbar();
  resetForm();
  await Promise.all([loadPolls(), loadAds(), loadPaywalls()]);
})();
