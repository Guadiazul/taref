/* ==========================================================================
   Taref · seguimiento de tareas y proyectos de Postventa
   Los campos se leen de los encabezados de la planilla. Para sumar o cambiar
   opciones de una lista, se edita la hoja "Listas". Si agregás una columna nueva
   en "Tareas", aparece sola en el detalle de la tarea (en "Otros campos"), y si
   en "Listas" hay una columna con el mismo nombre, se muestra como lista.
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- Definición de campos de la hoja Tareas ---------------- */
  // tipo: fecha | lista | abierta (lista que acepta valores nuevos) | multi | numero | plata | texto | largo
  const CAMPOS = [
    { h: 'Fecha de inicio', tipo: 'fecha', sec: 'basico', rapida: true, ob: true },
    { h: 'Estado', tipo: 'lista', sec: 'basico', rapida: true, ob: true },
    { h: 'Frente / proyecto', tipo: 'lista', sec: 'basico', rapida: true, ob: true },
    { h: 'Área que lo pide', tipo: 'abierta', sec: 'basico', rapida: true, ob: true },
    { h: 'Origen del pedido', tipo: 'lista', sec: 'basico', rapida: true, ob: true },
    { h: 'Descripción', tipo: 'largo', sec: 'basico', rapida: true, ob: true, ancho: true },
    { h: 'Áreas involucradas', tipo: 'multi', sec: 'contexto', ancho: true },
    { h: 'Nivel de intervención', tipo: 'lista', sec: 'contexto', ayuda: 'Operativo: resolver el caso · Táctico: ordenar un proceso · Sistémico: cambiar cómo funciona el área' },
    { h: 'Nivel de decisión', tipo: 'lista', sec: 'contexto' },
    { h: 'Decisiones facilitadas', tipo: 'numero', sec: 'contexto' },
    { h: 'Tipo de bloqueo', tipo: 'lista', sec: 'bloqueos' },
    { h: 'Horas dedicadas', tipo: 'numero', sec: 'impacto' },
    { h: 'Monto en juego ($)', tipo: 'plata', sec: 'impacto' },
    { h: 'Costo evitado ($)', tipo: 'plata', sec: 'impacto' },
    { h: 'Recupero ($)', tipo: 'plata', sec: 'impacto' },
    { h: 'Cómo se calculó el impacto económico', tipo: 'largo', sec: 'impacto', ancho: true },
    { h: 'Fecha de cierre', tipo: 'fecha', sec: 'cierre' },
    { h: 'Entregable', tipo: 'lista', sec: 'cierre' },
    { h: 'Práctica instalada (qué queda funcionando sin mí)', tipo: 'largo', sec: 'cierre', ancho: true },
  ];
  const SECCIONES = [
    ['basico', 'Datos básicos'], ['contexto', 'Contexto y alcance'], ['bloqueos', 'Bloqueos y esperas a terceros'],
    ['impacto', 'Horas e impacto económico'], ['cierre', 'Cierre'], ['otros', 'Otros campos'],
  ];
  // Lo que conviene tener completo en una tarea finalizada
  const PARA_CERRAR = ['Fecha de cierre', 'Nivel de intervención', 'Nivel de decisión', 'Horas dedicadas', 'Entregable', 'Práctica instalada (qué queda funcionando sin mí)'];
  const FUERA_ROL = ['Asignado extra', 'Propuesto por mí'];
  const CERRADOS = ['Finalizado', 'Cancelado'];
  const H = { id: 'ID', ini: 'Fecha de inicio', fin: 'Fecha de cierre', est: 'Estado', frente: 'Frente / proyecto', desc: 'Descripción',
    origen: 'Origen del pedido', horas: 'Horas dedicadas', costo: 'Costo evitado ($)', recu: 'Recupero ($)', monto: 'Monto en juego ($)',
    bloq: 'Tipo de bloqueo', entreg: 'Entregable', prac: 'Práctica instalada (qué queda funcionando sin mí)', calc: 'Cómo se calculó el impacto económico',
    interv: 'Nivel de intervención', decis: 'Nivel de decisión', ndec: 'Decisiones facilitadas', pide: 'Área que lo pide', invol: 'Áreas involucradas' };
  const HE = { id: 'ID espera', tarea: 'ID tarea', ini: 'Inicio de espera', fin: 'Cierre de espera', quien: 'Esperando a', motivo: 'Motivo / notas' };
  const HR = { mes: 'Mes', base: 'Línea base', rec: 'Reclamos recibidos', gar: 'Resueltos como garantía', nogar: 'Resueltos como no garantía',
    tiempo: 'Tiempo promedio de resolución (días)', reab: 'Casos reabiertos o devueltos', pagado: 'Monto pagado en garantías ($)', obs: 'Observaciones' };
  const HF = { mes: 'Mes', modelo: 'Modelo', tipo: 'Tipo de falla', cant: 'Cantidad', obs: 'Observaciones' };

  /* ---------------- Estado ---------------- */
  const S = { d: null, vista: 'cargar', filtros: { estado: 'abiertas', frente: '', mes: '', mesDe: 'inicio', q: '' }, periodo: null };
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NF = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
  const num = (v) => { const n = Number(v); return isFinite(n) && v !== '' && v !== null ? n : 0; };
  const fNum = (v) => NF.format(Math.round(num(v) * 10) / 10);
  const fPlata = (v) => '$ ' + new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.round(num(v)));
  const fPlataCorta = (v) => { const n = num(v); if (Math.abs(n) >= 1e6) return '$ ' + NF.format(Math.round(n / 1e5) / 10) + ' M'; if (Math.abs(n) >= 1e4) return '$ ' + NF.format(Math.round(n / 1e2) / 10) + ' mil'; return fPlata(n); };
  const fPct = (v) => NF.format(Math.round(v * 1000) / 10) + ' %';
  const hoy = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const fFecha = (s) => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const fMes = (m) => m ? MESES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(2, 4) : '';
  const fMesL = (m) => m ? MESES_L[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) : '';
  const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  function sumaMes(m, k) { const y = Number(m.slice(0, 4)), mm = Number(m.slice(5, 7)) - 1 + k; const d = new Date(Date.UTC(y, mm, 1)); return d.toISOString().slice(0, 7); }
  function rangoMeses(a, b) { const r = []; let m = a; let n = 0; while (m <= b && n < 240) { r.push(m); m = sumaMes(m, 1); n++; } return r; }

  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2600); }
  function sync(txt) { $('#estado-sync').textContent = txt; }

  /* ---------------- Carga de datos ---------------- */
  function campoDef(h) {
    const c = CAMPOS.find(x => x.h === h);
    if (c) return c;
    const listas = (S.d && S.d.Listas) || {};
    if (/fecha/i.test(h)) return { h, tipo: 'fecha', sec: 'otros' };
    if (listas[h]) return { h, tipo: 'lista', sec: 'otros' };
    if (/\(\$\)/.test(h)) return { h, tipo: 'plata', sec: 'otros' };
    return { h, tipo: 'texto', sec: 'otros' };
  }
  function tiposDe(hoja) {
    const t = {};
    if (hoja === 'Tareas') API.meta().Tareas.headers.forEach(h => { const c = campoDef(h); t[h] = c.tipo === 'fecha' ? 'fecha' : (c.tipo === 'numero' || c.tipo === 'plata') ? c.tipo : 'texto'; });
    if (hoja === 'Esperas') Object.assign(t, { [HE.ini]: 'fecha', [HE.fin]: 'fecha' });
    if (hoja === 'Reclamos') Object.assign(t, { [HR.base]: 'bool', [HR.rec]: 'numero', [HR.gar]: 'numero', [HR.nogar]: 'numero', [HR.tiempo]: 'numero', [HR.reab]: 'numero', [HR.pagado]: 'plata' });
    if (hoja === 'Fallas') Object.assign(t, { [HF.cant]: 'numero' });
    return t;
  }
  function normalizar(d) {
    const fechas = (o) => { Object.keys(o).forEach(k => { if (/fecha|inicio de espera|cierre de espera/i.test(k) && typeof o[k] === 'number') o[k] = API.serialAFecha(o[k]); }); return o; };
    d.Tareas.forEach(fechas); d.Esperas.forEach(fechas);
    d.Reclamos.forEach(r => { r[HR.mes] = String(r[HR.mes] || '').slice(0, 7); r[HR.base] = r[HR.base] === true || String(r[HR.base]).toUpperCase() === 'TRUE' || r[HR.base] === 'VERDADERO'; });
    d.Fallas.forEach(r => { r[HF.mes] = String(r[HF.mes] || '').slice(0, 7); });
    d.Tareas.forEach(t => {
      t[H.id] = String(t[H.id] || '');
      const esp = d.Esperas.filter(e => String(e[HE.tarea]) === t[H.id]);
      t._espera = esp.reduce((a, e) => a + (e[HE.ini] ? Math.max(0, dias(e[HE.ini], e[HE.fin] || hoy())) : 0), 0);
      t._esperaAbierta = esp.some(e => e[HE.ini] && !e[HE.fin]);
      t._resol = t[H.ini] && t[H.fin] ? dias(t[H.ini], t[H.fin]) : null;
      t._propio = t._resol !== null ? t._resol - t._espera : null;
      t._mesIni = (t[H.ini] || '').slice(0, 7);
      t._mesFin = (t[H.fin] || '').slice(0, 7);
      t._impacto = num(t[H.costo]) + num(t[H.recu]);
      t._fuera = FUERA_ROL.includes(t[H.origen]);
      t._faltan = CERRADOS.includes(t[H.est]) && t[H.est] === 'Finalizado' ? PARA_CERRAR.filter(h => API.meta().Tareas.headers.includes(h) && (t[h] === '' || t[h] === null || t[h] === undefined)) : [];
    });
    return d;
  }
  async function cargar(silencioso) {
    if (!silencioso) $('#vista').innerHTML = '<div class="carga">Leyendo la planilla…</div>';
    sync('Leyendo…');
    try {
      S.d = normalizar(await API.cargarTodo());
      sync('Al día');
      render();
    } catch (e) { manejarError(e); }
  }
  function manejarError(e) {
    console.error(e);
    if (e && e.auth) { mostrarLogin(); return; }
    sync('Error');
    toast(e.message || 'Algo salió mal');
  }
  async function guardar(fn, msg) {
    sync('Guardando…');
    try { await fn(); await cargar(true); toast(msg || 'Guardado'); return true; }
    catch (e) { manejarError(e); return false; }
  }

  /* ---------------- Navegación ---------------- */
  const TITULOS = {
    cargar: ['Nueva tarea', 'Lo mínimo para registrarla ahora. El resto lo completás al cerrarla.'],
    tareas: ['Tareas y proyectos', ''],
    panel: ['Indicadores', 'Tu trabajo medido con los datos de la planilla.'],
    reclamos: ['Reclamos', 'Resumen mensual. Los reclamos uno por uno siguen en Salesforce.'],
    informe: ['Informe para revisión', 'Elegí el período, revisá la vista previa y descargalo en PDF.'],
  };
  function ir(v) { S.vista = v; cerrarCajon(); render(); window.scrollTo(0, 0); }
  function render() {
    if (!S.d) return;
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.ir === S.vista && !b.classList.contains('nuevo')));
    const [t, sub] = TITULOS[S.vista];
    $('#titulo').textContent = t; $('#subtitulo').textContent = sub;
    const f = { cargar: vCargar, tareas: vTareas, panel: vPanel, reclamos: vReclamos, informe: vInforme }[S.vista];
    f($('#vista'));
  }

  /* ---------------- Campos de formulario ---------------- */
  function opciones(h) { return ((S.d.Listas || {})[h] || []); }
  function campoHTML(def, valor, extra) {
    const id = 'c' + Math.random().toString(36).slice(2, 8);
    const v = valor === undefined || valor === null ? '' : valor;
    const lab = '<label for="' + id + '">' + esc(def.h) + (def.ob ? ' <span class="ob">*</span>' : '') + (def.ayuda ? '<br><span class="ayuda">' + esc(def.ayuda) + '</span>' : '') + '</label>';
    const falta = extra && extra.falta ? ' falta' : '';
    let inp = '';
    const da = ' data-campo="' + esc(def.h) + '" data-tipo="' + def.tipo + '"';
    if (def.tipo === 'fecha') inp = '<input type="date" id="' + id + '" class="' + falta + '"' + da + ' value="' + esc(v) + '">';
    else if (def.tipo === 'numero' || def.tipo === 'plata') inp = '<input type="number" min="0" step="any" inputmode="decimal" id="' + id + '" class="' + falta + '"' + da + ' value="' + esc(v) + '"' + (def.tipo === 'plata' ? ' placeholder="$"' : '') + '>';
    else if (def.tipo === 'largo') inp = '<textarea id="' + id + '" class="' + falta + '"' + da + '>' + esc(v) + '</textarea>';
    else if (def.tipo === 'lista') {
      const ops = opciones(def.h).slice(); if (v && !ops.includes(String(v))) ops.push(String(v));
      inp = '<select id="' + id + '" class="' + falta + '"' + da + '><option value="">—</option>' + ops.map(o => '<option' + (String(v) === o ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>';
    } else if (def.tipo === 'abierta') {
      const dl = id + 'l';
      inp = '<input id="' + id + '" list="' + dl + '" class="' + falta + '"' + da + ' value="' + esc(v) + '" placeholder="Elegí o escribí una nueva"><datalist id="' + dl + '">' + opciones(def.h).map(o => '<option value="' + esc(o) + '">').join('') + '</datalist>';
    } else if (def.tipo === 'multi') {
      const sel = String(v).split(',').map(s => s.trim()).filter(Boolean);
      const ops = opciones(def.h).slice(); sel.forEach(s => { if (!ops.includes(s)) ops.push(s); });
      inp = '<div class="chips"' + da + '>' + ops.map(o => '<button type="button" class="chip' + (sel.includes(o) ? ' on' : '') + '">' + esc(o) + '</button>').join('') + '</div>';
    } else inp = '<input id="' + id + '" class="' + falta + '"' + da + ' value="' + esc(v) + '">';
    return '<div class="f' + (def.ancho || def.tipo === 'multi' || def.tipo === 'largo' ? ' ancho' : '') + '">' + lab + inp + '</div>';
  }
  function leerCampos(raiz) {
    const o = {};
    $$('[data-campo]', raiz).forEach(el => {
      const h = el.dataset.campo;
      if (el.dataset.tipo === 'multi') o[h] = $$('.chip.on', el).map(b => b.textContent).join(', ');
      else o[h] = el.value.trim();
    });
    return o;
  }
  function activarChips(raiz) { raiz.addEventListener('click', e => { const b = e.target.closest('.chip'); if (b && b.closest('[data-tipo="multi"]')) b.classList.toggle('on'); }); }
  // Valores nuevos en listas abiertas: se agregan a la hoja Listas
  async function sumarNuevasOpciones(reg, campos) {
    for (const c of campos) {
      if (c.tipo !== 'abierta') continue;
      const v = (reg[c.h] || '').trim();
      if (v && !opciones(c.h).includes(v)) { await API.agregarALista(c.h, v); S.d.Listas[c.h] = opciones(c.h).concat(v); }
    }
  }
  function nuevoId(lista, campo, pref) {
    const n = lista.reduce((m, r) => { const k = parseInt(String(r[campo] || '').replace(/\D/g, ''), 10); return isFinite(k) && k > m ? k : m; }, 0) + 1;
    return pref + String(n).padStart(4, '0');
  }
  function filaNueva(lista) { return lista.reduce((m, r) => Math.max(m, r._fila), 1) + 1; }
  // Al pasar a Finalizado o Cancelado, completa la fecha de cierre con hoy
  function autoCierre(raiz) {
    raiz.addEventListener('change', e => {
      if (e.target.dataset.campo !== H.est) return;
      const fin = $('[data-campo="' + H.fin + '"]', raiz);
      if (fin && CERRADOS.includes(e.target.value) && !fin.value) { fin.value = hoy(); toast('Puse hoy como fecha de cierre'); }
    });
  }

  /* ================= VISTA: Nueva tarea ================= */
  function vCargar(el) {
    const rapidos = CAMPOS.filter(c => c.rapida && API.meta().Tareas.headers.includes(c.h));
    const vals = { [H.ini]: hoy(), [H.est]: 'Iniciado' };
    el.innerHTML = '<div class="grid g2" style="align-items:start;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)">' +
      '<form class="card" id="form-rapido" autocomplete="off"><div class="campos">' + rapidos.map(c => campoHTML(c, vals[c.h])).join('') + '</div>' +
      '<details style="margin-top:14px"><summary class="nota" style="cursor:pointer;font-weight:700">Completar más datos ahora (opcional)</summary><div class="campos" style="margin-top:12px">' +
      CAMPOS.filter(c => !c.rapida && API.meta().Tareas.headers.includes(c.h)).map(c => campoHTML(c, '')).join('') + '</div></details>' +
      '<div class="acciones"><button class="btn prim" type="submit">Guardar tarea</button><span class="nota" id="rap-msg"></span></div></form>' +
      '<div class="grid">' + resumenLateral() + '</div></div>';
    const f = $('#form-rapido');
    activarChips(f); autoCierre(f);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const reg = leerCampos(f);
      const faltan = rapidos.filter(c => c.ob && !reg[c.h]);
      if (faltan.length) { $('#rap-msg').textContent = 'Falta: ' + faltan.map(c => c.h).join(', '); faltan.forEach(c => { const x = $('[data-campo="' + c.h + '"]', f); x && x.classList.add('falta'); }); return; }
      Object.keys(reg).forEach(k => { if (reg[k] === '') delete reg[k]; });
      reg[H.id] = nuevoId(S.d.Tareas, H.id, 'T-');
      const fila = filaNueva(S.d.Tareas);
      f.querySelector('button[type=submit]').disabled = true;
      const ok = await guardar(async () => { await sumarNuevasOpciones(reg, CAMPOS); await API.guardarFila('Tareas', fila, reg, tiposDe('Tareas')); }, 'Tarea ' + reg[H.id] + ' guardada');
      if (ok) render();
      else f.querySelector('button[type=submit]').disabled = false;
    });
  }
  function resumenLateral() {
    const T = S.d.Tareas;
    const abiertas = T.filter(t => !CERRADOS.includes(t[H.est]));
    const espera = T.filter(t => t[H.est] === 'En espera' || t._esperaAbierta);
    const pend = T.filter(t => t._faltan.length);
    const lista = (arr, vacio) => arr.length ? '<div style="display:flex;flex-direction:column;gap:6px">' + arr.slice(0, 6).map(t => '<a href="#" data-abrir="' + esc(t[H.id]) + '" style="text-decoration:none;color:var(--wa-ink);font-size:13.5px"><b style="color:var(--wa-mute)">' + esc(t[H.id]) + '</b> ' + esc(String(t[H.desc]).slice(0, 70)) + '</a>').join('') + (arr.length > 6 ? '<span class="nota">y ' + (arr.length - 6) + ' más</span>' : '') + '</div>' : '<span class="nota">' + vacio + '</span>';
    return '<div class="tile grad"><div class="l">Tareas abiertas</div><div class="v">' + abiertas.length + '</div><div class="d">' + espera.length + ' esperando a terceros</div></div>' +
      '<div class="card"><h3>Esperando a terceros</h3>' + lista(espera, 'Nada en espera.') + '</div>' +
      '<div class="card"><h3>Finalizadas con datos pendientes</h3>' + lista(pend, 'Todas las finalizadas están completas.') + '</div>';
  }

  /* ================= VISTA: Tareas ================= */
  function vTareas(el) {
    const F = S.filtros, T = S.d.Tareas;
    const meses = Array.from(new Set(T.map(t => F.mesDe === 'cierre' ? t._mesFin : t._mesIni).filter(Boolean))).sort().reverse();
    const sel = (k, ops, todos) => '<select data-f="' + k + '">' + '<option value="">' + todos + '</option>' + ops.map(o => '<option value="' + esc(o[0]) + '"' + (F[k] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>';
    let L = T.filter(t => {
      if (F.estado === 'abiertas' && CERRADOS.includes(t[H.est])) return false;
      if (F.estado === 'pendientes' && !t._faltan.length) return false;
      if (F.estado && !['abiertas', 'pendientes'].includes(F.estado) && t[H.est] !== F.estado) return false;
      if (F.frente && t[H.frente] !== F.frente) return false;
      if (F.mes && (F.mesDe === 'cierre' ? t._mesFin : t._mesIni) !== F.mes) return false;
      if (F.q) { const q = F.q.toLowerCase(); if (!Object.values(t).some(v => String(v).toLowerCase().includes(q))) return false; }
      return true;
    }).sort((a, b) => (b[H.ini] || '').localeCompare(a[H.ini] || '') || b[H.id].localeCompare(a[H.id]));
    el.innerHTML = '<div class="filtros">' +
      '<div class="f"><label>Estado</label>' + sel('estado', [['abiertas', 'Abiertas']].concat(opciones(H.est).map(o => [o, o])).concat([['pendientes', 'Finalizadas con datos pendientes']]), 'Todos') + '</div>' +
      '<div class="f"><label>Frente / proyecto</label>' + sel('frente', opciones(H.frente).map(o => [o, o]), 'Todos') + '</div>' +
      '<div class="f"><label>Mes de</label>' + '<select data-f="mesDe"><option value="inicio"' + (F.mesDe === 'inicio' ? ' selected' : '') + '>inicio</option><option value="cierre"' + (F.mesDe === 'cierre' ? ' selected' : '') + '>cierre</option></select></div>' +
      '<div class="f"><label>Mes</label>' + sel('mes', meses.map(m => [m, fMesL(m)]), 'Todos') + '</div>' +
      '<div class="f q"><label>Buscar</label><input data-f="q" value="' + esc(F.q) + '" placeholder="Palabra, ID, área…"></div></div>' +
      (L.length ? '<div class="card" style="padding:4px 8px"><table class="tabla"><thead><tr><th>ID</th><th>Tarea</th><th>Estado</th><th>Inicio</th><th>Cierre</th><th class="num">Días</th><th class="num">Horas</th><th class="num">Impacto</th></tr></thead><tbody>' +
        L.map(t => '<tr data-abrir="' + esc(t[H.id]) + '"><td><b>' + esc(t[H.id]) + '</b></td><td class="desc"><b>' + esc(t[H.desc]) + '</b><small>' + esc(t[H.frente]) + (t[H.pide] ? ' · pedido por ' + esc(t[H.pide]) : '') + '</small></td>' +
          '<td><span class="est" data-e="' + esc(t[H.est]) + '">' + esc(t[H.est] || '—') + '</span>' + (t._faltan.length ? '<span class="pend" title="Faltan datos: ' + esc(t._faltan.join(', ')) + '"></span>' : '') + '</td>' +
          '<td>' + fFecha(t[H.ini]) + '</td><td>' + fFecha(t[H.fin]) + '</td>' +
          '<td class="num">' + (t._resol !== null ? t._resol : (t[H.ini] && !CERRADOS.includes(t[H.est]) ? '<span class="nota">abierta ' + dias(t[H.ini], hoy()) + '</span>' : '')) + '</td>' +
          '<td class="num">' + (t[H.horas] !== '' ? fNum(t[H.horas]) : '') + '</td><td class="num">' + (t._impacto ? fPlata(t._impacto) : '') + '</td></tr>').join('') +
        '</tbody><tfoot><tr><td colspan="6">' + L.length + ' tarea' + (L.length === 1 ? '' : 's') + '</td><td class="num">' + fNum(L.reduce((a, t) => a + num(t[H.horas]), 0)) + '</td><td class="num">' + fPlata(L.reduce((a, t) => a + t._impacto, 0)) + '</td></tr></tfoot></table></div>'
        : '<div class="card vacio">' + (T.length ? 'No hay tareas con esos filtros.' : 'Todavía no cargaste tareas. Empezá con "Nueva tarea".') + '</div>');
    $$('[data-f]', el).forEach(x => x.addEventListener(x.tagName === 'INPUT' ? 'input' : 'change', () => {
      F[x.dataset.f] = x.value; if (x.dataset.f === 'mesDe') F.mes = '';
      const pos = x.tagName === 'INPUT' ? x.selectionStart : null;
      vTareas(el);
      if (pos !== null) { const q = $('[data-f="q"]', el); q.focus(); q.setSelectionRange(pos, pos); }
    }));
  }

  /* ================= Detalle de una tarea ================= */
  function abrirCajon(html) { const c = $('#cajon'); c.innerHTML = html; c.classList.add('on'); $('#scrim').classList.add('on'); return c; }
  function cerrarCajon() { $('#cajon').classList.remove('on'); $('#scrim').classList.remove('on'); }
  function abrirTarea(id, irA) {
    const t = S.d.Tareas.find(x => x[H.id] === id); if (!t) return;
    const headers = API.meta().Tareas.headers.filter(h => h && h !== H.id && !API.meta().Tareas.calc.has(h));
    const porSec = {};
    headers.forEach(h => { const d = campoDef(h); (porSec[d.sec] = porSec[d.sec] || []).push(d); });
    // ordenar como en CAMPOS
    Object.values(porSec).forEach(a => a.sort((x, y) => { const i = CAMPOS.indexOf(x), j = CAMPOS.indexOf(y); return (i < 0 ? 999 : i) - (j < 0 ? 999 : j); }));
    const esperas = S.d.Esperas.filter(e => String(e[HE.tarea]) === id);
    const k = (l, v) => '<div class="k">' + l + '<b>' + v + '</b></div>';
    const c = abrirCajon('<header><div style="flex:1"><div class="id">' + esc(id) + ' · ' + esc(t[H.frente]) + '</div><h2>' + esc(String(t[H.desc]).slice(0, 120)) + '</h2>' +
      '<div class="resumen-t">' + k('Estado', esc(t[H.est] || '—')) + k('Resolución', t._resol !== null ? t._resol + ' días' : (t[H.ini] ? 'abierta ' + dias(t[H.ini], hoy()) + ' días' : '—')) +
      k('Espera a terceros', t._espera + ' días') + k('Respuesta propia', t._propio !== null ? t._propio + ' días' : '—') + k('Impacto', fPlata(t._impacto)) + '</div></div>' +
      '<button class="x" data-cerrar aria-label="Cerrar">×</button></header>' +
      '<form class="cuerpo" id="form-tarea" autocomplete="off">' +
      SECCIONES.map(([s, titulo]) => {
        const campos = porSec[s] || [];
        if (!campos.length && s !== 'bloqueos') return '';
        return '<div class="sec" id="sec-' + s + '"><h4>' + titulo + '</h4><div class="campos">' + campos.map(d => campoHTML(d, t[d.h], { falta: t._faltan.includes(d.h) })).join('') + '</div>' +
          (s === 'bloqueos' ? '<div style="margin-top:12px" id="esperas">' + esperasHTML(esperas) + '</div>' : '') + '</div>';
      }).join('') +
      '</form><footer>' +
      '<button class="btn prim" id="t-guardar">Guardar cambios</button>' +
      (CERRADOS.includes(t[H.est]) ? '' : '<button class="btn verde" id="t-cerrar">Cerrar tarea</button>') +
      '<span style="flex:1"></span><button class="btn peligro" id="t-borrar">Eliminar</button></footer>');
    const f = $('#form-tarea', c);
    activarChips(f); autoCierre(f);
    if (irA) setTimeout(() => { const s = $('#sec-' + irA, c); s && s.scrollIntoView({ behavior: 'smooth' }); }, 280);
    $('#t-guardar', c).onclick = async () => {
      const reg = leerCampos(f);
      if (!reg[H.ini]) { toast('Falta la fecha de inicio'); return; }
      $('#t-guardar', c).disabled = true;
      if (await guardar(async () => { await sumarNuevasOpciones(reg, CAMPOS); await API.guardarFila('Tareas', t._fila, reg, tiposDe('Tareas')); }, 'Cambios guardados')) abrirTarea(id);
      else $('#t-guardar', c).disabled = false;
    };
    const bc = $('#t-cerrar', c);
    if (bc) bc.onclick = () => {
      $('[data-campo="' + H.est + '"]', f).value = 'Finalizado';
      const fin = $('[data-campo="' + H.fin + '"]', f); if (fin && !fin.value) fin.value = hoy();
      PARA_CERRAR.concat([H.costo, H.recu, H.calc]).forEach(h => { const x = $('[data-campo="' + h + '"]', f); if (x && !x.value) x.classList.add('falta'); });
      $('#sec-impacto', c) && $('#sec-impacto', c).scrollIntoView({ behavior: 'smooth' });
      toast('Completá lo marcado en naranja y guardá');
      bc.remove();
    };
    $('#t-borrar', c).onclick = async () => {
      if (!confirm('¿Eliminar la tarea ' + id + '? También se borran sus esperas. No se puede deshacer.')) return;
      cerrarCajon();
      await guardar(async () => {
        const filas = [t._fila].concat(esperas.map(e => e._fila)).sort((a, b) => b - a);
        for (const fi of filas) await API.borrarFila(fi === t._fila ? 'Tareas' : 'Esperas', fi);
      }, 'Tarea eliminada');
    };
    activarEsperas(c, t);
  }
  function esperasHTML(esperas) {
    return '<div class="nota" style="margin-bottom:8px">Cada vez que la tarea queda frenada esperando a otra área, registrá una espera. Los días se suman solos.</div>' +
      esperas.map(e => {
        const d = e[HE.ini] ? dias(e[HE.ini], e[HE.fin] || hoy()) : 0;
        return '<div class="espera" data-esp="' + esc(e[HE.id]) + '">' +
          '<div class="f"><label>Inicio de espera</label><input type="date" data-e="ini" value="' + esc(e[HE.ini]) + '"></div>' +
          '<div class="f"><label>Cierre de espera</label><input type="date" data-e="fin" value="' + esc(e[HE.fin]) + '"></div>' +
          '<div class="f"><label>Esperando a</label><input data-e="quien" list="dl-areas" value="' + esc(e[HE.quien]) + '"></div>' +
          '<div class="dias' + (e[HE.fin] ? '' : ' abierta') + '">' + d + ' días' + (e[HE.fin] ? '' : ' y sigue') + '</div>' +
          '<div class="f ancho"><input data-e="motivo" placeholder="Motivo o notas" value="' + esc(e[HE.motivo]) + '"></div>' +
          '<div class="acciones ancho" style="grid-column:1/-1;margin:0">' + (e[HE.fin] ? '' : '<button type="button" class="btn chico verde" data-acc="terminar">Terminó la espera (hoy)</button>') +
          '<button type="button" class="btn chico" data-acc="guardar">Guardar espera</button><button type="button" class="btn chico peligro" data-acc="borrar">Quitar</button></div></div>';
      }).join('') +
      '<datalist id="dl-areas">' + opciones(H.invol).concat(opciones(H.pide)).filter((v, i, a) => a.indexOf(v) === i).map(o => '<option value="' + esc(o) + '">').join('') + '</datalist>' +
      '<button type="button" class="btn chico" data-acc="nueva">+ Registrar una espera</button>';
  }
  function activarEsperas(c, t) {
    const caja = $('#esperas', c); if (!caja) return;
    const id = t[H.id];
    caja.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-acc]'); if (!b) return;
      ev.preventDefault();
      const acc = b.dataset.acc, fila = b.closest('[data-esp]');
      const e = fila ? S.d.Esperas.find(x => String(x[HE.id]) === fila.dataset.esp) : null;
      const leer = () => ({ [HE.ini]: $('[data-e=ini]', fila).value, [HE.fin]: $('[data-e=fin]', fila).value, [HE.quien]: $('[data-e=quien]', fila).value.trim(), [HE.motivo]: $('[data-e=motivo]', fila).value.trim() });
      const estadoTarea = async (nuevo) => { if (nuevo && t[H.est] !== nuevo && !CERRADOS.includes(t[H.est])) { await API.guardarFila('Tareas', t._fila, { [H.est]: nuevo }, tiposDe('Tareas')); } };
      if (acc === 'nueva') {
        const reg = { [HE.id]: nuevoId(S.d.Esperas, HE.id, 'E-'), [HE.tarea]: id, [HE.ini]: hoy() };
        await guardar(async () => { await API.guardarFila('Esperas', filaNueva(S.d.Esperas), reg, tiposDe('Esperas')); await estadoTarea('En espera'); }, 'Espera registrada: la tarea pasó a "En espera"');
        abrirTarea(id, 'bloqueos');
      } else if (acc === 'guardar') {
        await guardar(() => API.guardarFila('Esperas', e._fila, leer(), tiposDe('Esperas')), 'Espera guardada'); abrirTarea(id, 'bloqueos');
      } else if (acc === 'terminar') {
        const reg = leer(); reg[HE.fin] = hoy();
        const otrasAbiertas = S.d.Esperas.some(x => String(x[HE.tarea]) === id && x !== e && x[HE.ini] && !x[HE.fin]);
        await guardar(async () => { await API.guardarFila('Esperas', e._fila, reg, tiposDe('Esperas')); if (!otrasAbiertas && t[H.est] === 'En espera') await estadoTarea('En curso'); }, otrasAbiertas ? 'Espera cerrada' : 'Espera cerrada: la tarea volvió a "En curso"');
        abrirTarea(id, 'bloqueos');
      } else if (acc === 'borrar') {
        if (!confirm('¿Quitar esta espera?')) return;
        await guardar(() => API.borrarFila('Esperas', e._fila), 'Espera quitada'); abrirTarea(id, 'bloqueos');
      }
    });
  }

  /* ================= Gráficos (SVG) ================= */
  // pal: { c1, c2, ink, mute, line, fondo }
  const PAL_PANT = { c1: '#3fb68b', c2: '#e8731c', ink: '#eef7f1', mute: '#a3c2b2', line: 'rgba(255,255,255,.12)', fondo: '#123222' };
  const PAL_PAPEL = { c1: '#1f7a4f', c2: '#e8731c', ink: '#1d2a23', mute: '#5b6b62', line: '#e1e9e4', fondo: '#ffffff' };
  function escala(max) { if (max <= 0) return [1, [0, 1]]; const p = Math.pow(10, Math.floor(Math.log10(max))); const n = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => max / x <= 5) || 10 * p; const top = Math.ceil(max / n) * n; const t = []; for (let v = 0; v <= top + 1e-9; v += n) t.push(v); return [top, t]; }
  function barPath(x, y, w, h, r) { r = Math.min(r, w / 2, h); if (h <= 0) return ''; return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z'; }
  function barPathH(x, y, w, h, r) { r = Math.min(r, h / 2, w); if (w <= 0) return ''; return 'M' + x + ',' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h - r) + 'Q' + (x + w) + ',' + (y + h) + ' ' + (x + w - r) + ',' + (y + h) + 'H' + x + 'Z'; }
  // Barras verticales: cats [etiquetas], series [{nombre, valores, color}], apiladas
  function gBarras(cats, series, o) {
    o = Object.assign({ alto: 220, fmt: fNum, apiladas: false, pal: PAL_PANT, W: 640 }, o); const P = o.pal;
    const W = o.W, Hh = o.alto, ml = 44, mr = 8, mt = 10, mb = 26, iw = W - ml - mr, ih = Hh - mt - mb;
    const totales = cats.map((_, i) => o.apiladas ? series.reduce((a, s) => a + (s.valores[i] || 0), 0) : Math.max.apply(null, series.map(s => s.valores[i] || 0)));
    const [top, ticks] = escala(Math.max.apply(null, totales.concat([0])));
    const y = v => mt + ih - (v / top) * ih;
    const banda = iw / Math.max(cats.length, 1), gw = Math.min(banda * 0.7, o.apiladas ? 34 : 18 * series.length + 4);
    let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img">';
    ticks.forEach(t => { s += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(t) + '" y2="' + y(t) + '" stroke="' + P.line + '"/><text x="' + (ml - 6) + '" y="' + (y(t) + 4) + '" text-anchor="end" font-size="11" fill="' + P.mute + '">' + o.fmt(t) + '</text>'; });
    const paso = Math.ceil(cats.length / 14);
    cats.forEach((c, i) => {
      const cx = ml + banda * i + banda / 2;
      if (i % paso === 0) s += '<text x="' + cx + '" y="' + (Hh - 8) + '" text-anchor="middle" font-size="11" fill="' + P.mute + '">' + esc(c) + '</text>';
      if (o.apiladas) {
        let base = 0;
        series.forEach((se, k) => {
          const v = se.valores[i] || 0; if (!v) return;
          const y0 = y(base), y1 = y(base + v); const top2 = k === series.length - 1 || !series.slice(k + 1).some(z => z.valores[i]);
          const h = y0 - y1 - (base > 0 ? 2 : 0);
          s += '<path d="' + (top2 ? barPath(cx - gw / 2, y1, gw, h, 4) : 'M' + (cx - gw / 2) + ',' + y1 + 'h' + gw + 'v' + h + 'h' + (-gw) + 'Z') + '" fill="' + se.color + '" data-tip="' + esc(c + ' · ' + se.nombre + ': ' + o.fmt(v) + (o.tipTotal ? ' · total ' + o.fmt(totales[i]) : '')) + '"/>';
          base += v;
        });
      } else {
        const bw = (gw - (series.length - 1) * 2) / series.length;
        series.forEach((se, k) => {
          const v = se.valores[i] || 0; const x = cx - gw / 2 + k * (bw + 2);
          s += '<rect x="' + (x - 1) + '" y="' + mt + '" width="' + (bw + 2) + '" height="' + ih + '" fill="transparent" data-tip="' + esc(c + ' · ' + se.nombre + ': ' + o.fmt(v)) + '"/>';
          if (v) s += '<path d="' + barPath(x, y(v), bw, y(0) - y(v), 4) + '" fill="' + se.color + '" pointer-events="none"/>';
        });
      }
    });
    s += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(0) + '" y2="' + y(0) + '" stroke="' + P.mute + '" stroke-opacity=".5"/></svg>';
    return s;
  }
  // Barras horizontales con etiqueta y valor
  function gBarrasH(items, o) {
    o = Object.assign({ fmt: fNum, color: PAL_PANT.c1, pal: PAL_PANT, extra: null, W: 640, ml: 170, mr: 90, fs: 12.5, max: 24 }, o); const P = o.pal;
    if (!items.length) return '<div class="nota">Sin datos en el período.</div>';
    const W = o.W, fila = Math.round(o.fs * 2.4), ml = o.ml, mr = o.mr, Hh = items.length * fila + 4, iw = W - ml - mr;
    const max = Math.max.apply(null, items.map(i => i.valor).concat([0])) || 1;
    let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img" style="max-width:' + (o.W === 640 ? 760 : W * 1.3) + 'px">';
    const ty = Math.round(fila / 2 + o.fs / 2 - 1);
    items.forEach((it, k) => {
      const y = k * fila + 4, w = (it.valor / max) * iw;
      const lab = it.label.length > o.max ? it.label.slice(0, o.max - 1) + '…' : it.label;
      s += '<text x="' + (ml - 10) + '" y="' + (y + ty) + '" text-anchor="end" font-size="' + o.fs + '" fill="' + P.ink + '">' + esc(lab) + '</text>' +
        '<rect x="0" y="' + y + '" width="' + W + '" height="' + (fila - 4) + '" fill="transparent" data-tip="' + esc(it.label + ': ' + o.fmt(it.valor) + (o.extra ? ' · ' + o.extra(it) : '')) + '"/>' +
        '<path d="' + barPathH(ml, y + 3, Math.max(w, 2), fila - 12, 4) + '" fill="' + (it.color || o.color) + '" pointer-events="none"/>' +
        '<text x="' + (ml + Math.max(w, 2) + 8) + '" y="' + (y + ty) + '" font-size="' + o.fs + '" font-weight="700" fill="' + P.ink + '">' + o.fmt(it.valor) + (o.extra ? '<tspan font-weight="500" fill="' + P.mute + '"> ' + esc(o.extra(it)) + '</tspan>' : '') + '</text>';
    });
    return s + '</svg>';
  }
  // Línea con línea base punteada
  function gLinea(pts, base, o) {
    o = Object.assign({ fmt: fNum, alto: 150, pal: PAL_PANT, color: PAL_PANT.c1 }, o); const P = o.pal;
    if (!pts.length) return '<div class="nota">Sin datos.</div>';
    const W = 320, Hh = o.alto, ml = 40, mr = 10, mt = 12, mb = 22, iw = W - ml - mr, ih = Hh - mt - mb;
    const vals = pts.map(p => p.v).concat(base !== null && isFinite(base) ? [base] : []);
    const [top, ticks] = escala(Math.max.apply(null, vals.concat([0])));
    const x = i => ml + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw), y = v => mt + ih - (v / top) * ih;
    let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img">';
    ticks.forEach(t => { s += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(t) + '" y2="' + y(t) + '" stroke="' + P.line + '"/><text x="' + (ml - 5) + '" y="' + (y(t) + 4) + '" text-anchor="end" font-size="10" fill="' + P.mute + '">' + o.fmt(t) + '</text>'; });
    if (base !== null && isFinite(base)) s += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(base) + '" y2="' + y(base) + '" stroke="' + o.pal.c2 + '" stroke-width="2" stroke-dasharray="5 4"/>';
    s += '<polyline fill="none" stroke="' + o.color + '" stroke-width="2" stroke-linejoin="round" points="' + pts.map((p, i) => x(i) + ',' + y(p.v)).join(' ') + '"/>';
    pts.forEach((p, i) => {
      s += '<circle cx="' + x(i) + '" cy="' + y(p.v) + '" r="4.5" fill="' + (p.base ? P.fondo : o.color) + '" stroke="' + o.color + '" stroke-width="2"/>' +
        '<rect x="' + (x(i) - 12) + '" y="' + mt + '" width="24" height="' + ih + '" fill="transparent" data-tip="' + esc(fMesL(p.m) + (p.base ? ' (línea base)' : '') + ': ' + o.fmt(p.v)) + '"/>';
    });
    const pasoL = Math.ceil(pts.length / 6);
    pts.forEach((p, i) => { if (i % pasoL === 0 || i === pts.length - 1) s += '<text x="' + x(i) + '" y="' + (Hh - 6) + '" text-anchor="middle" font-size="10" fill="' + P.mute + '">' + fMes(p.m) + '</text>'; });
    return s + '</svg>';
  }
  function leyenda(items) { return '<div class="leyenda">' + items.map(i => '<span><i style="background:' + i[1] + (i[2] ? ';background:none;border:2px dashed ' + i[1] + ';height:0;width:14px;border-width:2px 0 0' : '') + '"></i>' + esc(i[0]) + '</span>').join('') + '</div>'; }
  // Tooltip compartido
  document.addEventListener('mousemove', e => {
    const tip = $('#tip'); const el = e.target.closest && e.target.closest('[data-tip]');
    if (!el) { tip.classList.remove('on'); return; }
    tip.textContent = el.getAttribute('data-tip'); tip.classList.add('on');
    const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8), y = e.clientY - tip.offsetHeight - 12;
    tip.style.left = x + 'px'; tip.style.top = (y < 6 ? e.clientY + 18 : y) + 'px';
  });

  /* ================= Cálculo de indicadores ================= */
  function periodoPorDefecto() {
    const ms = S.d.Tareas.map(t => t._mesIni).concat(S.d.Reclamos.map(r => r[HR.mes])).filter(Boolean).sort();
    const hasta = hoy().slice(0, 7);
    const desde = ms.length ? ms[0] : sumaMes(hasta, -5);
    return { desde: desde > hasta ? hasta : desde, hasta: hasta };
  }
  function calcular(p) {
    const T = S.d.Tareas, enP = m => m && m >= p.desde && m <= p.hasta;
    const meses = rangoMeses(p.desde, p.hasta);
    const iniciadas = T.filter(t => enP(t._mesIni));
    const cerradas = T.filter(t => enP(t._mesFin) && CERRADOS.includes(t[H.est]));
    const finalizadas = cerradas.filter(t => t[H.est] === 'Finalizado');
    // tareas activas en el período (empezaron antes del fin y no cerraron antes del inicio)
    const activas = T.filter(t => t._mesIni && t._mesIni <= p.hasta && (!t._mesFin || t._mesFin >= p.desde));
    const conOrigen = activas.filter(t => t[H.origen]);
    const fuera = conOrigen.filter(t => t._fuera);
    const conImpacto = T.filter(t => enP(t._mesFin || t._mesIni) && t._impacto > 0);
    const agrupa = (arr, key, val) => { const m = {}; arr.forEach(t => { const k = key(t); if (!k) return; m[k] = (m[k] || 0) + val(t); }); return Object.entries(m).map(([label, valor]) => ({ label, valor })).sort((a, b) => b.valor - a.valor); };
    const prom = (arr, f) => arr.length ? arr.reduce((a, t) => a + f(t), 0) / arr.length : null;
    const esperasP = S.d.Esperas.filter(e => e[HE.ini] && e[HE.ini].slice(0, 7) <= p.hasta && (!e[HE.fin] || e[HE.fin].slice(0, 7) >= p.desde));
    return {
      p, meses, iniciadas, cerradas, finalizadas, activas, conOrigen, fuera, conImpacto,
      porMes: { ini: meses.map(m => T.filter(t => t._mesIni === m).length), fin: meses.map(m => T.filter(t => t._mesFin === m && CERRADOS.includes(t[H.est])).length) },
      tiempos: meses.map(m => { const c = finalizadas.filter(t => t._mesFin === m && t._resol !== null); return { m, n: c.length, propio: prom(c, t => Math.max(0, t._propio)) || 0, espera: prom(c, t => t._espera) || 0 }; }),
      horasFrente: agrupa(activas, t => t[H.frente], t => num(t[H.horas])).filter(x => x.valor > 0),
      horas: activas.reduce((a, t) => a + num(t[H.horas]), 0),
      origen: agrupa(activas, t => t[H.origen], () => 1),
      bloqueos: agrupa(activas, t => (t[H.bloq] && t[H.bloq] !== 'Sin bloqueo') ? t[H.bloq] : '', () => 1),
      esperaArea: (function () { const m = {}; esperasP.forEach(e => { const k = e[HE.quien] || 'Sin indicar'; m[k] = (m[k] || 0) + Math.max(0, dias(e[HE.ini], e[HE.fin] || hoy())); }); return Object.entries(m).map(([label, valor]) => ({ label, valor })).sort((a, b) => b.valor - a.valor); })(),
      impacto: { costo: conImpacto.reduce((a, t) => a + num(t[H.costo]), 0), recu: conImpacto.reduce((a, t) => a + num(t[H.recu]), 0), monto: T.filter(t => enP(t._mesFin || t._mesIni)).reduce((a, t) => a + num(t[H.monto]), 0) },
      impactoMes: meses.map(m => T.filter(t => (t._mesFin || t._mesIni) === m).reduce((a, t) => a + t._impacto, 0)),
      resolProm: prom(finalizadas.filter(t => t._resol !== null), t => t._resol),
      esperaProm: prom(finalizadas.filter(t => t._resol !== null), t => t._espera),
      propioProm: prom(finalizadas.filter(t => t._resol !== null), t => Math.max(0, t._propio)),
      decisiones: activas.reduce((a, t) => a + num(t[H.ndec]), 0),
      interv: agrupa(activas, t => t[H.interv], () => 1),
      decis: agrupa(activas, t => t[H.decis], () => 1),
      entregables: agrupa(finalizadas, t => t[H.entreg], () => 1),
      practicas: finalizadas.filter(t => String(t[H.prac] || '').trim()),
      reclamos: calcReclamos(p),
    };
  }
  const MET_REC = [
    { k: 'rec', l: 'Reclamos recibidos', f: r => num(r[HR.rec]), fmt: fNum, mejor: null },
    { k: 'pgar', l: '% resueltos como garantía', f: r => { const a = num(r[HR.gar]), b = num(r[HR.nogar]); return a + b ? a / (a + b) : null; }, fmt: fPct, mejor: null },
    { k: 'tiempo', l: 'Tiempo promedio de resolución (días)', f: r => r[HR.tiempo] === '' ? null : num(r[HR.tiempo]), fmt: fNum, mejor: 'baja' },
    { k: 'preab', l: '% reabiertos o devueltos', f: r => num(r[HR.rec]) ? num(r[HR.reab]) / num(r[HR.rec]) : null, fmt: fPct, mejor: 'baja' },
    { k: 'pagado', l: 'Monto pagado en garantías', f: r => r[HR.pagado] === '' ? null : num(r[HR.pagado]), fmt: fPlataCorta, mejor: null },
  ];
  function calcReclamos(p) {
    const R = S.d.Reclamos.slice().sort((a, b) => a[HR.mes].localeCompare(b[HR.mes]));
    const base = R.filter(r => r[HR.base]);
    const despues = R.filter(r => !r[HR.base] && r[HR.mes] >= p.desde && r[HR.mes] <= p.hasta);
    const serie = R.filter(r => r[HR.base] || (r[HR.mes] >= p.desde && r[HR.mes] <= p.hasta));
    const prom = (arr, f) => { const v = arr.map(f).filter(x => x !== null && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    return {
      R, base, despues, serie,
      metricas: MET_REC.map(m => {
        const b = prom(base, m.f), d = prom(despues, m.f), u = despues.length ? m.f(despues[despues.length - 1]) : null;
        return Object.assign({}, m, { base: b, prom: d, ultimo: u, ultimoMes: despues.length ? despues[despues.length - 1][HR.mes] : '', var: b && d !== null ? (d - b) / b : null });
      }),
    };
  }
  const pctTxt = (v) => (v > 0 ? '+' : '') + NF.format(Math.round(v * 1000) / 10) + ' %';
  function claseVar(m) { if (m.var === null || !m.mejor) return ''; const bueno = m.mejor === 'baja' ? m.var < 0 : m.var > 0; return Math.abs(m.var) < 0.005 ? '' : bueno ? 'mejor' : 'peor'; }

  /* ================= VISTA: Indicadores ================= */
  function controlesPeriodo(id) {
    const p = S.periodo;
    return '<div class="periodo" id="' + id + '"><div class="f"><label>Desde</label><input type="month" data-p="desde" value="' + p.desde + '"></div>' +
      '<div class="f"><label>Hasta</label><input type="month" data-p="hasta" value="' + p.hasta + '"></div>' +
      '<button class="btn chico" data-pre="6">Últimos 6 meses</button><button class="btn chico" data-pre="12">Últimos 12 meses</button><button class="btn chico" data-pre="anio">Este año</button><button class="btn chico" data-pre="todo">Todo</button></div>';
  }
  function activarPeriodo(el, redibujar) {
    $$('[data-p]', el).forEach(x => x.addEventListener('change', () => { if (x.value) { S.periodo[x.dataset.p] = x.value; if (S.periodo.desde > S.periodo.hasta) S.periodo.hasta = S.periodo.desde; redibujar(); } }));
    $$('[data-pre]', el).forEach(b => b.addEventListener('click', () => {
      const h = hoy().slice(0, 7), v = b.dataset.pre;
      S.periodo = v === 'todo' ? periodoPorDefecto() : v === 'anio' ? { desde: h.slice(0, 4) + '-01', hasta: h } : { desde: sumaMes(h, -(Number(v) - 1)), hasta: h };
      redibujar();
    }));
  }
  function vPanel(el) {
    if (!S.periodo) S.periodo = periodoPorDefecto();
    const C = calcular(S.periodo);
    const tile = (l, v, d, g) => '<div class="tile' + (g ? ' grad' : '') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div>' + (d ? '<div class="d">' + d + '</div>' : '') + '</div>';
    const pctFuera = C.conOrigen.length ? C.fuera.length / C.conOrigen.length : null;
    const tablaV = (cab, filas) => '<details class="tablav"><summary>Ver como tabla</summary><table class="mini-t"><thead><tr>' + cab.map((c, i) => '<th' + (i ? ' class="num"' : '') + '>' + c + '</th>').join('') + '</tr></thead><tbody>' + filas.map(f => '<tr>' + f.map((c, i) => '<td' + (i ? ' class="num"' : '') + '>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></details>';
    const R = C.reclamos;
    el.innerHTML = controlesPeriodo('per') +
      '<div class="grid g4">' +
      tile('Tareas iniciadas', C.iniciadas.length, C.cerradas.length + ' cerradas en el período', true) +
      tile('Fuera de mi rol', pctFuera === null ? '—' : fPct(pctFuera), C.fuera.length + ' de ' + C.conOrigen.length + ' tareas (asignado extra + propuesto por mí)') +
      tile('Impacto económico', fPlataCorta(C.impacto.costo + C.impacto.recu), 'Costo evitado ' + fPlataCorta(C.impacto.costo) + ' · recupero ' + fPlataCorta(C.impacto.recu)) +
      tile('Horas dedicadas', fNum(C.horas), C.decisiones ? fNum(C.decisiones) + ' decisiones facilitadas' : 'en tareas activas del período') +
      '</div>' +
      '<div class="grid g2" style="margin-top:14px">' +
      '<div class="card"><h3>Tareas iniciadas y cerradas por mes</h3>' + leyenda([['Iniciadas', 'var(--c1)'], ['Cerradas', 'var(--c2)']]) +
        '<div class="graf">' + gBarras(C.meses.map(fMes), [{ nombre: 'Iniciadas', valores: C.porMes.ini, color: PAL_PANT.c1 }, { nombre: 'Cerradas', valores: C.porMes.fin, color: PAL_PANT.c2 }]) + '</div>' +
        tablaV(['Mes', 'Iniciadas', 'Cerradas'], C.meses.map((m, i) => [fMesL(m), C.porMes.ini[i], C.porMes.fin[i]])) + '</div>' +
      '<div class="card"><h3>Tiempos de las tareas finalizadas <small>promedio en días, por mes de cierre</small></h3>' +
        '<div class="grid g3" style="margin-bottom:10px">' + tile('Resolución', C.resolProm === null ? '—' : fNum(C.resolProm)) + tile('Espera a terceros', C.esperaProm === null ? '—' : fNum(C.esperaProm)) + tile('Respuesta propia', C.propioProm === null ? '—' : fNum(C.propioProm)) + '</div>' +
        leyenda([['Respuesta propia', 'var(--c1)'], ['Espera a terceros', 'var(--c2)']]) +
        '<div class="graf">' + gBarras(C.meses.map(fMes), [{ nombre: 'Respuesta propia', valores: C.tiempos.map(x => x.propio), color: PAL_PANT.c1 }, { nombre: 'Espera a terceros', valores: C.tiempos.map(x => x.espera), color: PAL_PANT.c2 }], { apiladas: true, alto: 170, tipTotal: true }) + '</div>' +
        tablaV(['Mes', 'Tareas', 'Propia', 'Espera'], C.tiempos.map(x => [fMesL(x.m), x.n, fNum(x.propio), fNum(x.espera)])) + '</div>' +
      '<div class="card"><h3>Horas por frente</h3><div class="graf">' + gBarrasH(C.horasFrente.map(x => ({ label: x.label, valor: x.valor })), { extra: it => C.horas ? '(' + fPct(it.valor / C.horas) + ')' : '' }) + '</div></div>' +
      '<div class="card"><h3>Origen del pedido</h3><div class="graf">' + gBarrasH(C.origen.map(x => ({ label: x.label, valor: x.valor, color: FUERA_ROL.includes(x.label) ? PAL_PANT.c2 : PAL_PANT.c1 })), { extra: it => C.conOrigen.length ? '(' + fPct(it.valor / C.conOrigen.length) + ')' : '' }) + '</div>' +
        '<p class="nota" style="margin:6px 0 0">En naranja, lo que está fuera de tu rol.</p></div>' +
      '<div class="card"><h3>Bloqueos más frecuentes</h3><div class="graf">' + gBarrasH(C.bloqueos, { color: PAL_PANT.c2, extra: it => it.valor === 1 ? 'tarea' : 'tareas' }) + '</div></div>' +
      '<div class="card"><h3>Días esperando a cada área</h3><div class="graf">' + gBarrasH(C.esperaArea, { color: PAL_PANT.c2, extra: () => 'días' }) + '</div></div>' +
      '<div class="card"><h3>Impacto económico por mes <small>costo evitado + recupero</small></h3><div class="graf">' + gBarras(C.meses.map(fMes), [{ nombre: 'Impacto', valores: C.impactoMes, color: PAL_PANT.c1 }], { fmt: fPlataCorta, alto: 190 }) + '</div>' +
        tablaV(['Mes', 'Impacto'], C.meses.map((m, i) => [fMesL(m), fPlata(C.impactoMes[i])])) + '</div>' +
      '<div class="card"><h3>Nivel de intervención</h3><div class="graf">' + gBarrasH(C.interv, { extra: it => it.valor === 1 ? 'tarea' : 'tareas' }) + '</div><h3 style="margin-top:16px">Nivel de decisión</h3><div class="graf">' + gBarrasH(C.decis, { extra: it => it.valor === 1 ? 'tarea' : 'tareas' }) + '</div></div>' +
      '</div>' +
      '<div class="card" style="margin-top:14px"><h3>Reclamos frente a la línea base <small>' + (R.base.length ? 'línea base: ' + R.base.map(r => fMes(r[HR.mes])).join(', ') : 'marcá los primeros meses como línea base en Reclamos') + '</small></h3>' +
        tablaReclamos(R, false) +
        '<div class="grid g3" style="margin-top:14px">' + MET_REC.map(m => '<div><div class="nota" style="font-weight:700;margin-bottom:4px">' + m.l + '</div>' + leyenda([['Línea base', PAL_PANT.c2, true]]) + '<div class="graf">' +
          gLinea(R.serie.map(r => ({ m: r[HR.mes], v: m.f(r), base: r[HR.base] })).filter(x => x.v !== null), (R.metricas.find(x => x.k === m.k) || {}).base, { fmt: m.fmt }) + '</div></div>').join('') + '</div></div>';
    activarPeriodo($('#per', el), () => vPanel(el));
  }
  function tablaReclamos(R, papel) {
    if (!R.R.length) return '<p class="nota">Todavía no hay meses cargados en Reclamos.</p>';
    return '<table class="' + (papel ? '' : 'mini-t') + '"><thead><tr><th>Indicador</th><th class="num">Línea base (prom.)</th><th class="num">Promedio después</th><th class="num">Último mes</th><th class="num">Variación</th></tr></thead><tbody>' +
      R.metricas.map(m => '<tr><td>' + m.l + '</td><td class="num">' + (m.base === null ? '—' : m.fmt(m.base)) + '</td><td class="num">' + (m.prom === null ? '—' : m.fmt(m.prom)) + '</td><td class="num">' + (m.ultimo === null ? '—' : m.fmt(m.ultimo) + ' <span style="opacity:.7">(' + fMes(m.ultimoMes) + ')</span>') + '</td><td class="num ' + (papel ? '' : claseVar(m)) + '">' + (m.var === null ? '—' : pctTxt(m.var)) + '</td></tr>').join('') +
      '</tbody></table>';
  }

  /* ================= VISTA: Reclamos ================= */
  function vReclamos(el) {
    const R = S.d.Reclamos.slice().sort((a, b) => b[HR.mes].localeCompare(a[HR.mes]));
    const fallasTop = (function () { const m = {}; S.d.Fallas.forEach(f => { const k = (f[HF.modelo] || 'Sin modelo') + ' · ' + (f[HF.tipo] || 'Sin tipo'); m[k] = (m[k] || 0) + num(f[HF.cant] || 1); }); return Object.entries(m).map(([label, valor]) => ({ label, valor })).sort((a, b) => b.valor - a.valor).slice(0, 10); })();
    el.innerHTML = '<div class="acciones" style="margin:0 0 14px"><button class="btn prim" id="r-nuevo">+ Cargar un mes</button><span class="nota">Marcá como "línea base" los meses previos a tu intervención.</span></div>' +
      (R.length ? '<div class="card" style="padding:4px 8px"><table class="tabla"><thead><tr><th>Mes</th><th>Línea base</th><th class="num">Recibidos</th><th class="num">Garantía</th><th class="num">No garantía</th><th class="num">% garantía</th><th class="num">Tiempo prom.</th><th class="num">Reabiertos</th><th class="num">Pagado</th><th class="num">Fallas</th></tr></thead><tbody>' +
        R.map(r => { const g = num(r[HR.gar]), n = num(r[HR.nogar]); const nf = S.d.Fallas.filter(f => f[HF.mes] === r[HR.mes]).length;
          return '<tr data-mes="' + esc(r[HR.mes]) + '"><td><b>' + fMesL(r[HR.mes]) + '</b></td><td>' + (r[HR.base] ? '<span class="est" data-e="En espera">Línea base</span>' : '') + '</td><td class="num">' + fNum(r[HR.rec]) + '</td><td class="num">' + fNum(g) + '</td><td class="num">' + fNum(n) + '</td><td class="num">' + (g + n ? fPct(g / (g + n)) : '—') + '</td><td class="num">' + (r[HR.tiempo] === '' ? '—' : fNum(r[HR.tiempo])) + '</td><td class="num">' + fNum(r[HR.reab]) + '</td><td class="num">' + (r[HR.pagado] === '' ? '—' : fPlata(r[HR.pagado])) + '</td><td class="num">' + (nf || '') + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<div class="card vacio">Todavía no cargaste ningún mes.</div>') +
      '<div class="card" style="margin-top:14px"><h3>Fallas repetidas <small>modelo · tipo de falla, todos los meses</small></h3><div class="graf">' + gBarrasH(fallasTop, { color: PAL_PANT.c2, extra: () => 'casos' }) + '</div></div>';
    $('#r-nuevo', el).onclick = () => abrirMes(null);
    $$('tr[data-mes]', el).forEach(tr => tr.onclick = () => abrirMes(tr.dataset.mes));
  }
  function abrirMes(mes) {
    const r = mes ? S.d.Reclamos.find(x => x[HR.mes] === mes) : null;
    const sugerido = (function () { const ms = S.d.Reclamos.map(x => x[HR.mes]).sort(); return ms.length ? sumaMes(ms[ms.length - 1], 1) : sumaMes(hoy().slice(0, 7), -1); })();
    const v = r || { [HR.mes]: sugerido, [HR.base]: false };
    const n = (h, l) => '<div class="f"><label>' + (l || h) + '</label><input type="number" min="0" step="any" data-r="' + esc(h) + '" value="' + esc(v[h] === undefined ? '' : v[h]) + '"></div>';
    const fallas = mes ? S.d.Fallas.filter(f => f[HF.mes] === mes) : [];
    const c = abrirCajon('<header><div style="flex:1"><div class="id">Resumen mensual de reclamos</div><h2>' + (r ? fMesL(mes) : 'Cargar un mes') + '</h2></div><button class="x" data-cerrar aria-label="Cerrar">×</button></header>' +
      '<div class="cuerpo"><div class="sec"><div class="campos">' +
      '<div class="f"><label>Mes</label><input type="month" data-r="' + HR.mes + '" value="' + esc(v[HR.mes]) + '"' + (r ? ' disabled' : '') + '></div>' +
      '<div class="f"><label>Línea base</label><label style="display:flex;gap:8px;align-items:center;font-size:14.5px;color:var(--wa-ink);font-weight:600;padding:10px 0"><input type="checkbox" data-r="' + HR.base + '"' + (v[HR.base] ? ' checked' : '') + ' style="width:20px;height:20px"> Es un mes de antes de mi intervención</label></div>' +
      n(HR.rec) + n(HR.tiempo) + n(HR.gar) + n(HR.nogar) + n(HR.reab) + n(HR.pagado) +
      '<div class="f ancho"><label>' + HR.obs + '</label><textarea data-r="' + HR.obs + '">' + esc(v[HR.obs] || '') + '</textarea></div></div></div>' +
      (r ? '<div class="sec"><h4>Fallas repetidas del mes</h4>' + fallas.map(f => '<div class="espera" data-fila="' + f._fila + '" style="grid-template-columns:1.2fr 1.2fr .6fr auto"><div><b>' + esc(f[HF.modelo] || '—') + '</b></div><div>' + esc(f[HF.tipo] || '—') + '</div><div class="num">' + fNum(f[HF.cant]) + ' casos</div><button type="button" class="btn chico peligro" data-quitar-falla>Quitar</button>' + (f[HF.obs] ? '<div class="nota" style="grid-column:1/-1">' + esc(f[HF.obs]) + '</div>' : '') + '</div>').join('') +
        '<div class="campos" style="margin-top:8px" id="nueva-falla">' + campoHTML({ h: HF.modelo, tipo: 'abierta' }, '') + campoHTML({ h: HF.tipo, tipo: 'abierta' }, '') + campoHTML({ h: HF.cant, tipo: 'numero' }, 1) + campoHTML({ h: HF.obs, tipo: 'texto' }, '') + '</div>' +
        '<div class="acciones" style="margin-top:10px"><button type="button" class="btn chico" id="f-agregar">+ Agregar falla</button></div></div>' : '<p class="nota" style="margin-top:16px">Después de guardar el mes vas a poder cargar sus fallas repetidas.</p>') +
      '</div><footer><button class="btn prim" id="r-guardar">Guardar mes</button><span style="flex:1"></span>' + (r ? '<button class="btn peligro" id="r-borrar">Eliminar mes</button>' : '') + '</footer>');
    $('#r-guardar', c).onclick = async () => {
      const reg = {};
      $$('[data-r]', c).forEach(x => { reg[x.dataset.r] = x.type === 'checkbox' ? x.checked : x.value.trim(); });
      if (!reg[HR.mes]) { toast('Elegí el mes'); return; }
      if (!r && S.d.Reclamos.some(x => x[HR.mes] === reg[HR.mes])) { toast('Ese mes ya está cargado'); return; }
      const fila = r ? r._fila : filaNueva(S.d.Reclamos);
      if (await guardar(() => API.guardarFila('Reclamos', fila, reg, tiposDe('Reclamos')), 'Mes guardado')) abrirMes(reg[HR.mes]);
    };
    if (r) {
      $('#r-borrar', c).onclick = async () => {
        if (!confirm('¿Eliminar ' + fMesL(mes) + ' y sus fallas?')) return;
        cerrarCajon();
        await guardar(async () => { for (const fi of fallas.map(f => f._fila).sort((a, b) => b - a)) await API.borrarFila('Fallas', fi); await API.borrarFila('Reclamos', r._fila); }, 'Mes eliminado');
      };
      $('#f-agregar', c).onclick = async () => {
        const reg = leerCampos($('#nueva-falla', c)); reg[HF.mes] = mes;
        if (!reg[HF.modelo] && !reg[HF.tipo]) { toast('Completá el modelo o el tipo de falla'); return; }
        if (await guardar(async () => { await sumarNuevasOpciones(reg, [{ h: HF.modelo, tipo: 'abierta' }, { h: HF.tipo, tipo: 'abierta' }]); await API.guardarFila('Fallas', filaNueva(S.d.Fallas), reg, tiposDe('Fallas')); }, 'Falla agregada')) abrirMes(mes);
      };
      $$('[data-quitar-falla]', c).forEach(b => b.onclick = async () => {
        const fi = Number(b.closest('[data-fila]').dataset.fila);
        if (await guardar(() => API.borrarFila('Fallas', fi), 'Falla quitada')) abrirMes(mes);
      });
    }
  }

  /* ================= VISTA: Informe PDF ================= */
  const PREF = (k, d) => { try { return localStorage.getItem('taref_' + k) || d; } catch (e) { return d; } };
  const SETPREF = (k, v) => { try { localStorage.setItem('taref_' + k, v); } catch (e) {} };
  function vInforme(el) {
    if (!S.periodo) S.periodo = periodoPorDefecto();
    el.innerHTML = controlesPeriodo('per-inf') +
      '<div class="card" style="margin-bottom:16px"><div class="campos">' +
      '<div class="f"><label>Nombre</label><input id="i-nombre" value="' + esc(PREF('nombre', 'Guadalupe Flacco')) + '"></div>' +
      '<div class="f"><label>Puesto y área</label><input id="i-puesto" value="' + esc(PREF('puesto', 'Postventa · Stara Argentina')) + '"></div>' +
      '<div class="f ancho"><label>Comentarios y logros a destacar <span class="ayuda">(aparecen al final del informe)</span></label><textarea id="i-coment" style="min-height:96px">' + esc(PREF('coment', '')) + '</textarea></div></div>' +
      '<div class="acciones"><button class="btn prim" id="i-pdf">Descargar PDF</button><span class="nota">Se abre la ventana de impresión: elegí "Guardar como PDF".</span></div></div>' +
      '<div class="hoja" id="informe"></div>';
    const dibujar = () => { $('#informe', el).innerHTML = informeHTML(); };
    ['nombre', 'puesto', 'coment'].forEach(k => $('#i-' + k, el).addEventListener('input', e => { SETPREF(k, e.target.value); dibujar(); }));
    $('#i-pdf', el).onclick = () => { const t = document.title; document.title = 'Informe Taref ' + S.periodo.desde + ' a ' + S.periodo.hasta; window.print(); setTimeout(() => { document.title = t; }, 1000); };
    activarPeriodo($('#per-inf', el), () => vInforme(el));
    dibujar();
  }
  function informeHTML() {
    const C = calcular(S.periodo), P = PAL_PAPEL;
    const pctFuera = C.conOrigen.length ? C.fuera.length / C.conOrigen.length : null;
    const t = (l, v, d) => '<div class="t"><div class="l">' + l + '</div><div class="v">' + v + '</div>' + (d ? '<div class="d">' + d + '</div>' : '') + '</div>';
    const per = fMesL(S.periodo.desde) + (S.periodo.desde !== S.periodo.hasta ? ' a ' + fMesL(S.periodo.hasta) : '');
    const fr = [];
    fr.push((S.periodo.desde !== S.periodo.hasta ? 'Entre ' + fMesL(S.periodo.desde) + ' y ' + fMesL(S.periodo.hasta) : 'En ' + fMesL(S.periodo.desde)) + ' registré ' + C.iniciadas.length + ' tareas y proyectos nuevos y cerré ' + C.finalizadas.length + '.');
    if (pctFuera !== null) fr.push('El ' + fPct(pctFuera) + ' de las tareas activas del período (' + C.fuera.length + ' de ' + C.conOrigen.length + ') no forman parte de mi rol: fueron asignadas como extra o las propuse yo.');
    if (C.impacto.costo + C.impacto.recu > 0) fr.push('El impacto económico documentado suma ' + fPlata(C.impacto.costo + C.impacto.recu) + ' (costo evitado ' + fPlata(C.impacto.costo) + ' y recupero ' + fPlata(C.impacto.recu) + ').');
    if (C.decisiones) fr.push('Facilité ' + fNum(C.decisiones) + ' decisiones.');
    const sis = (C.interv.find(x => x.label === 'Sistémico') || {}).valor || 0, est = (C.decis.find(x => x.label === 'Estratégica') || {}).valor || 0;
    if (sis || est) fr.push(sis + ' tareas tuvieron una intervención sistémica y ' + est + ' implicaron decisiones estratégicas.');
    if (C.practicas.length) fr.push('Dejé ' + C.practicas.length + ' prácticas instaladas que siguen funcionando sin mi intervención.');
    if (C.resolProm !== null) fr.push('Las tareas finalizadas se resolvieron en ' + fNum(C.resolProm) + ' días en promedio, de los cuales ' + fNum(C.esperaProm) + ' fueron de espera a otras áreas.');
    const conImp = C.conImpacto.slice().sort((a, b) => b._impacto - a._impacto);
    const R = C.reclamos;
    return '<div class="cab"><div><h1>Informe de desempeño</h1><div class="quien"><b>' + esc(PREF('nombre', 'Guadalupe Flacco')) + '</b> · ' + esc(PREF('puesto', 'Postventa · Stara Argentina')) + '</div></div>' +
      '<div class="meta">Período: <b>' + per + '</b><br>Emitido el ' + fFecha(hoy()) + '</div></div>' +
      '<h2>Resumen</h2><p>' + fr.join(' ') + '</p>' +
      '<div class="tiles">' + t('Tareas iniciadas', C.iniciadas.length) + t('Tareas finalizadas', C.finalizadas.length) + t('Fuera de mi rol', pctFuera === null ? '—' : fPct(pctFuera)) + t('Impacto económico', fPlataCorta(C.impacto.costo + C.impacto.recu)) +
        t('Horas dedicadas', fNum(C.horas)) + t('Decisiones facilitadas', fNum(C.decisiones)) + t('Resolución promedio', C.resolProm === null ? '—' : fNum(C.resolProm) + ' días') + t('Espera a terceros', C.esperaProm === null ? '—' : fNum(C.esperaProm) + ' días', 'promedio por tarea') + '</div>' +
      '<h2>Volumen y distribución del trabajo</h2><div class="dos">' +
        '<div class="g"><h3>Tareas iniciadas y cerradas por mes</h3>' + leyenda([['Iniciadas', P.c1], ['Cerradas', P.c2]]) + '<div class="graf">' + gBarras(C.meses.map(fMes), [{ nombre: 'Iniciadas', valores: C.porMes.ini, color: P.c1 }, { nombre: 'Cerradas', valores: C.porMes.fin, color: P.c2 }], { pal: P, alto: 200, W: 380 }) + '</div></div>' +
        '<div class="g"><h3>Horas por frente</h3><div class="graf">' + gBarrasH(C.horasFrente, { pal: P, W: 380, ml: 130, mr: 80, fs: 11, max: 20, color: P.c1, extra: it => C.horas ? '(' + fPct(it.valor / C.horas) + ')' : '' }) + '</div></div>' +
        '<div class="g"><h3>Origen del pedido</h3><div class="graf">' + gBarrasH(C.origen.map(x => ({ label: x.label, valor: x.valor, color: FUERA_ROL.includes(x.label) ? P.c2 : P.c1 })), { pal: P, W: 380, ml: 130, mr: 80, fs: 11, max: 20, extra: it => C.conOrigen.length ? '(' + fPct(it.valor / C.conOrigen.length) + ')' : '' }) + '</div></div>' +
        '<div class="g"><h3>Bloqueos más frecuentes</h3><div class="graf">' + gBarrasH(C.bloqueos, { pal: P, W: 380, ml: 130, mr: 80, fs: 11, max: 20, color: P.c2, extra: it => it.valor === 1 ? 'tarea' : 'tareas' }) + '</div></div>' +
      '</div>' +
      (R.R.length ? '<h2>Reclamos frente a la línea base</h2>' + tablaReclamos(R, true) + (R.base.length ? '<p style="font-size:11.5px;color:#6b7a72">Línea base: ' + R.base.map(r => fMesL(r[HR.mes])).join(', ') + ' (antes de mi intervención).</p>' : '') : '') +
      (conImp.length ? '<h2>Impacto económico</h2><table><thead><tr><th>Tarea</th><th>Frente</th><th class="num">Costo evitado</th><th class="num">Recupero</th><th>Cómo se calculó</th></tr></thead><tbody>' +
        conImp.map(x => '<tr><td>' + esc(x[H.desc]) + '</td><td>' + esc(x[H.frente]) + '</td><td class="num">' + (num(x[H.costo]) ? fPlata(x[H.costo]) : '—') + '</td><td class="num">' + (num(x[H.recu]) ? fPlata(x[H.recu]) : '—') + '</td><td>' + esc(x[H.calc]) + '</td></tr>').join('') +
        '<tr><td colspan="2"><b>Total</b></td><td class="num"><b>' + fPlata(C.impacto.costo) + '</b></td><td class="num"><b>' + fPlata(C.impacto.recu) + '</b></td><td></td></tr></tbody></table>' : '') +
      (C.practicas.length ? '<h2>Prácticas instaladas</h2><table><thead><tr><th>Tarea</th><th>Entregable</th><th>Qué queda funcionando</th></tr></thead><tbody>' +
        C.practicas.map(x => '<tr><td>' + esc(x[H.desc]) + '</td><td>' + esc(x[H.entreg]) + '</td><td>' + esc(x[H.prac]) + '</td></tr>').join('') + '</tbody></table>' : '') +
      (C.entregables.length ? '<h2>Entregables</h2><p>' + C.entregables.map(x => esc(x.label) + ': <b>' + x.valor + '</b>').join(' · ') + '</p>' : '') +
      (PREF('coment', '').trim() ? '<h2>Comentarios</h2><div class="coment">' + esc(PREF('coment', '')) + '</div>' : '') +
      '<div class="pie">Datos registrados en Taref a partir de la planilla de seguimiento. Los tiempos de espera a terceros se miden desde que la tarea queda frenada por otra área hasta que responde.</div>';
  }

  /* ================= Login e inicio ================= */
  function mostrarLogin(msg) {
    $('#pantalla-app').classList.add('oculto'); $('#pantalla-login').classList.remove('oculto');
    $('#login-err').textContent = msg || API.errorRedir() || '';
  }
  function mostrarApp() { $('#pantalla-login').classList.add('oculto'); $('#pantalla-app').classList.remove('oculto'); cargar(); }
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-abrir]'); if (a) { e.preventDefault(); abrirTarea(a.dataset.abrir); return; }
    const n = e.target.closest('[data-ir]'); if (n) { ir(n.dataset.ir); return; }
    if (e.target.closest('[data-cerrar]') || e.target.id === 'scrim') cerrarCajon();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarCajon(); });
  $('#btn-login').onclick = () => { $('#login-err').textContent = ''; API.login().then(mostrarApp).catch(err => { $('#login-err').textContent = err.message; }); };
  $('#btn-login-alt').onclick = () => API.redireccion();
  $('#btn-salir').onclick = () => { API.logout(); S.d = null; mostrarLogin(); };
  $('#btn-recargar').onclick = () => cargar(true).then(() => toast('Datos actualizados'));
  $('#lnk-planilla').href = API.urlPlanilla();
  if (API.logueado()) mostrarApp(); else mostrarLogin();
})();
