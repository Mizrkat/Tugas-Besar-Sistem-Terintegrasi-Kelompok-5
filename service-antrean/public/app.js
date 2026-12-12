const KEY_STORAGE = 'service_antrean_api_key_v1';

const TAB_META = {
  board: { kicker: 'DISPLAY RUANG TUNGGU', title: 'Layar Pemanggilan Antrean' },
  loket: { kicker: 'LOKET PENDAFTARAN', title: 'Ambil Nomor & Pendaftaran Pasien' },
  pasien: { kicker: 'MASTER DATA', title: 'Direktori Pasien' },
  poli: { kicker: 'MASTER DATA', title: 'Daftar Poli Klinik' },
};

const state = {
  apiKey: localStorage.getItem(KEY_STORAGE) || '',
  date: todayWib(),
  autoRefresh: true,
  activeTab: 'board',
  health: null,
  poli: [],
  pasien: [],
  antrean: [],
};

let timer = null;

function todayWib() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function timeWib(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}

function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${kind === 'err' ? 'err' : ''}`;
  el.textContent = msg;
  document.getElementById('toast-stack').appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && state.apiKey) headers['x-api-key'] = state.apiKey;

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { error: text || `HTTP ${res.status}` }; }

  if (!res.ok) {
    const err = new Error(data?.error ? `${data.error}${data.details ? ` — ${data.details}` : ''}` : `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function updateClock() {
  const now = new Date();
  document.getElementById('live-clock').textContent = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(now);
  document.getElementById('live-date').textContent = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);
}

async function refreshAll({ silent = false } = {}) {
  const dot = document.getElementById('health-dot');
  const meta = document.getElementById('health-meta');
  const authNotice = document.getElementById('auth-notice');
  const errNotice = document.getElementById('error-notice');

  try {
    state.health = await api('/api/health', { auth: false });
    dot.className = 'sq-dot ok';
    meta.textContent = `ok · ${state.health.storage}`;
  } catch (err) {
    state.health = null;
    dot.className = 'sq-dot err';
    meta.textContent = 'offline';
    errNotice.textContent = `Tidak dapat menghubungi /api/health: ${err.message}`;
    errNotice.classList.remove('hidden');
    return;
  }

  try {
    const [poli, pasien, antrean] = await Promise.all([
      api('/api/poli'),
      api('/api/pasien'),
      api(`/api/antrean?tanggal=${encodeURIComponent(state.date)}`),
    ]);
    state.poli = poli;
    state.pasien = pasien;
    state.antrean = antrean;
    authNotice.classList.add('hidden');
    errNotice.classList.add('hidden');
  } catch (err) {
    if (err.status === 401) {
      authNotice.classList.remove('hidden');
      errNotice.classList.add('hidden');
    } else {
      authNotice.classList.add('hidden');
      errNotice.textContent = `Gagal memuat data dari backend: ${err.message}`;
      errNotice.classList.remove('hidden');
      if (!silent) toast(err.message, 'err');
    }
  }

  renderAll();
}

function renderAll() {
  populateSelects();
  renderBoard();
  renderPasien();
  renderPoli();
}

function populateSelects() {
  for (const id of ['filter-poli', 'antrean-poli', 'call-poli']) {
    const sel = document.getElementById(id);
    const prev = sel.value;
    const isFilter = id === 'filter-poli';
    sel.innerHTML =
      (isFilter ? '<option value="">Semua Poli</option>' : '<option value="">-- Pilih poli --</option>') +
      state.poli.map((p) => `<option value="${p.id}">[${esc(p.kode)}] ${esc(p.nama)}</option>`).join('');
    if (prev && state.poli.some((p) => String(p.id) === String(prev))) {
      sel.value = prev;
    } else if (!isFilter && state.poli.length && !sel.value) {
      sel.value = String(state.poli[0].id);
    }
  }

  const pSel = document.getElementById('antrean-pasien');
  const prevP = pSel.value;
  pSel.innerHTML =
    '<option value="">-- Pilih pasien --</option>' +
    state.pasien.map((p) => `<option value="${p.id}">${esc(p.nama)} (${esc(p.no_rm)})</option>`).join('');
  if (prevP && state.pasien.some((p) => String(p.id) === String(prevP))) {
    pSel.value = prevP;
  }
}

function renderBoard() {
  const counts = { menunggu: 0, dipanggil: 0, selesai: 0, batal: 0 };
  for (const a of state.antrean) {
    if (counts[a.status] !== undefined) counts[a.status]++;
  }
  document.getElementById('stat-menunggu').textContent = counts.menunggu;
  document.getElementById('stat-dipanggil').textContent = counts.dipanggil;
  document.getElementById('stat-selesai').textContent = counts.selesai;
  document.getElementById('stat-batal').textContent = counts.batal;

  const grid = document.getElementById('board-grid');
  if (!state.poli.length) {
    grid.innerHTML = '<div class="empty-block">Belum ada data poli yang termuat.</div>';
  } else {
    grid.innerHTML = state.poli
      .map((p) => {
        const rows = state.antrean.filter((a) => a.poli_id === p.id);
        const called = rows
          .filter((a) => a.status === 'dipanggil')
          .sort((a, b) => (b.dipanggil_at || '').localeCompare(a.dipanggil_at || ''))[0];
        const waiting = rows.filter((a) => a.status === 'menunggu').sort((a, b) => a.nomor_urut - b.nomor_urut);
        const nextNum = waiting[0]?.nomor || '—';
        return `
          <article class="board-card ${called ? 'is-calling' : ''}">
            <div class="board-card-head">
              <span class="board-poli-name">${esc(p.nama)}</span>
              <span class="board-poli-code">KODE ${esc(p.kode)}</span>
            </div>
            <div class="board-card-body">
              <div class="board-label">${called ? 'Sedang Dipanggil' : 'Belum Memanggil'}</div>
              <div class="board-number">${called ? esc(called.nomor) : '---'}</div>
              <div class="board-patient">${called ? esc(called.pasien?.nama || 'Pasien') : 'Ruang periksa siap'}</div>
              <div class="board-time">${called ? `Dipanggil ${timeWib(called.dipanggil_at)} WIB` : 'Menunggu panggilan loket / dokter'}</div>
            </div>
            <div class="board-card-foot">
              <span>Menunggu: <strong>${waiting.length}</strong></span>
              <span class="mono">Berikutnya: ${esc(nextNum)}</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  const fPoli = document.getElementById('filter-poli').value;
  const fStatus = document.getElementById('filter-status').value;
  const filtered = state.antrean.filter((a) => {
    if (fPoli && String(a.poli_id) !== fPoli) return false;
    if (fStatus && a.status !== fStatus) return false;
    return true;
  });

  const tbody = document.getElementById('antrean-tbody');
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-row">Tidak ada antrean untuk tanggal dan filter ini.</td></tr>';
  } else {
    tbody.innerHTML = filtered
      .map((a) => {
        const actions = [];
        if (a.status === 'menunggu') {
          actions.push(`<button class="btn btn-signal btn-xs" data-act="status" data-id="${a.id}" data-status="dipanggil" type="button">Panggil</button>`);
          actions.push(`<button class="btn btn-danger btn-xs" data-act="batal" data-id="${a.id}" data-nomor="${esc(a.nomor)}" type="button">Batal</button>`);
        } else if (a.status === 'dipanggil') {
          actions.push(`<button class="btn btn-primary btn-xs" data-act="status" data-id="${a.id}" data-status="selesai" type="button">Selesai</button>`);
          actions.push(`<button class="btn btn-danger btn-xs" data-act="batal" data-id="${a.id}" data-nomor="${esc(a.nomor)}" type="button">Batal</button>`);
        }
        return `
          <tr>
            <td class="mono"><strong>${esc(a.nomor)}</strong></td>
            <td>${esc(a.poli?.nama || `#${a.poli_id}`)}</td>
            <td>
              <div><strong>${esc(a.pasien?.nama || `#${a.pasien_id}`)}</strong></div>
              <div class="sub mono">${esc(a.pasien?.no_rm || '')}</div>
            </td>
            <td>${esc(a.keluhan || '—')}</td>
            <td><span class="tag tag-${esc(a.status)}">${esc(a.status)}</span></td>
            <td class="mono sub">${timeWib(a.dipanggil_at || a.created_at)}</td>
            <td class="col-right"><div class="action-strip">${actions.join('') || '<span class="sub">—</span>'}</div></td>
          </tr>
        `;
      })
      .join('');
  }
}

function renderPasien() {
  const q = document.getElementById('search-pasien').value.trim().toLowerCase();
  const rows = state.pasien.filter((p) => {
    if (!q) return true;
    return (
      (p.nama || '').toLowerCase().includes(q) ||
      (p.nik || '').toLowerCase().includes(q) ||
      (p.no_rm || '').toLowerCase().includes(q)
    );
  });

  const tbody = document.getElementById('pasien-tbody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-row">Belum ada data pasien.</td></tr>';
  } else {
    tbody.innerHTML = rows
      .map(
        (p) => `
        <tr>
          <td class="mono">${esc(p.no_rm)}</td>
          <td><strong>${esc(p.nama)}</strong></td>
          <td class="mono">${esc(p.nik || '—')}</td>
          <td class="mono">${esc(p.jenis_kelamin)} · ${esc(p.tanggal_lahir || '—')}</td>
          <td>
            <div class="mono">${esc(p.no_hp || '—')}</div>
            <div class="sub">${esc(p.alamat || '')}</div>
          </td>
          <td class="col-right">
            <button class="btn btn-danger btn-xs" data-act="del-pasien" data-id="${p.id}" data-name="${esc(p.nama)}" type="button">Hapus</button>
          </td>
        </tr>
      `,
      )
      .join('');
  }
}

function renderPoli() {
  const tbody = document.getElementById('poli-tbody');
  if (!state.poli.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-row">Belum ada data poli.</td></tr>';
  } else {
    tbody.innerHTML = state.poli
      .map(
        (p) => `
        <tr>
          <td class="mono">${esc(p.id)}</td>
          <td class="mono"><strong>${esc(p.kode)}</strong></td>
          <td>${esc(p.nama)}</td>
          <td class="col-right">
            <button class="btn btn-danger btn-xs" data-act="del-poli" data-id="${p.id}" data-name="${esc(p.nama)}" type="button">Hapus</button>
          </td>
        </tr>
      `,
      )
      .join('');
  }
}

function openKeyModal() {
  document.getElementById('input-api-key').value = state.apiKey;
  document.getElementById('modal-key').classList.remove('hidden');
}

function closeKeyModal() {
  document.getElementById('modal-key').classList.add('hidden');
}

function restartTimer() {
  if (timer) clearInterval(timer);
  if (state.autoRefresh) timer = setInterval(() => refreshAll({ silent: true }), 5000);
}

function bindEvents() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${state.activeTab}`));
      const meta = TAB_META[state.activeTab];
      document.getElementById('page-kicker').textContent = meta.kicker;
      document.getElementById('page-title').textContent = meta.title;
    });
  });

  const dateEl = document.getElementById('global-date');
  dateEl.value = state.date;
  dateEl.addEventListener('change', () => {
    state.date = dateEl.value || todayWib();
    refreshAll();
  });

  document.getElementById('btn-refresh').addEventListener('click', () => refreshAll());
  document.getElementById('btn-autorefresh').addEventListener('click', (e) => {
    state.autoRefresh = !state.autoRefresh;
    e.currentTarget.textContent = `Auto 5d: ${state.autoRefresh ? 'ON' : 'OFF'}`;
    restartTimer();
  });

  document.getElementById('btn-tv').addEventListener('click', (e) => {
    document.body.classList.toggle('tv-mode');
    e.currentTarget.textContent = document.body.classList.contains('tv-mode') ? 'Keluar Layar Penuh' : 'Layar Penuh';
  });

  document.getElementById('btn-apikey').addEventListener('click', openKeyModal);
  document.getElementById('btn-open-key-inline').addEventListener('click', openKeyModal);
  document.querySelectorAll('[data-close="modal-key"]').forEach((el) => el.addEventListener('click', closeKeyModal));

  document.getElementById('show-key').addEventListener('change', (e) => {
    document.getElementById('input-api-key').type = e.target.checked ? 'text' : 'password';
  });

  document.getElementById('btn-clear-key').addEventListener('click', () => {
    state.apiKey = '';
    localStorage.removeItem(KEY_STORAGE);
    document.getElementById('input-api-key').value = '';
    closeKeyModal();
    refreshAll();
  });

  document.getElementById('form-key').addEventListener('submit', (e) => {
    e.preventDefault();
    state.apiKey = document.getElementById('input-api-key').value.trim();
    if (state.apiKey) localStorage.setItem(KEY_STORAGE, state.apiKey);
    else localStorage.removeItem(KEY_STORAGE);
    closeKeyModal();
    refreshAll();
    toast('API Key diperbarui');
  });

  document.getElementById('filter-poli').addEventListener('change', renderBoard);
  document.getElementById('filter-status').addEventListener('change', renderBoard);
  document.getElementById('search-pasien').addEventListener('input', renderPasien);

  document.getElementById('btn-sample-pasien').addEventListener('click', () => {
    const suffix = String(Math.floor(100000 + Math.random() * 900000));
    document.getElementById('pasien-nama').value = `Pasien ${suffix.slice(-3)}`;
    document.getElementById('pasien-nik').value = `3201010101${suffix}`;
    document.getElementById('pasien-jk').value = Math.random() > 0.5 ? 'L' : 'P';
    document.getElementById('pasien-tgl').value = '1994-06-15';
    document.getElementById('pasien-hp').value = `081299${suffix}`;
    document.getElementById('pasien-alamat').value = 'Jl. Asia Afrika No. 12, Bandung';
  });

  document.getElementById('form-pasien').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      nama: document.getElementById('pasien-nama').value.trim(),
      jenis_kelamin: document.getElementById('pasien-jk').value,
    };
    const nik = document.getElementById('pasien-nik').value.trim();
    const tgl = document.getElementById('pasien-tgl').value;
    const hp = document.getElementById('pasien-hp').value.trim();
    const alamat = document.getElementById('pasien-alamat').value.trim();
    if (nik) payload.nik = nik;
    if (tgl) payload.tanggal_lahir = tgl;
    if (hp) payload.no_hp = hp;
    if (alamat) payload.alamat = alamat;
    try {
      const created = await api('/api/pasien', { method: 'POST', body: payload });
      e.target.reset();
      await refreshAll({ silent: true });
      document.getElementById('antrean-pasien').value = String(created.id);
      toast(`Pasien ${created.nama} (${created.no_rm}) tersimpan`);
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  document.getElementById('form-antrean').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      pasien_id: Number(document.getElementById('antrean-pasien').value),
      poli_id: Number(document.getElementById('antrean-poli').value),
      keluhan: document.getElementById('antrean-keluhan').value.trim(),
      tanggal: state.date,
    };
    try {
      const created = await api('/api/antrean', { method: 'POST', body: payload });
      document.getElementById('antrean-keluhan').value = '';
      document.getElementById('slip-date').textContent = created.tanggal;
      document.getElementById('slip-nomor').textContent = created.nomor;
      document.getElementById('slip-meta').textContent = `${created.pasien?.nama || ''} · ${created.poli?.nama || ''}`;
      document.getElementById('slip-box').classList.remove('hidden');
      await refreshAll({ silent: true });
      toast(`Nomor ${created.nomor} tercetak`);
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  document.getElementById('btn-call-next').addEventListener('click', async () => {
    const poliId = Number(document.getElementById('call-poli').value);
    if (!poliId) return toast('Pilih poli terlebih dahulu', 'err');
    try {
      const called = await api('/api/antrean/panggil-berikutnya', {
        method: 'POST',
        body: { poli_id: poliId, tanggal: state.date },
      });
      await refreshAll({ silent: true });
      toast(`Memanggil ${called.nomor} (${called.pasien?.nama || ''})`);
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  document.getElementById('form-poli').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const created = await api('/api/poli', {
        method: 'POST',
        body: {
          kode: document.getElementById('poli-kode').value.trim().toUpperCase(),
          nama: document.getElementById('poli-nama').value.trim(),
        },
      });
      e.target.reset();
      await refreshAll({ silent: true });
      toast(`Poli ${created.kode} - ${created.nama} ditambahkan`);
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  document.body.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const id = Number(btn.dataset.id);
    try {
      if (act === 'status') {
        await api(`/api/antrean/${id}/status`, { method: 'PUT', body: { status: btn.dataset.status } });
        await refreshAll({ silent: true });
        toast(`Status diubah ke ${btn.dataset.status}`);
      } else if (act === 'batal') {
        if (!confirm(`Batalkan antrean ${btn.dataset.nomor}?`)) return;
        await api(`/api/antrean/${id}`, { method: 'DELETE' });
        await refreshAll({ silent: true });
        toast(`Antrean ${btn.dataset.nomor} dibatalkan`);
      } else if (act === 'del-pasien') {
        if (!confirm(`Hapus pasien "${btn.dataset.name}"?`)) return;
        await api(`/api/pasien/${id}`, { method: 'DELETE' });
        await refreshAll({ silent: true });
        toast('Pasien dihapus');
      } else if (act === 'del-poli') {
        if (!confirm(`Hapus poli "${btn.dataset.name}"?`)) return;
        await api(`/api/poli/${id}`, { method: 'DELETE' });
        await refreshAll({ silent: true });
        toast('Poli dihapus');
      }
    } catch (err) {
      toast(err.message, 'err');
    }
  });
}

updateClock();
setInterval(updateClock, 1000);
bindEvents();
refreshAll();
restartTimer();
