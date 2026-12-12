const STORAGE_KEY = 'klinik_sister_config_v1';
const DEFAULT_VERCEL_URL = 'https://tugas-besar-sistem-terintegrasi-kel.vercel.app';
const DEFAULT_REKAM_URL = 'http://localhost:4000';

const TAB_META = {
  display: { kicker: 'DISPLAY RUANG TUNGGU · SERVICE ANTREAN', title: 'Layar Pemanggilan Antrean' },
  loket: { kicker: 'LOKET PENDAFTARAN · SERVICE ANTREAN', title: 'Pendaftaran Pasien & Nomor Antrean' },
  dokter: { kicker: 'RUANG PERIKSA · INTEGRASI REKAM → ANTREAN', title: 'Pemanggilan Dokter & Rekam Medis' },
  monitor: { kicker: 'OBSERVABILITAS · SERVICE REKAM', title: 'Log Integrasi Antar-Service' },
};

const state = {
  config: {
    antreanUrl: DEFAULT_VERCEL_URL,
    rekamUrl: DEFAULT_REKAM_URL,
    apiKey: '',
  },
  date: todayWib(),
  autoRefresh: true,
  activeTab: 'display',
  health: {
    antrean: null,
    rekam: null,
  },
  antreanError: null,
  poli: [],
  pasien: [],
  antrean: [],
  kunjungan: [],
  logs: [],
  selectedAntreanId: null,
};

let refreshTimer = null;

function todayWib() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTimeWib(iso) {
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

function formatDateTimeWib(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}

function toast(message, type = 'ok') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type === 'err' ? 'toast-err' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function normalizeUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

async function loadConfig() {
  let localDefaults = {
    antreanUrl: DEFAULT_VERCEL_URL,
    rekamUrl: DEFAULT_REKAM_URL,
    apiKey: '',
  };

  try {
    const res = await fetch('/local-config');
    if (res.ok) {
      const cfg = await res.json();
      localDefaults = {
        antreanUrl: normalizeUrl(cfg.antreanUrl) || DEFAULT_VERCEL_URL,
        rekamUrl: normalizeUrl(cfg.rekamUrl) || DEFAULT_REKAM_URL,
        apiKey: cfg.apiKey || '',
      };
    }
  } catch {
    // pakai default
  }

  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    saved = null;
  }

  state.config = {
    antreanUrl: normalizeUrl(saved?.antreanUrl) || localDefaults.antreanUrl,
    rekamUrl: normalizeUrl(saved?.rekamUrl) || localDefaults.rekamUrl,
    apiKey: saved?.apiKey ?? localDefaults.apiKey,
  };

  syncConfigInputs();
}

function syncConfigInputs() {
  document.getElementById('cfg-antrean-url').value = state.config.antreanUrl;
  document.getElementById('cfg-api-key').value = state.config.apiKey;
  document.getElementById('cfg-rekam-url').value = state.config.rekamUrl;
  document.getElementById('link-swagger-antrean').href = `${state.config.antreanUrl}/docs`;
  document.getElementById('link-swagger-rekam').href = `${state.config.rekamUrl}/docs`;
  document.getElementById('offline-rekam-url').textContent = state.config.rekamUrl;
  document.getElementById('label-antrean-host').textContent = state.config.antreanUrl.replace(/^https?:\/\//, '');
}

async function apiFetch(baseUrl, path, { method = 'GET', body, useApiKey = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (useApiKey && state.config.apiKey) headers['x-api-key'] = state.config.apiKey;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || `HTTP ${res.status}` };
  }

  if (!res.ok) {
    const msg = data?.error || `Permintaan gagal (HTTP ${res.status})`;
    const detail = data?.details ? ` — ${data.details}` : '';
    const err = new Error(`${msg}${detail}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const antreanApi = {
  health: () => apiFetch(state.config.antreanUrl, '/api/health'),
  listPoli: () => apiFetch(state.config.antreanUrl, '/api/poli', { useApiKey: true }),
  createPoli: (payload) => apiFetch(state.config.antreanUrl, '/api/poli', { method: 'POST', body: payload, useApiKey: true }),
  deletePoli: (id) => apiFetch(state.config.antreanUrl, `/api/poli/${id}`, { method: 'DELETE', useApiKey: true }),
  listPasien: () => apiFetch(state.config.antreanUrl, '/api/pasien', { useApiKey: true }),
  createPasien: (payload) => apiFetch(state.config.antreanUrl, '/api/pasien', { method: 'POST', body: payload, useApiKey: true }),
  deletePasien: (id) => apiFetch(state.config.antreanUrl, `/api/pasien/${id}`, { method: 'DELETE', useApiKey: true }),
  listAntrean: (tanggal) => apiFetch(state.config.antreanUrl, `/api/antrean?tanggal=${encodeURIComponent(tanggal)}`, { useApiKey: true }),
  createAntrean: (payload) => apiFetch(state.config.antreanUrl, '/api/antrean', { method: 'POST', body: payload, useApiKey: true }),
};

const rekamApi = {
  health: () => apiFetch(state.config.rekamUrl, '/api/health'),
  panggilBerikutnya: (payload) => apiFetch(state.config.rekamUrl, '/api/antrean/panggil-berikutnya', { method: 'POST', body: payload }),
  batalkanAntrean: (id) => apiFetch(state.config.rekamUrl, `/api/antrean/${id}`, { method: 'DELETE' }),
  listKunjungan: (tanggal) => {
    const qs = tanggal ? `?tanggal=${encodeURIComponent(tanggal)}` : '';
    return apiFetch(state.config.rekamUrl, `/api/kunjungan${qs}`);
  },
  createKunjungan: (payload) => apiFetch(state.config.rekamUrl, '/api/kunjungan', { method: 'POST', body: payload }),
  updateKunjungan: (id, payload) => apiFetch(state.config.rekamUrl, `/api/kunjungan/${id}`, { method: 'PUT', body: payload }),
  deleteKunjungan: (id) => apiFetch(state.config.rekamUrl, `/api/kunjungan/${id}`, { method: 'DELETE' }),
  riwayatPasien: (id) => apiFetch(state.config.rekamUrl, `/api/pasien/${id}/riwayat`),
  listLogs: () => apiFetch(state.config.rekamUrl, '/api/log-integrasi?limit=100'),
};

function updateHealthPills() {
  const dotA = document.getElementById('dot-antrean');
  const metaA = document.getElementById('meta-antrean');
  const dotR = document.getElementById('dot-rekam');
  const metaR = document.getElementById('meta-rekam');
  const offlineBanner = document.getElementById('rekam-offline-banner');

  if (state.health.antrean?.status === 'ok') {
    dotA.className = 'sq-dot ok';
    metaA.textContent = `ok · ${state.health.antrean.storage || 'online'}`;
  } else {
    dotA.className = 'sq-dot err';
    metaA.textContent = 'offline';
  }

  if (state.health.rekam?.status === 'ok') {
    const linked = state.health.rekam.antrean?.status === 'ok';
    dotR.className = linked ? 'sq-dot ok' : 'sq-dot warn';
    metaR.textContent = linked ? 'sqlite · terhubung' : 'sqlite · antrean down';
    offlineBanner.classList.add('hidden');
  } else {
    dotR.className = 'sq-dot err';
    metaR.textContent = 'offline';
    offlineBanner.classList.remove('hidden');
  }
}

async function refreshAll({ silent = false } = {}) {
  const [hAntrean, hRekam] = await Promise.allSettled([antreanApi.health(), rekamApi.health()]);
  state.health.antrean = hAntrean.status === 'fulfilled' ? hAntrean.value : null;
  state.health.rekam = hRekam.status === 'fulfilled' ? hRekam.value : null;
  updateHealthPills();

  const tasks = [];

  if (state.health.antrean) {
    tasks.push(
      antreanApi.listPoli().then((rows) => { state.poli = rows; }),
      antreanApi.listPasien().then((rows) => { state.pasien = rows; }),
      antreanApi.listAntrean(state.date).then((rows) => { state.antrean = rows; }),
    );
  } else {
    state.poli = [];
    state.pasien = [];
    state.antrean = [];
  }

  if (state.health.rekam) {
    const allDates = document.getElementById('kunjungan-all-dates').checked;
    tasks.push(
      rekamApi.listKunjungan(allDates ? '' : state.date).then((rows) => { state.kunjungan = rows; }),
      rekamApi.listLogs().then((rows) => { state.logs = rows; }),
    );
  } else {
    state.kunjungan = [];
    state.logs = [];
  }

  const results = await Promise.allSettled(tasks);
  const firstErr = results.find((r) => r.status === 'rejected');
  state.antreanError = firstErr ? (firstErr.reason?.message || 'Gagal memuat data Service Antrean') : null;
  if (firstErr && !silent) {
    toast(state.antreanError, 'err');
  }

  renderAll();
}

function renderAll() {
  populateSelects();
  renderDisplayTab();
  renderLoketTab();
  renderDokterTab();
  renderMonitorTab();
}

function populateSelects() {
  for (const id of ['display-filter-poli', 'antrean-poli', 'dokter-poli']) {
    const sel = document.getElementById(id);
    const prev = sel.value;
    const isFilter = id === 'display-filter-poli';
    sel.innerHTML =
      (isFilter ? '<option value="">Semua Poli</option>' : '<option value="">-- Pilih poli --</option>') +
      state.poli.map((p) => `<option value="${p.id}">[${esc(p.kode)}] ${esc(p.nama)}</option>`).join('');
    if (prev && state.poli.some((p) => String(p.id) === String(prev))) {
      sel.value = prev;
    } else if (!isFilter && state.poli.length > 0 && !sel.value) {
      sel.value = String(state.poli[0].id);
    }
  }

  const pasienSel = document.getElementById('antrean-pasien');
  const prevPasien = pasienSel.value;
  pasienSel.innerHTML =
    '<option value="">-- Pilih pasien --</option>' +
    state.pasien
      .map((p) => `<option value="${p.id}">${esc(p.nama)} (${esc(p.no_rm)}${p.nik ? ` · ${esc(p.nik)}` : ''})</option>`)
      .join('');
  if (prevPasien && state.pasien.some((p) => String(p.id) === String(prevPasien))) {
    pasienSel.value = prevPasien;
  }
}

function renderDisplayTab() {
  const counts = { menunggu: 0, dipanggil: 0, selesai: 0, batal: 0 };
  for (const a of state.antrean) {
    if (counts[a.status] !== undefined) counts[a.status]++;
  }
  document.getElementById('stat-menunggu').textContent = counts.menunggu;
  document.getElementById('stat-dipanggil').textContent = counts.dipanggil;
  document.getElementById('stat-selesai').textContent = counts.selesai;
  document.getElementById('stat-batal').textContent = counts.batal;

  const grid = document.getElementById('poli-display-grid');
  if (state.antreanError && !state.poli.length) {
    grid.innerHTML = `
      <div class="notice notice-warn" style="grid-column:1/-1;margin:0">
        <div>
          <strong>Gagal memuat data dari Service Antrean:</strong> <code>${esc(state.antreanError)}</code>
          <div class="sub">Jika memakai Supabase Free Tier, cek apakah project sedang <strong>Paused</strong> (Restore di dashboard Supabase), atau pastikan API Key sesuai lewat tombol <strong>Koneksi</strong>.</div>
        </div>
      </div>`;
  } else if (!state.poli.length) {
    grid.innerHTML = '<div class="empty-block">Belum ada data poli yang termuat.</div>';
  } else {
    grid.innerHTML = state.poli
      .map((p) => {
        const ofPoli = state.antrean.filter((a) => a.poli_id === p.id);
        const called = ofPoli
          .filter((a) => a.status === 'dipanggil')
          .sort((a, b) => (b.dipanggil_at || '').localeCompare(a.dipanggil_at || ''))[0];
        const waiting = ofPoli.filter((a) => a.status === 'menunggu').sort((a, b) => a.nomor_urut - b.nomor_urut);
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
              <div class="board-time">${called ? `Dipanggil ${formatTimeWib(called.dipanggil_at)} WIB` : 'Menunggu panggilan dokter'}</div>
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

  const fPoli = document.getElementById('display-filter-poli').value;
  const fStatus = document.getElementById('display-filter-status').value;
  const filtered = state.antrean.filter((a) => {
    if (fPoli && String(a.poli_id) !== fPoli) return false;
    if (fStatus && a.status !== fStatus) return false;
    return true;
  });

  const tbody = document.getElementById('display-antrean-tbody');
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-row">Belum ada data antrean untuk filter &amp; tanggal ini.</td></tr>';
  } else {
    tbody.innerHTML = filtered
      .map(
        (a) => `
        <tr>
          <td class="mono"><strong>${esc(a.nomor)}</strong></td>
          <td>${esc(a.poli?.nama || `Poli #${a.poli_id}`)}</td>
          <td>
            <div><strong>${esc(a.pasien?.nama || `Pasien #${a.pasien_id}`)}</strong></div>
            <div class="sub mono">${esc(a.pasien?.no_rm || '')}</div>
          </td>
          <td>${esc(a.keluhan || '—')}</td>
          <td><span class="tag tag-${esc(a.status)}">${esc(a.status)}</span></td>
          <td class="mono sub">${formatTimeWib(a.dipanggil_at || a.created_at)}</td>
        </tr>
      `,
      )
      .join('');
  }
}

function renderLoketTab() {
  const q = document.getElementById('search-pasien').value.trim().toLowerCase();
  const rows = state.pasien.filter((p) => {
    if (!q) return true;
    return (
      (p.nama || '').toLowerCase().includes(q) ||
      (p.nik || '').toLowerCase().includes(q) ||
      (p.no_rm || '').toLowerCase().includes(q)
    );
  });

  const pTbody = document.getElementById('pasien-tbody');
  if (!rows.length) {
    pTbody.innerHTML = '<tr><td colspan="4" class="empty-row">Belum ada data pasien.</td></tr>';
  } else {
    pTbody.innerHTML = rows
      .map(
        (p) => `
        <tr>
          <td class="mono">${esc(p.no_rm)}</td>
          <td>
            <div><strong>${esc(p.nama)}</strong></div>
            <div class="sub mono">${esc(p.nik || 'NIK kosong')}</div>
          </td>
          <td class="mono">${esc(p.jenis_kelamin)} · ${esc(p.tanggal_lahir || '—')}</td>
          <td class="col-right">
            <div class="action-strip">
              <button class="btn btn-quiet btn-xs" data-action="riwayat" data-id="${p.id}" type="button">Riwayat</button>
              <button class="btn btn-danger btn-xs" data-action="hapus-pasien" data-id="${p.id}" data-name="${esc(p.nama)}" type="button">Hapus</button>
            </div>
          </td>
        </tr>
      `,
      )
      .join('');
  }

  const poliTbody = document.getElementById('poli-tbody');
  if (!state.poli.length) {
    poliTbody.innerHTML = '<tr><td colspan="3" class="empty-row">Belum ada data poli.</td></tr>';
  } else {
    poliTbody.innerHTML = state.poli
      .map(
        (p) => `
        <tr>
          <td class="mono"><strong>${esc(p.kode)}</strong></td>
          <td>${esc(p.nama)}</td>
          <td class="col-right">
            <button class="btn btn-danger btn-xs" data-action="hapus-poli" data-id="${p.id}" data-name="${esc(p.nama)}" type="button">Hapus</button>
          </td>
        </tr>
      `,
      )
      .join('');
  }
}

function renderDokterTab() {
  const rekamOnline = state.health.rekam?.status === 'ok';
  document.getElementById('btn-panggil-berikutnya').disabled = !rekamOnline;

  const dipanggil = state.antrean.filter((a) => a.status === 'dipanggil');
  const menunggu = state.antrean.filter((a) => a.status === 'menunggu');

  if (state.selectedAntreanId && !dipanggil.some((a) => a.id === state.selectedAntreanId)) {
    clearSelectedAntrean();
  }

  const dList = document.getElementById('dipanggil-list');
  if (!dipanggil.length) {
    dList.innerHTML = '<div class="empty-block">Belum ada antrean berstatus dipanggil.</div>';
  } else {
    dList.innerHTML = dipanggil
      .map(
        (a) => `
        <div class="queue-row ${state.selectedAntreanId === a.id ? 'selected' : ''}">
          <div class="queue-row-left">
            <span class="queue-code">${esc(a.nomor)}</span>
            <div>
              <div><strong>${esc(a.pasien?.nama || `Pasien #${a.pasien_id}`)}</strong> · ${esc(a.poli?.nama || '')}</div>
              <div class="sub">Keluhan: ${esc(a.keluhan || '—')}</div>
            </div>
          </div>
          <div class="action-strip">
            <button class="btn btn-primary btn-xs" data-action="pilih-periksa" data-id="${a.id}" type="button" ${!rekamOnline ? 'disabled' : ''}>Periksa</button>
            <button class="btn btn-danger btn-xs" data-action="batal-antrean" data-id="${a.id}" data-nomor="${esc(a.nomor)}" type="button" ${!rekamOnline ? 'disabled' : ''}>Tidak Hadir</button>
          </div>
        </div>
      `,
      )
      .join('');
  }

  const mList = document.getElementById('menunggu-list');
  if (!menunggu.length) {
    mList.innerHTML = '<div class="empty-block">Tidak ada antrean menunggu hari ini.</div>';
  } else {
    mList.innerHTML = menunggu
      .map(
        (a) => `
        <div class="queue-row">
          <div class="queue-row-left">
            <span class="queue-code">${esc(a.nomor)}</span>
            <div>
              <div><strong>${esc(a.pasien?.nama || `Pasien #${a.pasien_id}`)}</strong> · ${esc(a.poli?.nama || '')}</div>
              <div class="sub">Keluhan: ${esc(a.keluhan || '—')}</div>
            </div>
          </div>
          <div class="action-strip">
            <button class="btn btn-danger btn-xs" data-action="batal-antrean" data-id="${a.id}" data-nomor="${esc(a.nomor)}" type="button" ${!rekamOnline ? 'disabled' : ''}>Batalkan</button>
          </div>
        </div>
      `,
      )
      .join('');
  }

  const kTbody = document.getElementById('kunjungan-tbody');
  if (!rekamOnline) {
    kTbody.innerHTML = '<tr><td colspan="6" class="empty-row">Service Rekam lokal sedang offline. Jalankan <code>npm run rekam</code>.</td></tr>';
  } else if (!state.kunjungan.length) {
    kTbody.innerHTML = '<tr><td colspan="6" class="empty-row">Belum ada rekam kunjungan untuk tanggal ini.</td></tr>';
  } else {
    kTbody.innerHTML = state.kunjungan
      .map(
        (k) => `
        <tr>
          <td class="mono"><strong>${esc(k.nomor_antrean || `#${k.antrean_id}`)}</strong><div class="sub">${esc(k.tanggal_kunjungan)}</div></td>
          <td>
            <div><strong>${esc(k.nama_pasien)}</strong></div>
            <div class="sub mono">${esc(k.no_rm || '')}</div>
          </td>
          <td>
            <div>${esc(k.poli || '—')}</div>
            <div class="sub">${esc(k.dokter)}</div>
          </td>
          <td>
            <div><strong>${esc(k.diagnosa)}</strong> ${k.kode_icd10 ? `<code>${esc(k.kode_icd10)}</code>` : ''}</div>
            <div class="sub">Resep: ${esc(k.resep || '—')}</div>
          </td>
          <td class="mono sub">
            ${k.tekanan_darah ? `TD ${esc(k.tekanan_darah)}<br>` : ''}
            ${k.suhu != null ? `${esc(k.suhu)}°C` : ''}${k.berat_badan != null ? ` · ${esc(k.berat_badan)}kg` : ''}
          </td>
          <td class="col-right">
            <div class="action-strip">
              <button class="btn btn-quiet btn-xs" data-action="riwayat" data-id="${k.pasien_id}" type="button">Riwayat</button>
              <button class="btn btn-quiet btn-xs" data-action="edit-kunjungan" data-id="${k.id}" type="button">Ubah</button>
              <button class="btn btn-danger btn-xs" data-action="hapus-kunjungan" data-id="${k.id}" data-nomor="${esc(k.nomor_antrean || k.id)}" type="button">Hapus</button>
            </div>
          </td>
        </tr>
      `,
      )
      .join('');
  }
}

function renderMonitorTab() {
  const total = state.logs.length;
  const okCount = state.logs.filter((l) => l.status >= 200 && l.status < 300).length;
  const errCount = total - okCount;
  const avgMs = total ? Math.round(state.logs.reduce((acc, l) => acc + (Number(l.durasi_ms) || 0), 0) / total) : 0;

  document.getElementById('log-total').textContent = total;
  document.getElementById('log-ok').textContent = okCount;
  document.getElementById('log-err').textContent = errCount;
  document.getElementById('log-latency').textContent = `${avgMs} ms`;

  const tbody = document.getElementById('logs-tbody');
  if (state.health.rekam?.status !== 'ok') {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-row">Service Rekam lokal offline. Jalankan <code>npm run rekam</code> untuk melihat log integrasi.</td></tr>';
  } else if (!state.logs.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-row">Belum ada log request antar-service.</td></tr>';
  } else {
    tbody.innerHTML = state.logs
      .map((l) => {
        const ok = l.status >= 200 && l.status < 300;
        const tagCls = ok ? 'tag-selesai' : l.status === 0 ? 'tag-batal' : 'tag-menunggu';
        const statusLabel = l.status === 0 ? '0 (UNREACHABLE)' : String(l.status);
        return `
          <tr>
            <td class="mono sub">#${esc(l.id)}</td>
            <td><span class="method-tag method-${esc(l.method)}">${esc(l.method)}</span></td>
            <td class="mono" style="word-break:break-all">${esc(l.url)}</td>
            <td><span class="tag ${tagCls}">${esc(statusLabel)}</span></td>
            <td class="mono">${esc(l.durasi_ms)} ms</td>
            <td class="mono sub">${formatDateTimeWib(l.created_at)}</td>
          </tr>
        `;
      })
      .join('');
  }
}

function selectAntreanForExam(antrean) {
  state.selectedAntreanId = antrean.id;
  document.getElementById('kunjungan-antrean-id').value = antrean.id;
  document.getElementById('btn-submit-kunjungan').disabled = false;
  if (antrean.keluhan && !document.getElementById('kunjungan-anamnesis').value) {
    document.getElementById('kunjungan-anamnesis').value = antrean.keluhan;
  }
  const banner = document.getElementById('selected-antrean-banner');
  banner.className = 'selected-bar active';
  banner.innerHTML = `Memeriksa <strong class="mono">${esc(antrean.nomor)}</strong> — <strong>${esc(antrean.pasien?.nama || '')}</strong> (${esc(antrean.poli?.nama || '')})`;
  renderDokterTab();
}

function clearSelectedAntrean() {
  state.selectedAntreanId = null;
  document.getElementById('kunjungan-antrean-id').value = '';
  document.getElementById('btn-submit-kunjungan').disabled = true;
  const banner = document.getElementById('selected-antrean-banner');
  banner.className = 'selected-bar';
  banner.innerHTML = 'Pilih antrean berstatus <strong>dipanggil</strong> di panel kiri (klik <em>Periksa</em>).';
}

async function openRiwayatModal(pasienId) {
  openModal('modal-riwayat');
  const box = document.getElementById('riwayat-content');
  box.innerHTML = '<div class="empty-block">Mengambil data pasien (Service Antrean) + rekam lokal (SQLite)...</div>';
  try {
    const data = await rekamApi.riwayatPasien(pasienId);
    const p = data.pasien || {};
    const visits = data.kunjungan || [];
    box.innerHTML = `
      <div class="riwayat-patient-box">
        <div><div class="sub">Nama Pasien</div><strong>${esc(p.nama || '—')}</strong></div>
        <div><div class="sub">No. RM</div><strong class="mono">${esc(p.no_rm || '—')}</strong></div>
        <div><div class="sub">NIK</div><strong class="mono">${esc(p.nik || '—')}</strong></div>
        <div><div class="sub">Total Kunjungan</div><strong>${esc(data.jumlah_kunjungan)} kali</strong></div>
      </div>
      ${
        !visits.length
          ? '<div class="empty-block">Pasien ini belum memiliki catatan rekam kunjungan.</div>'
          : visits
              .map(
                (v) => `
          <div class="riwayat-visit-card">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <strong>${esc(v.tanggal_kunjungan)} · ${esc(v.poli || '—')} (${esc(v.nomor_antrean || '')})</strong>
              <span class="sub">${esc(v.dokter)}</span>
            </div>
            <div class="mt-14"><strong>Diagnosa:</strong> ${esc(v.diagnosa)} ${v.kode_icd10 ? `<code>${esc(v.kode_icd10)}</code>` : ''}</div>
            ${v.anamnesis ? `<div class="sub">Anamnesis: ${esc(v.anamnesis)}</div>` : ''}
            ${v.resep ? `<div class="sub">Resep: ${esc(v.resep)}</div>` : ''}
          </div>
        `,
              )
              .join('')
      }
    `;
  } catch (err) {
    box.innerHTML = `<div class="notice notice-warn">Gagal memuat riwayat: ${esc(err.message)}</div>`;
  }
}

function openModal(id) { document.getElementById(id).classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

function updateClock() {
  const now = new Date();
  document.getElementById('live-clock').textContent = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(now);
  document.getElementById('live-date-text').textContent = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);
}

function restartAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  if (state.autoRefresh) refreshTimer = setInterval(() => refreshAll({ silent: true }), 5000);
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

  const dateInput = document.getElementById('global-date');
  dateInput.value = state.date;
  dateInput.addEventListener('change', () => {
    state.date = dateInput.value || todayWib();
    refreshAll();
  });

  document.getElementById('btn-refresh').addEventListener('click', () => {
    refreshAll();
    toast('Data diperbarui');
  });

  document.getElementById('btn-refresh-logs').addEventListener('click', () => refreshAll());

  document.getElementById('btn-autorefresh').addEventListener('click', (e) => {
    state.autoRefresh = !state.autoRefresh;
    e.currentTarget.textContent = `Auto: ${state.autoRefresh ? 'ON' : 'OFF'}`;
    restartAutoRefresh();
  });

  document.getElementById('btn-settings').addEventListener('click', () => openModal('modal-settings'));
  document.getElementById('pill-antrean').addEventListener('click', () => openModal('modal-settings'));
  document.getElementById('pill-rekam').addEventListener('click', () => openModal('modal-settings'));

  document.getElementById('btn-tv-mode').addEventListener('click', (e) => {
    document.body.classList.toggle('tv-mode');
    e.currentTarget.textContent = document.body.classList.contains('tv-mode') ? 'Keluar Layar Penuh' : 'Layar Penuh';
  });

  document.getElementById('display-filter-poli').addEventListener('change', renderDisplayTab);
  document.getElementById('display-filter-status').addEventListener('change', renderDisplayTab);
  document.getElementById('search-pasien').addEventListener('input', renderLoketTab);
  document.getElementById('kunjungan-all-dates').addEventListener('change', () => refreshAll());

  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.dataset.close));
  });

  document.getElementById('preset-vercel').addEventListener('click', () => {
    document.getElementById('cfg-antrean-url').value = DEFAULT_VERCEL_URL;
  });
  document.getElementById('preset-local-antrean').addEventListener('click', () => {
    document.getElementById('cfg-antrean-url').value = 'http://localhost:3000';
  });
  document.getElementById('toggle-show-key').addEventListener('change', (e) => {
    document.getElementById('cfg-api-key').type = e.target.checked ? 'text' : 'password';
  });
  document.getElementById('btn-reset-settings').addEventListener('click', async () => {
    localStorage.removeItem(STORAGE_KEY);
    await loadConfig();
    closeModal('modal-settings');
    await refreshAll();
    toast('Pengaturan dikembalikan ke default');
  });
  document.getElementById('form-settings').addEventListener('submit', async (e) => {
    e.preventDefault();
    state.config = {
      antreanUrl: normalizeUrl(document.getElementById('cfg-antrean-url').value),
      apiKey: document.getElementById('cfg-api-key').value.trim(),
      rekamUrl: normalizeUrl(document.getElementById('cfg-rekam-url').value),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.config));
    syncConfigInputs();
    closeModal('modal-settings');
    await refreshAll();
    toast('Koneksi diperbarui');
  });

  document.getElementById('btn-fill-sample-pasien').addEventListener('click', () => {
    const suffix = String(Math.floor(100000 + Math.random() * 900000));
    document.getElementById('pasien-nama').value = `Pasien Demo ${suffix.slice(-3)}`;
    document.getElementById('pasien-nik').value = `3201010101${suffix}`;
    document.getElementById('pasien-jk').value = Math.random() > 0.5 ? 'L' : 'P';
    document.getElementById('pasien-tgl').value = '1995-05-14';
    document.getElementById('pasien-hp').value = `081234${suffix}`;
    document.getElementById('pasien-alamat').value = 'Jl. Merdeka No. 10, Bandung';
  });

  document.getElementById('btn-fill-sample-rekam').addEventListener('click', () => {
    document.getElementById('kunjungan-dokter').value = 'dr. Sari Wulandari';
    document.getElementById('kunjungan-icd').value = 'J06.9';
    document.getElementById('kunjungan-diagnosa').value = 'Infeksi saluran pernapasan atas';
    document.getElementById('kunjungan-anamnesis').value = 'Demam 3 hari, batuk berdahak, pilek';
    document.getElementById('kunjungan-td').value = '120/80';
    document.getElementById('kunjungan-suhu').value = '37.8';
    document.getElementById('kunjungan-bb').value = '64';
    document.getElementById('kunjungan-tindakan').value = 'Pemeriksaan fisik';
    document.getElementById('kunjungan-resep').value = 'Paracetamol 500mg 3x1, Ambroxol 30mg 3x1';
    document.getElementById('kunjungan-catatan').value = 'Istirahat cukup & perbanyak minum air putih';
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
      const created = await antreanApi.createPasien(payload);
      e.target.reset();
      await refreshAll({ silent: true });
      document.getElementById('antrean-pasien').value = String(created.id);
      toast(`Pasien ${created.nama} (${created.no_rm}) terdaftar`);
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
      const created = await antreanApi.createAntrean(payload);
      document.getElementById('antrean-keluhan').value = '';
      document.getElementById('ticket-date').textContent = created.tanggal;
      document.getElementById('ticket-number').textContent = created.nomor;
      document.getElementById('ticket-detail').textContent = `${created.pasien?.nama || ''} · ${created.poli?.nama || ''}`;
      document.getElementById('ticket-preview').classList.remove('hidden');
      await refreshAll({ silent: true });
      toast(`Nomor antrean ${created.nomor} tercetak`);
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  document.getElementById('form-poli').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      kode: document.getElementById('poli-kode').value.trim().toUpperCase(),
      nama: document.getElementById('poli-nama').value.trim(),
    };
    try {
      const created = await antreanApi.createPoli(payload);
      e.target.reset();
      await refreshAll({ silent: true });
      toast(`Poli ${created.kode} - ${created.nama} ditambahkan`);
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  document.getElementById('btn-panggil-berikutnya').addEventListener('click', async () => {
    const poliId = Number(document.getElementById('dokter-poli').value);
    if (!poliId) return toast('Pilih poli terlebih dahulu', 'err');
    try {
      const called = await rekamApi.panggilBerikutnya({ poli_id: poliId, tanggal: state.date });
      await refreshAll({ silent: true });
      selectAntreanForExam(called);
      toast(`Memanggil ${called.nomor} (${called.pasien?.nama || 'Pasien'})`);
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  document.getElementById('form-kunjungan').addEventListener('submit', async (e) => {
    e.preventDefault();
    const antreanId = Number(document.getElementById('kunjungan-antrean-id').value);
    if (!antreanId) return toast('Pilih antrean dipanggil terlebih dahulu', 'err');

    const payload = {
      antrean_id: antreanId,
      dokter: document.getElementById('kunjungan-dokter').value.trim(),
      diagnosa: document.getElementById('kunjungan-diagnosa').value.trim(),
      anamnesis: document.getElementById('kunjungan-anamnesis').value.trim() || undefined,
      kode_icd10: document.getElementById('kunjungan-icd').value.trim() || undefined,
      tekanan_darah: document.getElementById('kunjungan-td').value.trim() || undefined,
      suhu: document.getElementById('kunjungan-suhu').value ? Number(document.getElementById('kunjungan-suhu').value) : undefined,
      berat_badan: document.getElementById('kunjungan-bb').value ? Number(document.getElementById('kunjungan-bb').value) : undefined,
      tindakan: document.getElementById('kunjungan-tindakan').value.trim() || undefined,
      resep: document.getElementById('kunjungan-resep').value.trim() || undefined,
      catatan: document.getElementById('kunjungan-catatan').value.trim() || undefined,
    };

    try {
      const res = await rekamApi.createKunjungan(payload);
      e.target.reset();
      clearSelectedAntrean();
      await refreshAll({ silent: true });
      toast(`Rekam tersimpan & antrean ${res.antrean?.nomor || ''} selesai`);
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  document.getElementById('form-edit-kunjungan').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = Number(document.getElementById('edit-kunjungan-id').value);
    const payload = {
      diagnosa: document.getElementById('edit-diagnosa').value.trim(),
      kode_icd10: document.getElementById('edit-icd').value.trim() || undefined,
      tindakan: document.getElementById('edit-tindakan').value.trim() || undefined,
      resep: document.getElementById('edit-resep').value.trim() || undefined,
      catatan: document.getElementById('edit-catatan').value.trim() || undefined,
    };
    try {
      await rekamApi.updateKunjungan(id, payload);
      closeModal('modal-edit-kunjungan');
      await refreshAll({ silent: true });
      toast('Data medis diperbarui');
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  document.body.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = Number(btn.dataset.id);

    if (action === 'riwayat') {
      openRiwayatModal(id);
    } else if (action === 'hapus-pasien') {
      if (!confirm(`Hapus pasien "${btn.dataset.name}" beserta antreannya?`)) return;
      try {
        await antreanApi.deletePasien(id);
        await refreshAll({ silent: true });
        toast('Pasien dihapus');
      } catch (err) {
        toast(err.message, 'err');
      }
    } else if (action === 'hapus-poli') {
      if (!confirm(`Hapus poli "${btn.dataset.name}"?`)) return;
      try {
        await antreanApi.deletePoli(id);
        await refreshAll({ silent: true });
        toast('Poli dihapus');
      } catch (err) {
        toast(err.message, 'err');
      }
    } else if (action === 'pilih-periksa') {
      const item = state.antrean.find((a) => a.id === id);
      if (item) selectAntreanForExam(item);
    } else if (action === 'batal-antrean') {
      if (!confirm(`Batalkan antrean ${btn.dataset.nomor}?`)) return;
      try {
        await rekamApi.batalkanAntrean(id);
        await refreshAll({ silent: true });
        toast(`Antrean ${btn.dataset.nomor} dibatalkan`);
      } catch (err) {
        toast(err.message, 'err');
      }
    } else if (action === 'edit-kunjungan') {
      const k = state.kunjungan.find((row) => row.id === id);
      if (!k) return;
      document.getElementById('edit-kunjungan-id').value = k.id;
      document.getElementById('edit-diagnosa').value = k.diagnosa || '';
      document.getElementById('edit-icd').value = k.kode_icd10 || '';
      document.getElementById('edit-tindakan').value = k.tindakan || '';
      document.getElementById('edit-resep').value = k.resep || '';
      document.getElementById('edit-catatan').value = k.catatan || '';
      openModal('modal-edit-kunjungan');
    } else if (action === 'hapus-kunjungan') {
      if (!confirm(`Hapus rekam kunjungan ${btn.dataset.nomor}? Status antrean dikembalikan ke dipanggil.`)) return;
      try {
        await rekamApi.deleteKunjungan(id);
        await refreshAll({ silent: true });
        toast(`Rekam dihapus, antrean ${btn.dataset.nomor} kembali dipanggil`);
      } catch (err) {
        toast(err.message, 'err');
      }
    }
  });
}

async function init() {
  updateClock();
  setInterval(updateClock, 1000);
  bindEvents();
  await loadConfig();
  await refreshAll();
  restartAutoRefresh();
}

init();
