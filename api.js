/**
 * Taref — conexión con Google Sheets.
 * Lee cada hoja por sus encabezados (fila 1), así se pueden agregar o mover columnas
 * sin tocar el código. Las columnas con fórmula en el encabezado se toman como calculadas
 * y la app nunca escribe en ellas.
 */
(function () {
  const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
  const BASE = 'https://sheets.googleapis.com/v4/spreadsheets/';
  const HOJAS = ['Tareas', 'Proyectos', 'Subtareas', 'Avances', 'Esperas', 'Reclamos', 'Fallas', 'Consultas', 'Listas'];

  /* ================= LOGIN (mismo token que las otras Wawapps) ================= */
  let token = null, tokenExp = 0, tokenClient = null, esperando = null;
  function leerToken() {
    try {
      const t = JSON.parse(localStorage.getItem('mf_token') || 'null');
      if (t && t.exp > Date.now() + 60000) { token = t.token; tokenExp = t.exp; return true; }
    } catch (e) {}
    return false;
  }
  function guardarToken(t, segs) {
    token = t; tokenExp = Date.now() + (Number(segs) || 3600) * 1000;
    try { localStorage.setItem('mf_token', JSON.stringify({ token: token, exp: tokenExp })); } catch (e) {}
  }
  let errorRedir = '';
  (function () {
    const h = location.hash.slice(1);
    if (!h) return;
    const p = new URLSearchParams(h);
    if (p.get('state') !== 'taref') return;
    if (p.get('access_token')) guardarToken(p.get('access_token'), p.get('expires_in'));
    else if (p.get('error')) errorRedir = p.get('error') === 'access_denied' ? 'No diste permiso a Google' : 'No se pudo iniciar sesión';
    history.replaceState(null, '', location.pathname + location.search);
  })();
  leerToken();
  // Login sin ventana. Requiere https://guadiazul.github.io/taref/ en "URI de redireccionamiento autorizados".
  function redireccion() {
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: CONFIG.CLIENT_ID, redirect_uri: location.origin + location.pathname, response_type: 'token',
      scope: SCOPE, include_granted_scopes: 'true', state: 'taref', prompt: 'select_account',
    });
  }
  function initAuth() {
    if (tokenClient || !window.google || !google.accounts) return !!tokenClient;
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.CLIENT_ID, scope: SCOPE,
      callback: function (r) {
        const p = esperando; esperando = null;
        if (r.error) { if (p) p.rej(new Error(r.error)); return; }
        guardarToken(r.access_token, r.expires_in);
        if (p) p.res(token);
      },
      error_callback: function (err) {
        const p = esperando; esperando = null;
        const t = err && err.type;
        if (t === 'popup_failed_to_open') { redireccion(); return; }
        if (p) p.rej(new Error(t === 'popup_closed' ? 'Cerraste la ventana de Google' : 'No se pudo iniciar sesión'));
      },
    });
    return true;
  }
  function login() {
    if (!initAuth()) { redireccion(); return new Promise(function () {}); }
    return new Promise(function (res, rej) { esperando = { res: res, rej: rej }; tokenClient.requestAccessToken({ prompt: '' }); });
  }
  function logueado() { if (!token || tokenExp <= Date.now() + 30000) leerToken(); return !!token && tokenExp > Date.now() + 30000; }
  function logout() {
    try { if (token && google.accounts) google.accounts.oauth2.revoke(token, function () {}); } catch (e) {}
    token = null; tokenExp = 0; try { localStorage.removeItem('mf_token'); } catch (e) {}
  }

  /* ================= HTTP ================= */
  class AuthError extends Error { constructor() { super('Tenés que volver a entrar con Google'); this.auth = true; } }
  async function req(method, url, body) {
    if (!logueado()) throw new AuthError();
    const r = await fetch(url, {
      method: method,
      headers: Object.assign({ Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 401) { token = null; throw new AuthError(); }
    if (!r.ok) {
      let msg = 'Error ' + r.status;
      try { const j = await r.json(); msg = (j.error && j.error.message) || msg; } catch (e) {}
      if (r.status === 403) msg = 'Tu cuenta no tiene permiso sobre la planilla (' + msg + ')';
      throw new Error(msg);
    }
    return r.status === 204 ? {} : r.json();
  }
  const sid = () => CONFIG.SPREADSHEET_ID;
  const enc = encodeURIComponent;

  /* ================= Utilidades ================= */
  function colLetra(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  // Fecha serial de Sheets -> 'AAAA-MM-DD'
  function serialAFecha(n) {
    if (typeof n !== 'number' || !isFinite(n)) return n || '';
    const d = new Date(Math.round((n - 25569) * 86400000));
    return d.toISOString().slice(0, 10);
  }
  // Valor para escribir con USER_ENTERED
  function aCelda(v, tipo) {
    if (v === null || v === undefined || v === '') return '';
    if (tipo === 'fecha') return String(v);                       // 'AAAA-MM-DD' -> la planilla lo toma como fecha
    if (tipo === 'numero' || tipo === 'plata') { const n = Number(v); return isFinite(n) ? n : ''; }
    if (tipo === 'bool') return !!v;
    return "'" + String(v);                                       // texto siempre como texto
  }

  /* ================= Lectura ================= */
  let meta = {}; // nombre de hoja -> { sheetId, headers:[...], calc:Set, filas }
  async function cargarTodo() {
    const q = HOJAS.map(h => 'ranges=' + enc(h + '!A1:AZ')).join('&');
    const fq = HOJAS.map(h => 'ranges=' + enc(h + '!A1:AZ1')).join('&');
    const [vals, forms, info] = await Promise.all([
      req('GET', BASE + sid() + '/values:batchGet?' + q + '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER'),
      req('GET', BASE + sid() + '/values:batchGet?' + fq + '&valueRenderOption=FORMULA'),
      req('GET', BASE + sid() + '?fields=' + enc('sheets.properties.sheetId,sheets.properties.title')),
    ]);
    const ids = {};
    (info.sheets || []).forEach(s => { ids[s.properties.title] = s.properties.sheetId; });
    const out = {};
    HOJAS.forEach((h, i) => {
      const filas = (vals.valueRanges[i] && vals.valueRanges[i].values) || [];
      const headers = (filas[0] || []).map(x => String(x).trim());
      const f1 = ((forms.valueRanges[i] && forms.valueRanges[i].values) || [])[0] || [];
      const calc = new Set();
      headers.forEach((hd, c) => { if (typeof f1[c] === 'string' && f1[c].charAt(0) === '=') calc.add(hd); });
      meta[h] = { sheetId: ids[h], headers: headers, calc: calc };
      if (h === 'Listas') {
        const listas = {};
        headers.forEach((hd, c) => {
          if (!hd) return;
          listas[hd] = filas.slice(1).map(r => r[c]).filter(v => v !== undefined && v !== null && String(v).trim() !== '').map(v => String(v).trim());
        });
        out.Listas = listas;
        meta.Listas.largo = headers.map((hd, c) => filas.slice(1).filter(r => r[c] !== undefined && String(r[c]).trim() !== '').length);
        return;
      }
      out[h] = filas.slice(1).map((r, k) => {
        const o = { _fila: k + 2 };
        headers.forEach((hd, c) => { if (hd) o[hd] = r[c] === undefined ? '' : r[c]; });
        return o;
      }).filter(o => headers.some(hd => hd && !calc.has(hd) && o[hd] !== '' && o[hd] !== null && o[hd] !== false));
    });
    return out;
  }

  /* ================= Escritura ================= */
  // Escribe un registro en una fila (las columnas calculadas no se tocan).
  // tipos: { encabezado: 'fecha'|'numero'|'plata'|'bool'|'texto' }
  async function guardarFila(hoja, fila, registro, tipos) {
    const m = meta[hoja];
    const data = [];
    m.headers.forEach((hd, c) => {
      if (!hd || m.calc.has(hd) || !(hd in registro)) return;
      data.push({ range: hoja + '!' + colLetra(c) + fila, values: [[aCelda(registro[hd], tipos[hd])]] });
    });
    if (!data.length) return;
    return req('POST', BASE + sid() + '/values:batchUpdate', { valueInputOption: 'USER_ENTERED', data: data });
  }
  async function borrarFila(hoja, fila) {
    return req('POST', BASE + sid() + ':batchUpdate', { requests: [{ deleteDimension: { range: { sheetId: meta[hoja].sheetId, dimension: 'ROWS', startIndex: fila - 1, endIndex: fila } } }] });
  }
  // Agrega una opción nueva al final de una lista de la hoja Listas
  async function agregarALista(nombre, valor) {
    const m = meta.Listas; const c = m.headers.indexOf(nombre);
    if (c < 0) return;
    const fila = (m.largo[c] || 0) + 2;
    m.largo[c] = (m.largo[c] || 0) + 1;
    return req('PUT', BASE + sid() + '/values/' + enc('Listas!' + colLetra(c) + fila) + '?valueInputOption=USER_ENTERED', { values: [["'" + valor]] });
  }

  window.API = {
    login, logueado, logout, redireccion, cargarTodo, guardarFila, borrarFila, agregarALista,
    serialAFecha, colLetra, meta: () => meta, errorRedir: () => errorRedir,
    urlPlanilla: () => 'https://docs.google.com/spreadsheets/d/' + CONFIG.SPREADSHEET_ID + '/edit',
  };
})();
