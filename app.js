/* ═══════════════════════════════════════════════════════════
   PASAR CLIENTES — de la base vieja de la gestión a la nueva.
   · La base VIEJA solo se lee (únicamente pedidos GET). Nunca se le escribe.
   · Lo que revisás se guarda en este dispositivo y en una tabla
     provisoria de la base nueva (migra_avance), para seguir en la PC
     o en el teléfono. Nada se pasa a las tablas de verdad hasta
     "Subir todo".
   ═══════════════════════════════════════════════════════════ */

var VIEJA = { url: 'https://mcobunyyuahxtjkykfby.supabase.co', key: 'sb_publishable_BWiNB58kOu1NQOXbFZPbQw_N-BOcaDn' };   // clave pública (no es secreta)
var NUEVA = { url: 'https://jharcetzwyyispzkkfve.supabase.co', key: 'sb_publishable_1UNkmsVoaXuz8ZQNcsy9MA_g_CuBRq5' };
var CENTRO = [-34.81, -58.27];   // Florencio Varela, si un cliente no tiene punto

var D = { clientes: [], remitos: [], pagos: [], config: [], compras: [], gastos: [], tareas: [] };   // base vieja (memoria)
var AV = leerLS('pc_avance', {});      // { num: {estado, datos, actualizado} }
var PEND = leerLS('pc_pend', {});      // nums que faltan subir a migra_avance
var UI = { pest: 'clientes', filtro: 'pendiente', busca: '', sel: null };
var IDX = {};                          // índices calculados

/* ── utilidades ─────────────────────────────────────────── */
function leerLS(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
function guardarLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function plata(n) { return '$' + Math.round(+n || 0).toLocaleString('es-AR'); }
var _normM = new Map();
function norm(s) { s = String(s || ''); var v = _normM.get(s); if (v === undefined) { v = norm0(s); if (_normM.size < 50000) _normM.set(s, v); } return v; }
function norm0(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
function json(v) { if (v == null || v === '') return null; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return null; } }
function aviso(t, error) { var a = $('aviso'); a.textContent = t; a.className = 'aviso' + (error ? ' error' : ''); a.hidden = false; clearTimeout(aviso._t); aviso._t = setTimeout(function () { a.hidden = true; }, 3200); }
function dispositivo() { return /iPhone|Android/i.test(navigator.userAgent) ? 'teléfono' : 'compu'; }

/* dd/mm/aa, dd/mm/aaaa o aaaa-mm-dd → aaaa-mm-dd */
function iso(v) {
  if (!v) return null;
  var s = String(v).trim(), m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  var a = +m[3]; if (a < 100) a += 2000;
  return a + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
}
function fechaCorta(v) { var i = iso(v); return i ? i.slice(8) + '/' + i.slice(5, 7) + '/' + i.slice(2, 4) : '—'; }
function parecido(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if ((' ' + a + ' ').indexOf(' ' + b + ' ') !== -1 || (' ' + b + ' ').indexOf(' ' + a + ' ') !== -1) return .85;
  var ta = a.split(' '), tb = b.split(' '), comun = ta.filter(function (t) { return t.length > 2 && tb.indexOf(t) !== -1; }).length;
  return comun / Math.max(ta.length, tb.length);
}

/* ── sesiones y pedidos ─────────────────────────────────── */
function ses(base) { return leerLS('pc_ses_' + base, null); }
async function entrar(base, email, clave) {
  var b = base === 'vieja' ? VIEJA : NUEVA;
  var r = await fetch(b.url + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey: b.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email, password: clave })
  });
  var d = await r.json().catch(function () { return {}; });
  if (!r.ok) throw new Error(d.error_description || d.msg || 'No se pudo entrar');
  d.vence = Date.now() + (d.expires_in || 3600) * 1000;
  guardarLS('pc_ses_' + base, d);
}
async function token(base) {
  var s = ses(base), b = base === 'vieja' ? VIEJA : NUEVA;
  if (!s) throw new Error('Falta iniciar sesión en la base ' + base);
  if (Date.now() > s.vence - 60000) {
    var r = await fetch(b.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: b.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    });
    if (!r.ok) { localStorage.removeItem('pc_ses_' + base); throw new Error('Se cerró la sesión de la base ' + base); }
    s = await r.json(); s.vence = Date.now() + (s.expires_in || 3600) * 1000;
    guardarLS('pc_ses_' + base, s);
  }
  return s.access_token;
}
/* Base vieja: SOLO lectura. No existe otra función que le hable. */
async function leerVieja(tabla) {
  var filas = [], desde = 0;
  for (;;) {
    var r = await fetch(VIEJA.url + '/rest/v1/' + tabla + '?select=*&order=' + (tabla === 'config' ? 'key' : tabla === 'clientes' ? 'num' : 'id') + '.asc&limit=1000&offset=' + desde, {
      method: 'GET', headers: { apikey: VIEJA.key, Authorization: 'Bearer ' + await token('vieja') }
    });
    if (!r.ok) throw new Error('Base vieja (' + tabla + '): ' + r.status + ' ' + (await r.text()).slice(0, 120));
    var lote = await r.json();
    filas = filas.concat(lote);
    if (lote.length < 1000) return filas;
    desde += 1000;
  }
}
async function nueva(ruta, op) {
  op = op || {};
  var h = { apikey: NUEVA.key, Authorization: 'Bearer ' + await token('nueva'), 'Content-Type': 'application/json' };
  if (op.prefer) h.Prefer = op.prefer;
  var r = await fetch(NUEVA.url + '/rest/v1/' + ruta, { method: op.method || 'GET', headers: h, body: op.body ? JSON.stringify(op.body) : undefined });
  if (!r.ok) throw new Error('Base nueva: ' + r.status + ' ' + (await r.text()).slice(0, 200));
  var t = await r.text();
  return t ? JSON.parse(t) : null;
}

/* ── avance (local + tabla provisoria) ──────────────────── */
/* Los que ya estaban de baja en la gestión vieja no entran en "Por revisar": quedan en "De baja" */
function deBajaVieja(num) { var c = IDX.porNum && IDX.porNum[num]; return !!c && c.activo === false; }
function av(num) {
  var a = AV[num] || { estado: 'pendiente', datos: {} };
  return a.estado === 'pendiente' && deBajaVieja(num) ? { estado: 'baja', datos: a.datos, actualizado: a.actualizado } : a;
}
function cambiarAv(num, cambio) {
  var a = av(num);
  AV[num] = { estado: cambio.estado || a.estado, datos: Object.assign({}, a.datos, cambio.datos || {}), actualizado: new Date().toISOString() };
  PEND[num] = 1;
  guardarLS('pc_avance', AV); guardarLS('pc_pend', PEND);
  programarSync();
}
var _sync = null;
function programarSync() { clearTimeout(_sync); _sync = setTimeout(sincronizar, 1500); pintarSync(); }
function pintarSync(txt) {
  var n = Object.keys(PEND).length;
  $('sync').textContent = txt || (n ? (navigator.onLine ? 'Guardando ' + n + '…' : n + ' sin subir (sin señal)') : 'Todo guardado');
}
async function sincronizar() {
  if (!ses('nueva')) return;
  try {
    var nums = Object.keys(PEND);
    if (nums.length) {
      var filas = nums.map(function (n) { var a = AV[n]; return { num: +n, estado: a.estado, datos: a.datos, actualizado: a.actualizado, dispositivo: dispositivo() }; });
      await nueva('migra_avance?on_conflict=num', { method: 'POST', body: filas, prefer: 'resolution=merge-duplicates,return=minimal' });
      nums.forEach(function (n) { if (AV[n] && filas.find(function (f) { return f.num === +n; }).actualizado === AV[n].actualizado) delete PEND[n]; });
      guardarLS('pc_pend', PEND);
    }
    /* Traer lo que se hizo en el otro dispositivo */
    var remotas = await nueva('migra_avance?select=*');
    var cambio = false, cambioSel = false;
    remotas.forEach(function (f) {
      if (f.num < 0) return;
      var loc = AV[f.num];
      if (!loc || (f.actualizado > (loc.actualizado || '') && !PEND[f.num])) { AV[f.num] = { estado: f.estado, datos: f.datos || {}, actualizado: f.actualizado }; cambio = true; if (f.num === UI.sel) cambioSel = true; }
    });
    if (cambio) {
      guardarLS('pc_avance', AV); indexar();
      if (UI.pest === 'clientes' && $('lista')) {
        pintarLista();
        /* la ficha abierta solo se rearma si cambió en el otro dispositivo y no estás escribiendo en ella */
        var ae = document.activeElement;
        if (cambioSel && !(ae && ae.closest && ae.closest('.ficha'))) pintarFicha();
      } else pintar();
    }
    pintarSync();
  } catch (e) { pintarSync(navigator.onLine ? 'No se pudo guardar en la base: reintenta solo' : 'Sin señal: queda en el teléfono'); }
}
window.addEventListener('online', sincronizar);
document.addEventListener('visibilitychange', function () { if (!document.hidden) sincronizar(); });
setInterval(sincronizar, 60000);

/* ── datos del cliente ya corregido ─────────────────────── */
function rutaDe(c) { return json(c.ruta) || {}; }
function cliente(num) {
  var c = IDX.porNum[num]; if (!c) return null;
  var d = av(num).datos || {}, r = rutaDe(c), sl = separarLoc(d.loc != null ? d.loc : c.loc);
  return {
    num: c.num, num_str: provisorio(c.num), cod_viejo: c.num_str || '', fecha: c.fecha, created_at: c.created_at,
    local: nombreLocal(d.local != null ? d.local : c.local), duenio: titulo(d.duenio != null ? d.duenio : c.duenio),
    rubro: d.rubro != null ? rubroCanon(d.rubro) : (rubroCanon(c.rubro) || rubroDelNombre(d.local != null ? d.local : c.local)), dir: titulo(d.dir != null ? d.dir : c.dir), loc: sl.loc, partido: d.partido != null ? partidoCanon(d.partido) : sl.partido,
    tel: d.tel != null ? d.tel : c.tel, tel2: d.tel2 != null ? d.tel2 : c.tel2,
    horarios: Array.isArray(d.horarios) ? d.horarios : (Array.isArray(r.horarios) ? r.horarios : []), ruta_notas: d.ruta_notas != null ? d.ruta_notas : (r.notas || ''),
    exhibidores: d.exhibidores != null ? d.exhibidores : c.exhibidores, activo: c.activo !== false,
    avisar_antes: d.avisar_antes != null ? +d.avisar_antes : (+c.avisar_antes || 0), cierra: Array.isArray(d.cierra) ? d.cierra : (Array.isArray(r.cierra) ? r.cierra : []), aviso_aumento: c.aviso_aumento, aviso_aumento_fecha: c.aviso_aumento_fecha,
    lat: d.lat, lng: d.lng, punto: d.punto, punto_tipo: d.punto_tipo, grupo: titulo(d.grupo || '') || ''
  };
}
/* A qué cliente queda cada remito, con lo corregido a mano */
function duenoRemito(r) {
  var v = IDX.vinculo[r.id];
  if (v !== undefined) return v;                 // null = sin cliente a propósito
  return r.cliente_num != null && IDX.porNum[r.cliente_num] ? r.cliente_num : null;
}
function remitosDe(num) { return (IDX.remPor[num] || []).slice(); }
function partes(r) {
  var arr = json(r.pagos_detalle);
  if (Array.isArray(arr) && arr.length) return arr.map(function (p) { return { tipo: p.tipo || 'sin_definir', monto: +p.monto || 0, vieja: false }; });
  var t = +r.total || 0, m2 = +r.pago2_monto || 0;
  if (r.pago2_tipo && m2 > 0 && m2 < t) return [{ tipo: r.pago || 'sin_definir', monto: t - m2, vieja: !!r.saldado }, { tipo: r.pago2_tipo, monto: m2, vieja: false }];
  return [{ tipo: r.pago || 'sin_definir', monto: t, vieja: !!r.saldado }];
}
function deuda(r) { return partes(r).reduce(function (s, p) { return s + (p.tipo === 'deuda' && !p.vieja ? p.monto : 0); }, 0); }
/* Contra el nombre nuevo y el de la base vieja: cambiar el nombre no tiene que marcar remitos como ajenos */
function parecidoCli(nombre, num) { return Math.max(parecido(nombre, cliente(num).local), parecido(nombre, IDX.porNum[num].local)); }
function posibles(num) {
  var c = cliente(num);
  return IDX.sueltos.filter(function (r) { return duenoRemito(r) == null && IDX.vinculo[r.id] !== null && parecido(r.cliente_nombre, c.local) >= .6; });
}
function problemas(num) {
  var c = cliente(num), p = [];
  if (!norm(c.local)) p.push('No tiene nombre');
  if (!norm(c.dir)) p.push('No tiene dirección');
  if (!c.partido) p.push('No tiene partido');
  if (!String(c.tel || '').replace(/\D/g, '')) p.push('No tiene teléfono');
  if (c.lat == null) p.push('No tiene punto en el mapa');
  var tl = telefonos(num); if (tl.ultimo && !tl.ultimo.ficha) p.push('En el último remito usó otro teléfono: ' + tl.ultimo.tel);
  var dup = IDX.dups[num]; if (dup) p.push('Puede estar repetido con ' + dup.map(function (n) { return provisorio(n) + ' ' + cliente(n).local; }).join(', '));
  var pos = posibles(num).length; if (pos) p.push(pos + (pos === 1 ? ' remito sin cliente parece' : ' remitos sin cliente parecen') + ' de este cliente');
  var raros = remitosDe(num).filter(function (r) { return parecidoCli(r.cliente_nombre, num) < .5; }).length;
  if (raros) p.push(raros + (raros === 1 ? ' remito tiene' : ' remitos tienen') + ' otro nombre');
  return p;
}

function indexar() {
  IDX.porNum = {}; D.clientes.forEach(function (c) { IDX.porNum[c.num] = c; });
  IDX.vinculo = {};   // remito id → num (o null)
  Object.keys(AV).forEach(function (n) {
    var d = AV[n].datos || {};
    (d.agregar || []).forEach(function (id) { IDX.vinculo[id] = +n; });
    (d.quitar || []).forEach(function (id) { if (IDX.vinculo[id] === undefined) IDX.vinculo[id] = null; });
  });
  IDX.remPor = {};
  D.remitos.forEach(function (r) { var d = duenoRemito(r); if (d != null) (IDX.remPor[d] = IDX.remPor[d] || []).push(r); });
  IDX.sueltos = D.remitos.filter(function (r) { return r.cliente_num == null || !IDX.porNum[r.cliente_num]; });
  /* Posibles repetidos: mismo nombre y misma dirección */
  var vistos = {}; IDX.dups = {};
  D.clientes.forEach(function (c) {
    var k = norm(c.local) + '|' + norm(c.dir).replace(/\D/g, '');
    if (!norm(c.local)) return;
    (vistos[k] = vistos[k] || []).push(c.num);
  });
  Object.keys(vistos).forEach(function (k) { var l = vistos[k]; if (l.length > 1) l.forEach(function (n) { IDX.dups[n] = l.filter(function (x) { return x !== n; }); }); });
  IDX.orden = D.clientes.slice().sort(function (a, b) {
    return norm(nombreLocal(a.local)).localeCompare(norm(nombreLocal(b.local)), 'es') || a.num - b.num;
}).map(function (c) { return c.num; });
}

/* ── pantallas ──────────────────────────────────────────── */
function pintar() {
  if (!IDX.porNum) return;
  document.querySelectorAll('#pestanas button').forEach(function (b) { b.classList.toggle('activa', b.dataset.p === UI.pest); });
  document.body.classList.toggle('en-ficha', UI.pest === 'clientes' && UI.sel != null && UI.movil);
  if (UI.pest === 'clientes') pintarClientes();
  else if (UI.pest === 'sueltos') pintarSueltos();
  else pintarSubir();
}

function pintarLogin() {
  var sv = ses('vieja'), sn = ses('nueva');
  $('app').innerHTML = '<div class="caja">' +
    '<div class="tarjeta"><h2>1 · Base nueva</h2><p>Con tu usuario de la base nueva. Ahí se guarda lo que vas revisando, para seguir en la compu o en el teléfono.</p>' +
    (sn ? '<div class="ok-linea">✓ Sesión iniciada</div>' :
      '<label class="campo"><span>Email</span><input id="en" type="email" autocomplete="username"></label>' +
      '<label class="campo"><span>Contraseña</span><input id="cn" type="password" autocomplete="current-password"></label>' +
      '<button class="btn prim" onclick="login(\'nueva\')">Entrar</button>') + '</div>' +
    '<div class="tarjeta"><h2>2 · Base vieja (solo se lee)</h2><p>Con el usuario de siempre de la gestión. Esta página nunca le cambia nada.</p>' +
    (sv ? '<div class="ok-linea">✓ Sesión iniciada</div>' :
      (VIEJA.key ? '' : '<label class="campo"><span>Clave pública de la base vieja (Supabase → Settings → API Keys → Publishable key). Se pega una sola vez.</span><input id="kv" autocomplete="off"></label>') +
      '<label class="campo"><span>Email</span><input id="ev" type="email" autocomplete="username"></label>' +
      '<label class="campo"><span>Contraseña</span><input id="cv" type="password" autocomplete="current-password"></label>' +
      '<button class="btn prim" onclick="login(\'vieja\')"' + (sn ? '' : ' disabled') + '>Entrar</button>') + '</div></div>';
}
async function login(base) {
  try {
    if (base === 'vieja' && !VIEJA.key) {
      VIEJA.key = $('kv').value.trim();
      if (!VIEJA.key) return aviso('Falta la clave pública de la base vieja', true);
    }
    await entrar(base, $(base === 'vieja' ? 'ev' : 'en').value.trim(), $(base === 'vieja' ? 'cv' : 'cn').value);
    if (base === 'vieja') {   // la clave pública queda en la tabla provisoria, así el otro dispositivo no la pide
      guardarLS('pc_clave_vieja', VIEJA.key);
      await nueva('migra_avance?on_conflict=num', { method: 'POST', body: [{ num: -1, estado: 'ajustes', datos: { clave_vieja: VIEJA.key }, dispositivo: dispositivo() }], prefer: 'resolution=merge-duplicates,return=minimal' });
    }
    arrancar();
  } catch (e) { aviso(e.message, true); }
}

async function arrancar() {
  VIEJA.key = VIEJA.key || leerLS('pc_clave_vieja', '');
  if (ses('nueva') && !VIEJA.key) {
    try { var aj = await nueva('migra_avance?num=eq.-1&select=datos'); if (aj[0] && aj[0].datos.clave_vieja) { VIEJA.key = aj[0].datos.clave_vieja; guardarLS('pc_clave_vieja', VIEJA.key); } } catch (e) {}
  }
  if (!ses('nueva') || !ses('vieja')) return pintarLogin();
  $('app').innerHTML = '<div class="cargando">Leyendo la base vieja… (solo lectura)</div>';
  try {
    var t = ['clientes', 'remitos', 'pagos', 'config', 'compras', 'gastos', 'tareas'];
    var res = await Promise.all(t.map(function (x) { return leerVieja(x); }));
    t.forEach(function (x, i) { D[x] = res[i]; });
  } catch (e) {
    $('app').innerHTML = '<div class="caja"><div class="tarjeta"><h2>No se pudo leer la base vieja</h2><p>' + esc(e.message) + '</p>' +
      '<button class="btn" onclick="salir()">Volver a iniciar sesión</button></div></div>';
    return;
  }
  $('pestanas').hidden = false;
  indexar();
  await sincronizar();
  pintar();
}
function salir() { localStorage.removeItem('pc_ses_vieja'); localStorage.removeItem('pc_ses_nueva'); location.reload(); }

/* Clientes */
var FILTROS = [['pendiente', 'Por revisar'], ['problemas', 'Con avisos'], ['revisar', 'A revisar'], ['aprobado', 'Aprobados'], ['baja', 'De baja'], ['todos', 'Todos']];
function visibles() {
  var b = norm(UI.busca);
  return IDX.orden.filter(function (n) {
    var e = av(n).estado, c = cliente(n);
    if (UI.filtro === 'problemas') { if (e !== 'pendiente' || !problemas(n).length) return false; }
    else if (UI.filtro !== 'todos' && e !== UI.filtro) return false;
    if (b) { var txt = norm([c.local, c.dir, c.loc, c.partido, c.num_str, c.cod_viejo, c.tel, c.duenio, c.grupo].join(' ')); if (txt.indexOf(b) === -1) return false; }
    return true;
  });
}
function pintarClientes() {
  var cuenta = { pendiente: 0, aprobado: 0, revisar: 0, baja: 0 };
  IDX.orden.forEach(function (n) { cuenta[av(n).estado]++; });
  var hechos = cuenta.aprobado + cuenta.baja, total = IDX.orden.length;
  var lista = visibles();
  if (!$('lista')) {
    $('app').innerHTML = '<div class="dos"><section class="lista-col"><div class="lista-cab">' +
      '<input id="busca" type="search" placeholder="Buscar nombre, dirección, teléfono o número" oninput="UI.busca=this.value;pintarLista()">' +
      '<div class="chips" id="chips"></div><div class="progreso" id="prog"></div></div><div class="lista" id="lista"></div></section>' +
      '<section class="ficha-col" id="ficha-col"></section></div>';
    $('busca').value = UI.busca;
  }
  $('chips').innerHTML = FILTROS.map(function (f) {
    var n = f[0] === 'todos' ? total : f[0] === 'problemas' ? '' : cuenta[f[0]];
    return '<button class="chip' + (UI.filtro === f[0] ? ' activa' : '') + '" onclick="UI.filtro=\'' + f[0] + '\';pintarClientes()">' + f[1] + (n !== '' ? ' · ' + n : '') + '</button>';
  }).join('');
  $('prog').innerHTML = hechos + ' de ' + total + ' revisados' + (cuenta.revisar ? ' · ' + cuenta.revisar + ' a revisar' : '') +
    '<div class="barra-prog"><i style="width:' + (total ? hechos / total * 100 : 0) + '%"></i></div>';
  pintarLista(lista);
  pintarFicha();
}
function pintarLista(lista) {
  lista = lista || visibles();
  var tope = 300;
  $('lista').innerHTML = lista.length ? lista.slice(0, tope).map(function (n) {
    var c = cliente(n), e = av(n).estado, pr = e === 'pendiente' ? problemas(n) : [];
    return '<button class="item' + (UI.sel === n ? ' sel' : '') + '" onclick="abrir(' + n + ')">' +
      '<div class="l1"><span class="punto ' + e + '"></span>' + esc(c.local || '(sin nombre)') + ' <span class="cod">' + esc(c.num_str) + '</span></div>' +
      '<div class="l2">' + (c.grupo ? esc(c.grupo) + ' · ' : '') + esc([c.dir, c.loc, c.partido !== c.loc ? c.partido : ''].filter(Boolean).join(', ') || 'Sin dirección') + '</div>' +
      (pr.length ? '<div class="marcas">' + pr.slice(0, 3).map(function (p) { return '<span class="m">' + esc(p) + '</span>'; }).join('') + '</div>' : '') +
      '</button>';
  }).join('') + (lista.length > tope ? '<div class="vacio">Y ' + (lista.length - tope) + ' más: buscá para encontrarlos.</div>' : '')
    : '<div class="vacio">No hay clientes en esta lista.</div>';
}
function abrir(n) { UI.sel = n; UI.movil = innerWidth <= 860; pintar(); if (UI.movil) scrollTo(0, 0); }
function volverLista() { UI.sel = null; pintar(); }

var MAPA = null, PIN = null;
var FICHA_DE = null;
function pintarFicha() {
  var col = $('ficha-col');
  var tarjMapa = MAPA && FICHA_DE === UI.sel && UI.sel != null ? col.querySelector('.t-mapa') : null, arriba = col.scrollTop, arribaV = scrollY;
  if (tarjMapa) tarjMapa.remove();
  else if (MAPA) { MAPA.remove(); MAPA = null; }
  FICHA_DE = UI.sel;
  if (UI.sel == null) { col.innerHTML = '<div class="vacio">Elegí un cliente de la lista.</div>'; return; }
  var n = UI.sel, c = cliente(n), a = av(n), pr = problemas(n), rem = remitosDe(n), pos = posibles(n);
  rem.sort(function (x, y) { return (iso(y.fecha) || '').localeCompare(iso(x.fecha) || '') || y.id - x.id; });
  var deudaT = rem.reduce(function (s, r) { return s + deuda(r); }, 0);
  var ultimo = rem[0];
  function lista(k, et, ops) {
    var v = c[k] == null ? '' : String(c[k]);
    if (v && ops.indexOf(v) === -1) ops = ops.concat([v]);
    return '<label class="campo"><span>' + et + '</span><select onchange="elegir(\'' + k + '\',this)">' +
      '<option value=""' + (v ? '' : ' selected') + '>—</option>' +
      ops.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') +
      '<option value="__otro">+ Otro…</option></select></label>';
  }
  function campo(k, et, tipo) { return '<label class="campo"><span>' + et + '</span><input data-k="' + k + '" ' + (tipo ? 'type="' + tipo + '" ' : '') + 'value="' + esc(c[k]) + '" onchange="editar(\'' + k + '\',this.value)"' + (k === 'local' || k === 'duenio' ? ' autocapitalize="words"' : '') + '></label>'; }
  col.innerHTML = '<div class="ficha">' +
    '<button class="btn chico volver" onclick="volverLista()">‹ Volver a la lista</button>' +
    '<h1>' + esc(c.local || '(sin nombre)') + '</h1>' +
    '<div class="sub">Cliente provisorio <b>' + esc(c.num_str) + '</b>' + (c.cod_viejo ? ' · antes ' + esc(c.cod_viejo) : '') + ' · alta ' + fechaCorta(c.fecha || c.created_at) +
      ' &nbsp;<span class="estado ' + a.estado + '">' + { pendiente: 'Por revisar', aprobado: 'Aprobado', revisar: 'A revisar', baja: 'De baja' }[a.estado] + '</span>' +
      (c.activo ? '' : ' <span class="estado">Inactivo en la gestión</span>') + '</div>' +
    (pr.length ? '<div class="problemas"><b>Para mirar:</b><ul>' + pr.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></div>' : '') +
    anotacionesHTML(c, rem) +
    '<div class="tarjeta"><h2>Datos</h2>' +
      '<div class="fila">' + lista('rubro', 'Rubro', opcionesRubro()) + campo('duenio', 'Dueño/a') + '</div>' +
      campo('local', 'Nombre del local') + botonRubro(c) +
      '<label class="campo"><span>Dirección <small>· se llena con el pin; si la corregís, el pin no se mueve</small></span>' +
        '<div class="con-boton"><input id="dir" value="' + esc(c.dir) + '" onchange="editar(\'dir\',this.value)">' +
        '<button class="btn chico" onclick="buscarDir(' + n + ')">Ubicar en el mapa</button>' +
        '<button class="btn chico" onclick="dirDelPinYa()">Usar la del pin</button></div></label>' +
      '<div class="fila">' + auto('loc', 'Localidad', opciones('loc')) + auto('partido', 'Partido', opciones('partido')) + '</div>' +
      grupoHTML(n) +
      horariosHTML(c) + '<div class="fila">' + cierraHTML(c) + avisarHTML(c) + '</div>' +
      '<div class="fila">' + campo('tel', 'Teléfono', 'tel') + campo('tel2', 'Otro teléfono', 'tel') + '</div>' + telefonosHTML(n) +
      '<div class="fila fila-exh">' + lista('exhibidores', 'Exhibidores', ['0', '1', '2', '3', '4']) + campo('ruta_notas', 'Notas de la ruta') + '</div>' +
    '</div>' +
    '<div class="tarjeta t-mapa"><h2>En el mapa</h2>' +
      '<div class="busca-mapa"><input id="busca-mapa" type="search" placeholder="Buscar una dirección (ej: Av. Calchaquí 1234, Quilmes)" autocomplete="off" oninput="buscaMapa(this.value)" onkeydown="teclaMapa(event)" onblur="setTimeout(cerrarBuscaMapa,200)">' +
      '<div class="sugs" id="sugs-mapa" hidden></div></div>' +
      '<div class="mapa-pie" style="margin:-2px 0 8px"><button class="btn chico" onclick="buscarEnGoogle(' + n + ')">Buscar en Google Maps</button></div>' +
      '<div class="mapa" id="mapa"></div>' +
      '<div class="mapa-pie"><span id="pie-txt">' + textoPunto(c) + '</span></div>' +
      '<label class="campo" style="margin-top:8px"><span>Coordenadas (se guardan en la ficha). Podés pegar las de Google Maps o un link de Google Maps.</span>' +
        '<input id="coords" inputmode="decimal" value="' + (c.lat != null ? c.lat + ', ' + c.lng : '') + '" placeholder="-34.8123, -58.2765" onchange="pegarCoords(' + n + ',this.value)"></label>' +
      '<div class="mapa-pie"><button class="btn chico" onclick="buscarDir(' + n + ')">Buscar por la dirección</button>' +
        '<a class="btn chico" target="_blank" rel="noopener" href="' + urlGoogle(c) + '">Abrir en Google Maps</a>' +
        '<button class="btn chico" onclick="verCalle(' + n + ')"' + (c.lat != null ? '' : ' disabled') + '>Ver la fachada (Street View)</button></div></div>' +
    '<div class="tarjeta"><h2>Remitos</h2>' +
      '<div class="resumen"><span><b>' + rem.length + '</b> remitos</span><span>Debe <b style="color:' + (deudaT ? 'var(--warn)' : 'inherit') + '">' + plata(deudaT) + '</b></span>' +
      (ultimo ? '<span>Último: <b>' + fechaCorta(ultimo.fecha) + '</b></span>' : '') + '</div>' +
      (rem.length ? rem.map(function (r) { return filaRemito(r, n); }).join('') : '<div class="vacio" style="padding:10px">No tiene remitos.</div>') +
    '</div>' +
    (pos.length ? '<div class="tarjeta"><h2>Remitos sin cliente que parecen de acá</h2><p>Tienen un nombre parecido. Si son de este cliente, vinculalos.</p>' +
      pos.map(function (r) { return filaRemito(r, n, true); }).join('') +
      '<div style="margin-top:8px"><button class="btn chico" onclick="vincularTodos(' + n + ')">Son todos de este cliente</button></div></div>' : '') +
  '</div>' +
  '<div class="acciones">' +
    '<button class="btn" onclick="marcar(' + n + ',\'revisar\')">A revisar</button>' +
    '<button class="btn" onclick="marcar(' + n + ',\'baja\')">De baja</button>' +
    '<button class="btn ok" onclick="marcar(' + n + ',\'aprobado\')">Está bien · siguiente</button>' +
  '</div>';
  if (tarjMapa) {
    col.querySelector('.t-mapa').replaceWith(tarjMapa);
    col.scrollTop = arriba; if (UI.movil) scrollTo(0, arribaV);
    var pt = $('pie-txt'); if (pt) pt.textContent = textoPunto(c);
  } else pintarMapa(n);
}
function filaRemito(r, n, posible) {
  var prods = json(r.productos), u = +r.unidades || (Array.isArray(prods) ? prods.reduce(function (s, p) { return s + (+p.cant || 0); }, 0) : 0);
  var mot = { sin_ventas: 'No vendió', cerrado: 'Estaba cerrado', retiro_exhibidor: 'Retiró el exhibidor', realizada: 'Visita' }[r.motivo];
  var d = deuda(r), otroNombre = !posible && parecidoCli(r.cliente_nombre, n) < .5;
  return '<div class="remito"><span class="f">' + fechaCorta(r.fecha || r.created_at) + '</span>' +
    '<span class="d">' + (mot || (u + ' u.')) + ' · ' + esc(partes(r).filter(function (p) { return p.monto > 0; }).map(function (p) { return p.tipo; }).join(' + ') || '—') +
      '<small>' + (otroNombre || posible ? 'A nombre de “' + esc(r.cliente_nombre) + '”' : '') + (r.notas ? ' ' + esc(r.notas) : '') + '</small></span>' +
    '<span class="t">' + totalRemito(r) + (d ? '<span class="deuda">debe ' + plata(d) + '</span>' : '') + '</span>' +
    '<button class="btn chico" onclick="verRemito(' + r.id + ')">Ver</button>' +
    (posible ? '<button class="btn chico" onclick="vincular(' + r.id + ',' + n + ')">Es de acá</button>'
      : otroNombre ? '<button class="btn chico" onclick="desvincular(' + r.id + ',' + n + ')">No es de acá</button>' : '') +
    '</div>';
}
function pintarMapa(n) {
  if (typeof L === 'undefined') { $('mapa').innerHTML = '<div class="vacio">El mapa necesita internet.</div>'; return; }
  var c = cliente(n), hay = c.lat != null;
  MAPA = L.map('mapa', { zoomControl: true }).setView(hay ? [c.lat, c.lng] : CENTRO, hay ? 17 : 12);
  var calles = L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', { maxZoom: 21, subdomains: ['mt0', 'mt1', 'mt2', 'mt3'], attribution: '© Google Maps', className: 'capa-calles' });
  var sat = L.tileLayer('https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { maxZoom: 21, subdomains: ['mt0', 'mt1', 'mt2', 'mt3'], attribution: '© Google Maps' });
  (leerLS('pc_capa', 'calles') === 'sat' ? sat : calles).addTo(MAPA);
  L.control.layers({ 'Calles': calles, 'Satélite': sat }, null, { position: 'topright' }).addTo(MAPA);
  MAPA.on('baselayerchange', function (e) { guardarLS('pc_capa', e.name === 'Satélite' ? 'sat' : 'calles'); });
  if (hay) ponerPin(n, c.lat, c.lng);
  MAPA.on('click', function (e) { guardarPunto(n, e.latlng.lat, e.latlng.lng, 'manual'); ponerPin(n, e.latlng.lat, e.latlng.lng); dirDelPin(n, e.latlng.lat, e.latlng.lng); });
  if (typeof L !== 'undefined') setTimeout(function () { if (MAPA) MAPA.invalidateSize(); }, 50);
  /* El mapa arranca en la dirección de la ficha: si no tiene punto, o si el punto automático
     se buscó con otra dirección (o con el buscador viejo), se busca de nuevo. El puesto a mano no se toca. */
  var dd = av(n).datos;
  if (c.dir && (hay ? c.punto !== 'manual' && dd.dir_buscada !== c.dir : !dd.sin_resultado)) buscarDir(n, true);
  else if (!hay) centrarEnLoc(n);
}
/* Sin punto ni dirección encontrada: al menos mostrar la localidad */
async function centrarEnLoc(n) {
  var c = cliente(n); if (!c.loc && !c.partido) return;
  try {
    var r = await fetch('https://photon.komoot.io/api/?limit=1&bbox=-59.6,-35.4,-57.6,-34.2&q=' + encodeURIComponent([c.loc, c.partido !== c.loc ? c.partido : '', 'Buenos Aires'].filter(Boolean).join(', ')));
    var f = ((await r.json()).features || [])[0];
    if (f && UI.sel === n && MAPA && cliente(n).lat == null) MAPA.setView([f.geometry.coordinates[1], f.geometry.coordinates[0]], 15);
  } catch (e) {}
}
function ponerPin(n, lat, lng) {
  if (PIN && MAPA && MAPA.hasLayer(PIN)) MAPA.removeLayer(PIN);
  PIN = L.marker([lat, lng], { draggable: true }).addTo(MAPA);
  PIN.on('dragend', function () { var p = PIN.getLatLng(); guardarPunto(n, p.lat, p.lng, 'manual'); dirDelPin(n, p.lat, p.lng); PIN.openPopup(); });
  PIN.bindPopup('<button class="btn chico prim" onclick="verCalle(' + n + ')">Ver la fachada</button>', { closeButton: false, autoClose: false, closeOnClick: false, className: 'pop-fachada' }).openPopup();
}
function guardarPunto(n, lat, lng, origen, callado) {
  lat = +(+lat).toFixed(6); lng = +(+lng).toFixed(6);
  cambiarAv(n, { datos: { lat: lat, lng: lng, punto: origen, sin_resultado: false, punto_tipo: null, dir_buscada: origen === 'auto' ? cliente(n).dir : null } });
  if (UI.sel === n) {
    var ci = $('coords'); if (ci) ci.value = lat + ', ' + lng;
    var pt = $('pie-txt'); if (pt) pt.textContent = textoPunto(cliente(n));
    var sv = document.querySelector('[onclick^="verCalle"]'); if (sv) sv.disabled = false;
  }
  if (origen === 'manual' && !callado) aviso('Coordenadas guardadas');
}
function textoPunto(c) {
  return c.lat == null ? 'Sin punto: tocá el mapa donde está el local, buscalo por la dirección o pegá las coordenadas.'
    : (c.punto === 'manual' ? 'Punto puesto a mano' : 'Punto buscado por la dirección') + (c.punto_tipo && TIPO_TXT[c.punto_tipo] ? ' · ' + TIPO_TXT[c.punto_tipo] : '') + '. Si está mal, arrastralo.';
}
function urlGoogle(c) {
  if (c.lat != null) return 'https://www.google.com/maps/search/?api=1&query=' + c.lat + ',' + c.lng;
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([c.dir, c.loc, c.partido, 'Buenos Aires'].filter(Boolean).join(', '));
}
/* Acepta "-34.81, -58.27", links de Google Maps (@lat,lng · q=lat,lng · !3dlat!4dlng) */
function leerCoords(t) {
  t = String(t || '').trim();
  var m = t.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || t.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/) ||
          t.match(/[?&](?:q|query|ll|cbll|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i) || t.match(/^(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  var lat = +m[1], lng = +m[2];
  if (lat > -56 && lat < -21 && lng > -74 && lng < -53) return [lat, lng];   // dentro de Argentina
  return null;
}
async function pegarCoords(n, t) {
  if (!String(t).trim()) return;
  aviso('Leyendo…');
  try { aplicarResultado(n, await entender(t, cliente(n))); } catch (e) { aviso('No se pudo leer (¿sin señal?)', true); }
}
function verCalle(n) {
  var c = cliente(n); if (c.lat == null) return;
  var fondo = document.createElement('div');
  fondo.className = 'sv-fondo';
  fondo.innerHTML = '<div class="sv-caja"><div class="sv-cab"><b>' + esc(c.local) + '</b><button class="btn chico" id="sv-cerrar">Cerrar</button></div>' +
    '<iframe src="https://maps.google.com/maps?layer=c&cbll=' + c.lat + ',' + c.lng + '&cbp=11,0,0,0,0&output=svembed" allowfullscreen loading="lazy"></iframe></div>';
  document.body.appendChild(fondo);
  function cerrar() { fondo.remove(); }
  fondo.addEventListener('click', function (e) { if (e.target === fondo) cerrar(); });
  $('sv-cerrar').onclick = cerrar;
}
/* Google Maps dentro de la página (provisorio, sin clave de Google).
   Google no deja leer nada de su ventana, así que las sugerencias y las coordenadas salen de
   OpenStreetMap y Google muestra el pin justo en esas coordenadas: lo que ves es lo que se guarda. */
var GM = { n: null, t: null, l: [], i: -1, q: '', elegido: null };
function buscarEnGoogle(n) {
  if ($('g-fondo')) cerrarGoogle();
  var c = cliente(n), q = ($('busca-mapa') && $('busca-mapa').value.trim()) || [c.dir, c.loc, c.partido !== c.loc ? c.partido : ''].filter(Boolean).join(', ');
  GM = { n: n, t: null, l: [], i: -1, q: '', elegido: null };
  var fondo = document.createElement('div'); fondo.className = 'sv-fondo'; fondo.id = 'g-fondo';
  fondo.innerHTML = '<div class="sv-caja g-caja"><div class="sv-cab g-cab"><b>' + esc(c.local) + '</b>' +
    '<div class="g-busca"><input id="g-q" type="search" autocomplete="off" value="' + esc(q) + '" placeholder="Escribí la dirección" oninput="gSugerir(this.value)" onkeydown="gTecla(event)" onblur="setTimeout(gCerrarSugs,200)">' +
    '<div class="sugs" id="g-sugs" hidden></div></div>' +
    '<button class="btn chico" onclick="cerrarGoogle()">Cerrar</button></div>' +
    '<iframe id="g-frame" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>' +
    '<div class="g-pie"><span id="g-texto">Elegí una sugerencia o apretá Enter.</span><span class="g-bots">' +
    '<button class="btn" id="g-ver" onclick="gVerGoogle()">Ver qué encuentra Google</button>' +
    '<button class="btn" id="g-calle" onclick="gVerCalle()" disabled>Ver la fachada</button>' +
    '<button class="btn ok" id="g-usar" onclick="gUsar()" disabled>Usar este pin y esta dirección</button></span></div></div>';
  document.body.appendChild(fondo);
  fondo.addEventListener('click', function (e) { if (e.target === fondo) cerrarGoogle(); });
  if (c.lat != null) gMostrar({ pos: [c.lat, c.lng], dir: c.dir, loc: c.loc, partido: c.partido, actual: true });
  else if (q) gBuscarTexto(q);
  $('g-q').focus();
}
function gSugerir(q) {
  clearTimeout(GM.t); GM.q = q;
  if (pareceLink(q)) { gCerrarSugs(); GM.t = setTimeout(function () { gBuscarTexto(q); }, 300); return; }
  if (q.trim().length < 3) { gCerrarSugs(); return; }
  GM.t = setTimeout(async function () {
    try { var l = await sugerencias(q); if (GM.q !== q) return; GM.l = l; GM.i = -1; gPintarSugs(); } catch (e) {}
  }, 250);
}
function gPintarSugs() {
  var b = $('g-sugs'); if (!b) return;
  b.hidden = !GM.l.length;
  b.innerHTML = GM.l.map(function (s, i) { return '<button type="button" class="' + (i === GM.i ? 'on' : '') + '" onmousedown="event.preventDefault();gElegir(' + i + ')">' + esc(s.label) + '</button>'; }).join('');
}
function gCerrarSugs() { var b = $('g-sugs'); if (b) b.hidden = true; }
function gTecla(e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!GM.l.length) return; e.preventDefault(); GM.i = (GM.i + (e.key === 'ArrowDown' ? 1 : -1) + GM.l.length) % GM.l.length; gPintarSugs(); }
  else if (e.key === 'Escape') gCerrarSugs();
  else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(GM.t); gCerrarSugs(); if (GM.i >= 0 && GM.l[GM.i]) gElegir(GM.i); else gBuscarTexto(e.target.value); }
}
async function gElegir(i) {
  var s = GM.l[i]; if (!s) return;
  gCerrarSugs(); $('g-q').value = s.label.replace(/ \(lugar\)$/, ''); $('g-texto').textContent = 'Buscando…';
  var r = await resolverSug(s, cliente(GM.n));
  if (r.error) { $('g-texto').textContent = r.error; return; }
  gMostrar(r);
}
async function gBuscarTexto(q) {
  if (!q.trim()) return;
  $('g-texto').textContent = 'Buscando…';
  var r = null; try { r = await entender(q, cliente(GM.n)); } catch (e) {}
  if (!r || r.error) { $('g-texto').textContent = r ? r.error : 'No se pudo buscar (¿sin señal?)'; return; }
  gMostrar(r);
}
/* Alternar: lo que encuentra el buscador de Google con el texto escrito (sin sugerencias, pero es Google)
   y nuestro pin. Sirve para comparar: si coinciden, se usa el nuestro. */
/* Street View en el lugar de nuestro pin, dentro de la misma ventana */
function gVerCalle() {
  var l = GM.elegido, b = $('g-calle'); if (!l) return;
  if (GM.verCalle) { gMostrar(l); return; }
  GM.verCalle = true; GM.verGoogle = false; $('g-ver').textContent = 'Ver qué encuentra Google'; b.textContent = 'Volver al mapa';
  $('g-frame').src = 'https://maps.google.com/maps?layer=c&cbll=' + l.pos[0] + ',' + l.pos[1] + '&cbp=11,0,0,0,0&output=svembed';
  $('g-texto').innerHTML = 'Fachada en el lugar del pin. Si es el local, tocá Usar.';
}
function gVerGoogle() {
  var b = $('g-ver'); GM.verCalle = false; $('g-calle').textContent = 'Ver la fachada';
  if (GM.verGoogle) { GM.verGoogle = false; b.textContent = 'Ver qué encuentra Google'; if (GM.elegido) gMostrar(GM.elegido); return; }
  var q = $('g-q').value.replace(/\s*\(altura \d+\)$/, '').trim(); if (!q) return;
  if (!/argentina|buenos aires|caba/i.test(q)) q += ', Buenos Aires, Argentina';
  GM.verGoogle = true; b.textContent = 'Volver a nuestro pin';
  $('g-frame').src = 'https://maps.google.com/maps?q=' + encodeURIComponent(q) + '&z=17&hl=es&output=embed';
  $('g-texto').innerHTML = 'Esto encuentra <b>Google</b>. ' + (GM.elegido && !GM.elegido.actual ? 'Si es el mismo lugar que nuestro pin, tocá Usar.' : 'Elegí una sugerencia arriba para tener nuestro pin.');
}
/* Google muestra el pin en estas coordenadas exactas */
function gMostrar(l) {
  GM.elegido = l; GM.verGoogle = false; GM.verCalle = false; var vb = $('g-ver'); if (vb) vb.textContent = 'Ver qué encuentra Google';
  var cb = $('g-calle'); if (cb) { cb.textContent = 'Ver la fachada'; cb.disabled = false; }
  $('g-frame').src = 'https://maps.google.com/maps?q=' + l.pos[0] + ',' + l.pos[1] + '&z=18&hl=es&output=embed';
  var sl = l.loc ? separarLoc(l.loc) : { loc: '', partido: '' }, par = l.partido ? partidoCanon(l.partido) : sl.partido;
  l.loc2 = sl.loc; l.par2 = par;
  if (!l.dir && l.texto) { var pt = partirDir(l.texto); if (pt.altura) l.dir = titulo(pt.calle) + ' ' + pt.altura; }
  $('g-texto').innerHTML = (l.actual ? 'Así está guardado ahora: ' : 'Se va a guardar: ') + '<b>' + esc([l.dir || 'la dirección del punto', sl.loc, par !== sl.loc ? par : ''].filter(Boolean).join(', ')) + '</b>' +
    (l.tipo && TIPO_TXT[l.tipo] ? ' <small>(' + esc(TIPO_TXT[l.tipo]) + ')</small>' : '');
  $('g-usar').disabled = !!l.actual;
}
function gUsar() {
  var l = GM.elegido, n = GM.n; if (!l || UI.sel !== n) return;
  guardarPunto(n, l.pos[0], l.pos[1], 'manual', true);
  if (l.tipo) cambiarAv(n, { datos: { punto_tipo: l.tipo } });
  if (!l.dir) { if (MAPA) { ponerPin(n, l.pos[0], l.pos[1]); MAPA.setView(l.pos, 18); } cerrarGoogle(); dirDelPin(n, l.pos[0], l.pos[1]); return; }
  if (l.dir) editar2(n, 'dir', l.dir);
  if (l.loc2) editar2(n, 'loc', l.loc2);
  if (l.par2) editar2(n, 'partido', l.par2);
  var i = $('dir'); if (i) i.value = cliente(n).dir || '';
  ['loc', 'partido'].forEach(function (k) { var e = document.querySelector('.ficha [data-k="' + k + '"]'); if (e) e.value = cliente(n)[k] || ''; });
  if (MAPA) { ponerPin(n, l.pos[0], l.pos[1]); MAPA.setView(l.pos, 18); }
  cerrarGoogle();
  aviso('Listo: ' + (cliente(n).dir || 'punto guardado'));
}
function cerrarGoogle() { var f = $('g-fondo'); if (f) f.remove(); }
/* ── Mayúsculas prolijas ── */
var CHICAS = ['de', 'del', 'y', 'e'];
function titulo(s) {
  if (s == null) return s;
  s = String(s).replace(/\s+/g, ' ').trim();
  return s.split(' ').map(function (w, i) {
    if (!w) return w;
    if (/^[A-ZÁÉÍÓÚÑ]{2,3}$/.test(w) && !/[aeiouáéíóú]/i.test(w.replace(/[^A-Za-zÁÉÍÓÚáéíóú]/g, '').slice(1))) return w;   // siglas: YPF, SRL
    var l = w.toLocaleLowerCase('es');
    if (i > 0 && CHICAS.indexOf(l) !== -1) return l;
    return l.replace(/^([^a-záéíóúñü0-9]*)([a-záéíóúñü])/, function (m, a, b) { return a + b.toLocaleUpperCase('es'); });
  }).join(' ');
}
/* Rubros bien escritos (con tilde) */
var RUBROS = ['Perfumería', 'Peluquería', 'Kiosco', 'Farmacia', 'Librería', 'Mercería', 'Almacén', 'Barbería', 'Estética',
  'Centro de Estética', 'Manicuría', 'Uñas', 'Bazar', 'Regalería', 'Lencería', 'Despensa', 'Polirrubro', 'Autoservicio',
  'Supermercado', 'Minimercado', 'Drugstore', 'Artículos de Limpieza', 'Artículos Sueltos', 'Limpieza', 'Química', 'Pañalera', 'Restaurante', 'Cosmética', 'Maquillaje', 'Bijouterie', 'Juguetería', 'Ferretería', 'Óptica', 'Spa',
  'Salón de Belleza', 'Veterinaria', 'Dietética', 'Papelería', 'Zapatería', 'Indumentaria', 'Tienda', 'Feria', 'Cotillón', 'Multirrubro'];
var ALIAS_RUBRO = { 'panaleria': 'panalera', 'polirubro': 'polirrubro', 'multirubro': 'multirrubro', 'kiosko': 'kiosco', 'quiosco': 'kiosco', 'maxikiosco': 'kiosco', 'maxi kiosco': 'kiosco', 'super': 'supermercado', 'supermerdado': 'supermercado', 'minimarket': 'minimercado', 'libreria': 'libreria', 'perfumeria': 'perfumeria' };
/* Si el nombre empieza con un rubro ("Perfumería Nina", "kiosko el sol") devuelve ese rubro */
function rubroDelNombre(nombre) {
  var n0 = norm(nombre); if (!n0) return '';
  var r = RUBROS.slice().sort(function (a, b) { return b.length - a.length; }).find(function (x) { var nx = norm(x); return n0 === nx || n0.indexOf(nx + ' ') === 0; });
  if (r) return r;
  var al = Object.keys(ALIAS_RUBRO).sort(function (a, b) { return b.length - a.length; }).find(function (a) { return n0 === a || n0.indexOf(a + ' ') === 0; });
  return al ? rubroCanon(ALIAS_RUBRO[al]) : '';
}
function rubroCanon(s) {
  if (s == null || !String(s).trim()) return s;
  var n0 = norm(s); n0 = ALIAS_RUBRO[n0] || n0;
  var r = RUBROS.find(function (x) { return norm(x) === n0; });
  return r || titulo(s);
}
/* Nombre: mayúsculas prolijas y, si arranca con un rubro, el rubro bien escrito */
function nombreLocal(s) {
  if (s == null) return s;
  var t = titulo(s), n0 = norm(t);
  var r = RUBROS.slice().sort(function (a, b) { return b.length - a.length; }).find(function (x) { var nx = norm(x); return n0 === nx || n0.indexOf(nx + ' ') === 0; });
  if (r) t = r + t.slice(t.split(' ').slice(0, r.split(' ').length).join(' ').length);
  return t;
}
function botonRubro(c) {
  var r = c.rubro;
  if (!r || norm(c.local).indexOf(norm(r)) === 0) return '<div id="boton-rubro"></div>';
  return '<div id="boton-rubro" class="rubro-rapido"><button class="btn chico" onclick="rubroAdelante()">Poner “' + esc(r) + '” adelante → ' +
    esc(r + ' ' + (c.local || '')) + '</button></div>';
}
function rubroAdelante() {
  var c = cliente(UI.sel); if (!c.rubro) return;
  var resto = c.local || '';
  editar('local', c.rubro + ' ' + resto);
  var i = document.querySelector('.ficha [data-k="local"]'); if (i) i.value = cliente(UI.sel).local;
}
function opcionesRubro() {
  var set = {}; RUBROS.forEach(function (r) { set[r] = 1; });
  IDX.orden.forEach(function (n) { var v = cliente(n).rubro; if (v) set[v] = 1; });
  return Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'es'); });
}
/* Localidad: se escribe y va sugiriendo */
function auto(k, et, ops) {
  var c = cliente(UI.sel);
  return '<label class="campo auto"><span>' + et + '</span><input data-k="' + k + '" value="' + esc(c[k]) + '" autocomplete="off" autocapitalize="words" ' +
    'oninput="sugerir(this)" onfocus="sugerir(this)" onblur="setTimeout(function(){cerrarSug()},150)" onchange="editar(\'' + k + '\',this.value)" ' +
    'onkeydown="if(event.key===\'Enter\'){this.blur()}"><div class="sugs" id="sugs-' + k + '" hidden></div></label>';
}
function sugerir(inp) {
  var b = norm(inp.value), ops = opciones(inp.dataset.k);
  var l = ops.filter(function (o) { return !b || norm(o).indexOf(b) === 0; })
    .concat(ops.filter(function (o) { return b && norm(o).indexOf(b) > 0; })).slice(0, 8);
  var box = $('sugs-' + inp.dataset.k);
  if (!l.length || (l.length === 1 && norm(l[0]) === b)) { box.hidden = true; return; }
  box.innerHTML = l.map(function (o) { return '<button type="button" onmousedown="event.preventDefault()" onclick="elegirSug(\'' + inp.dataset.k + '\',this.textContent)">' + esc(o) + '</button>'; }).join('');
  box.hidden = false;
}
function elegirSug(k, v) { var i = document.querySelector('.ficha [data-k="' + k + '"]'); if (i) { i.value = v; } editar(k, v); cerrarSug(); }
function cerrarSug() { document.querySelectorAll('.sugs').forEach(function (b) { b.hidden = true; }); }
/* Horarios: mañana (9 a 13 si no tiene) y tarde opcional. Se guardan como "9:00-13:00" */
function aHora(t) { var m = String(t || '').match(/(\d{1,2})[:.]?(\d{2})?/); return m ? String(+m[1]).padStart(2, '0') + ':' + (m[2] || '00') : ''; }
function franjas(c) {
  var l = (c.horarios || []).map(function (h) { var p = String(h).split('-'); return [aHora(p[0]), aHora(p[1])]; }).filter(function (p) { return p[0] && p[1]; });
  return l.length ? l : [['09:00', '13:00']];
}
function horariosHTML(c) {
  var f = franjas(c), tarde = f[1];
  function fr(i, et, v) {
    return '<div class="franja"><span>' + et + '</span><input type="time" value="' + v[0] + '" onchange="cambiarHora(' + i + ',0,this.value)"><span>a</span>' +
      '<input type="time" value="' + v[1] + '" onchange="cambiarHora(' + i + ',1,this.value)"></div>';
  }
  return '<div class="campo horas"><span>Horario de atención' + ((c.horarios || []).length ? '' : ' (todavía no tenía: se guarda 9 a 13)') + '</span>' +
    fr(0, 'Mañana', f[0]) +
    (tarde ? fr(1, 'Tarde', tarde) + '<button class="btn chico" onclick="sinTarde()">Sacar la tarde</button>'
      : '<button class="btn chico" onclick="conTarde()">+ Agregar horario de la tarde</button>') + '</div>';
}
function guardarFranjas(f) {
  cambiarAv(UI.sel, { datos: { horarios: f.map(function (p) { return p[0].replace(/^0/, '') + '-' + p[1].replace(/^0/, ''); }) } });
}
function cambiarHora(i, j, v) { var f = franjas(cliente(UI.sel)); if (!f[i]) return; f[i][j] = aHora(v); guardarFranjas(f); }
function conTarde() { var f = franjas(cliente(UI.sel)); f[1] = ['16:00', '20:00']; guardarFranjas(f); pintarFicha(); }
function sinTarde() { var f = franjas(cliente(UI.sel)).slice(0, 1); guardarFranjas(f); pintarFicha(); }
/* Días que no abre: se guardan como número de día (0 domingo … 6 sábado) en ruta.cierra */
var DIAS = [[1, 'Lun'], [2, 'Mar'], [3, 'Mié'], [4, 'Jue'], [5, 'Vie'], [6, 'Sáb'], [0, 'Dom']];
function cierraHTML(c) {
  return '<div class="campo"><span>Días que está cerrado <small>· tocá los días que no abre</small></span><div class="dias">' +
    DIAS.map(function (d) { var on = c.cierra.indexOf(d[0]) !== -1; return '<button class="btn chico' + (on ? ' on' : '') + '" data-d="' + d[0] + '" onclick="cambiarDia(' + d[0] + ')">' + d[1] + '</button>'; }).join('') +
    '</div></div>';
}
function cambiarDia(d) {
  var l = cliente(UI.sel).cierra.slice(), i = l.indexOf(d);
  if (i === -1) l.push(d); else l.splice(i, 1);
  cambiarAv(UI.sel, { datos: { cierra: l } });
  var b = document.querySelector('.dias [data-d="' + d + '"]'); if (b) b.classList.toggle('on', i === -1);
}
/* Avisar antes de ir: días de anticipación (0 = no hace falta). Es el mismo campo que usa la gestión nueva */
function avisarHTML(c) {
  var v = +c.avisar_antes || 0, ops = [[0, 'No hace falta'], [1, '1 día antes'], [2, '2 días antes'], [3, '3 días antes'], [7, 'Una semana antes']];
  if (!ops.some(function (o) { return o[0] === v; })) ops.push([v, v + ' días antes']);
  return '<label class="campo"><span>Avisarle antes de ir</span><select onchange="cambiarAv(UI.sel,{datos:{avisar_antes:+this.value}});pintarLista()">' +
    ops.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';
}
/* Dirección: sale del pin; "Poner a mano" la deja escribir sin mover el pin */
async function dirDelPin(n, lat, lng) {
  try {
    var espera = 1100 - (Date.now() - _ultGeo); if (espera > 0) await new Promise(function (r) { setTimeout(r, espera); });
    _ultGeo = Date.now();
    var r = await fetch('https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&addressdetails=1&accept-language=es&lat=' + lat + '&lon=' + lng);
    var d = await r.json(), a = (d && d.address) || {};
    if (!a.road) { aviso('No encontré la calle de ese punto: escribila en el campo Dirección', true); return; }
    /* La altura: la del punto; si el mapa no la tiene, la que ya estaba solo si es la MISMA calle */
    var c = cliente(n), ant = partirDir(c.dir || '');
    var alt = a.house_number || (ant.altura && mismaCalle(ant.calle, a.road) === true ? ant.altura : '');
    var dir = titulo(a.road) + (alt ? ' ' + alt : '');
    editar2(n, 'dir', dir);
    /* La localidad y el partido salen del punto (antes solo se llenaban si estaban vacíos y quedaban los viejos).
       Se prefiere el barrio si es una localidad conocida (ej: Bernal, Solano) y si no, la ciudad. */
    var cands = [a.suburb, a.quarter, a.neighbourhood, a.town, a.city, a.village].filter(Boolean);
    var loc = cands.find(function (x) { return locConocida(norm(x)); }) || a.town || a.city || a.village || a.suburb;
    var sl = loc ? separarLoc(loc) : null, par = a.state_district || a.county;
    if (sl && sl.loc) editar2(n, 'loc', sl.loc);
    if (par) editar2(n, 'partido', partidoCanon(par)); else if (sl && sl.partido) editar2(n, 'partido', sl.partido);
    if (UI.sel === n) {
      var i = $('dir'); if (i) i.value = cliente(n).dir;
      ['loc', 'partido'].forEach(function (k) { var e = document.querySelector('.ficha [data-k="' + k + '"]'); if (e) e.value = cliente(n)[k] || ''; });
    }
    aviso('Dirección: ' + cliente(n).dir + (a.house_number ? '' : alt ? ' (la altura es la que tenía: revisala)' : ' · poné la altura en el campo Dirección'), !alt);
  } catch (e) {}
}
function editar2(n, k, v) { var o = {}; o[k] = v; cambiarAv(n, { datos: o }); pintarLista(); }
/* Número de cliente provisorio: P-0123 (sale del número de la base vieja: único y no cambia).
   El código definitivo se arma cuando se creen las hojas de ruta. */
function provisorio(num) { return 'P-' + String(num).padStart(4, '0'); }
/* Usar otra vez la dirección del pin (por si se tocó "Poner a mano" sin querer) */
function dirDelPinYa() {
  var c = cliente(UI.sel);
  if (c.lat == null) { aviso('Todavía no hay pin en el mapa', true); return; }
  dirDelPin(UI.sel, c.lat, c.lng);
}
/* ── Grupo de sucursales ── */
function telNorm(t) { var d = String(t || '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-8) : ''; }
/* Todos los teléfonos del cliente: los de la ficha y los que aparecen en sus remitos */
function telefonos(n) {
  var c = cliente(n), por = {}, l = [], ultimo = null;
  function sumar(t, ficha, r) {
    var k = telNorm(t); if (!k) return null;
    if (!por[k]) { por[k] = { tel: String(t).trim(), ficha: false, remitos: 0, ultFecha: '' }; l.push(por[k]); }
    var e = por[k];
    if (ficha) e.ficha = true;
    if (r) { e.remitos++; var f = iso(r.fecha) || ''; if (f > e.ultFecha) e.ultFecha = f; }
    return e;
  }
  sumar(c.tel, true); sumar(c.tel2, true);
  var rem = remitosDe(n).sort(function (x, y) { return (iso(y.fecha) || '').localeCompare(iso(x.fecha) || '') || y.id - x.id; });
  rem.forEach(function (r) { var e = sumar(r.cliente_tel, false, r); if (e && !ultimo) { ultimo = e; e.ultRemito = r; } });
  return { l: l, ultimo: ultimo, hayRemitos: rem.some(function (r) { return telNorm(r.cliente_tel); }) };
}
function telefonosHTML(n) {
  var t = telefonos(n);
  if (!t.hayRemitos) return '';
  return '<div class="tels"><span>Teléfonos que tiene (ficha y remitos)</span>' + t.l.map(function (e) {
    var q = [];
    if (e.ficha) q.push('en la ficha');
    if (e.remitos) q.push('en ' + e.remitos + ' remito' + (e.remitos > 1 ? 's' : '') + ' (último ' + fechaCorta(e.ultFecha) + ')');
    return '<div class="tel' + (e === t.ultimo ? ' ult' : '') + '"><b>' + esc(e.tel) + '</b> <small>' + q.join(' · ') + '</small>' +
      (e === t.ultimo ? ' <span class="marca">Usado en el último remito</span>' : '') +
      (!e.ficha ? ' <button class="btn chico" onclick="usarTel(\'tel\',\'' + esc(e.tel).replace(/'/g, '') + '\')">Poner como teléfono</button>' +
        '<button class="btn chico" onclick="usarTel(\'tel2\',\'' + esc(e.tel).replace(/'/g, '') + '\')">Como otro teléfono</button>' : '') + '</div>';
  }).join('') + '</div>';
}
function usarTel(k, v) {
  var c = cliente(UI.sel), o = {}; o[k] = v;
  /* si pisa el principal, el que estaba pasa a "otro teléfono" para no perderlo */
  if (k === 'tel' && telNorm(c.tel) && !telNorm(c.tel2)) o.tel2 = c.tel;
  cambiarAv(UI.sel, { datos: o }); pintarFicha(); pintarLista(); aviso('Teléfono actualizado');
}
/* Anotaciones que ya tenía: notas de la ficha (ruta) y notas de sus remitos */
function anotacionesHTML(c, rem) {
  var l = rem.filter(function (r) { return r.notas && String(r.notas).trim() && norm(r.notas) !== 'cargado rapido'; });
  var nf = String(c.ruta_notas || '').trim();
  if (!nf && !l.length) return '';
  return '<div class="anot"><b>Anotaciones que tenía</b><ul>' +
    (nf ? '<li><span>Ficha</span>' + esc(nf) + '</li>' : '') +
    l.map(function (r) { return '<li><span>Remito ' + fechaCorta(r.fecha || r.created_at) + '</span>' + esc(r.notas) + '</li>'; }).join('') + '</ul></div>';
}
function miembros(g, sin) { return g ? IDX.orden.filter(function (x) { return x !== sin && norm(cliente(x).grupo) === norm(g); }) : []; }
/* Posibles sucursales: mismo teléfono o mismo nombre, en otra dirección */
function posiblesSucursales(n) {
  var c = cliente(n), t = telNorm(c.tel) || telNorm(c.tel2), nm = norm(c.local);
  return IDX.orden.filter(function (x) {
    if (x === n) return false;
    var o = cliente(x);
    if (c.grupo && norm(o.grupo) === norm(c.grupo)) return false;
    if ((av(n).datos.no_suc || []).indexOf(x) !== -1) return false;         // ya dijiste que no son sucursales
    if (norm(o.dir) === norm(c.dir) && norm(o.local) === nm) return false;   // eso es un repetido, no una sucursal
    return (t && (telNorm(o.tel) === t || telNorm(o.tel2) === t)) || (nm.length > 3 && norm(o.local) === nm);
  }).slice(0, 6);
}
function grupoHTML(n) {
  var c = cliente(n), m = miembros(c.grupo, n), pos = posiblesSucursales(n);
  function chip(x) { var o = cliente(x); return '<button class="btn chico" onclick="abrir(' + x + ')">' + esc(o.local) + (o.dir ? ' · ' + esc(o.dir) : '') + '</button>'; }
  return auto('grupo', 'Grupo de sucursales (cadena). Vacío = no es sucursal de nadie', opciones('grupo')) +
    (m.length ? '<div class="grupo-l"><span>Otras sucursales del grupo:</span> ' + m.map(chip).join(' ') + '</div>' : '') +
    (pos.length ? '<div class="grupo-l"><span>Pueden ser sucursales (mismo teléfono o mismo nombre):</span>' + pos.map(function (x) {
      return '<div class="suc-pos">' + chip(x) + ' <button class="btn chico prim" onclick="juntar(' + n + ',' + x + ')">Juntar en un grupo</button>' +
        '<button class="btn chico" onclick="noSonSucursales(' + n + ',' + x + ')">No, son locales distintos</button></div>';
    }).join('') + '</div>' : '') +
    '<div class="grupo-l"><button class="btn chico" onclick="buscarSucursal(' + n + ')">+ Es sucursal de otro cliente…</button></div>';
}
function juntar(n, x) {
  var a = cliente(n), b = cliente(x);
  var g = a.grupo || b.grupo;
  if (!g) {
    g = prompt('Nombre del grupo (la cadena)', comun(a.local, b.local) || a.local);
    if (!g || !g.trim()) return;
  }
  g = titulo(g.trim());
  [n, x].forEach(function (k) { if (norm(cliente(k).grupo) !== norm(g)) editar2(k, 'grupo', g); });
  aviso(a.local + ' y ' + b.local + ' quedan en el grupo ' + g);
  pintarFicha();
}
function noSonSucursales(n, x) {
  cambiarAv(n, { datos: { no_suc: (av(n).datos.no_suc || []).concat([x]) } });
  cambiarAv(x, { datos: { no_suc: (av(x).datos.no_suc || []).concat([n]) } });
  aviso('Quedan como clientes distintos: ' + cliente(n).num_str + ' y ' + cliente(x).num_str);
  pintarFicha();
}
function comun(a, b) {
  var ta = String(a || '').split(' '), tb = String(b || '').split(' '), r = [];
  for (var i = 0; i < Math.min(ta.length, tb.length) && norm(ta[i]) === norm(tb[i]); i++) r.push(ta[i]);
  return r.join(' ');
}
function buscarSucursal(n) {
  var q = prompt('¿De qué cliente es sucursal? Escribí el código (R14-0003) o el nombre');
  if (!q) return;
  var b = norm(q), l = IDX.orden.filter(function (x) { return x !== n && (norm(cliente(x).num_str) === b || norm(cliente(x).cod_viejo) === b || norm(cliente(x).local).indexOf(b) !== -1); });
  if (!l.length) return aviso('No encontré ese cliente', true);
  var x = l[0];
  if (l.length > 1) {
    var lista = l.slice(0, 9).map(function (k, i) { var o = cliente(k); return (i + 1) + ') ' + o.local + ' · ' + (o.dir || '') + ' (' + (o.num_str || k) + ')'; }).join('\n');
    var i = +prompt('Hay varios. Escribí el número:\n' + lista, '1');
    if (!i || !l[i - 1]) return;
    x = l[i - 1];
  }
  juntar(n, x);
}
/* Desplegables: los valores que ya existen en la base vieja */
function opciones(k) {
  var set = {};
  IDX.orden.forEach(function (n) { var v = cliente(n)[k]; if (v != null && String(v).trim()) set[String(v).trim()] = 1; });
  if (k === 'partido') PARTIDOS.forEach(function (p) { set[p] = 1; });
  if (k === 'loc') LOCALIDADES.forEach(function (x) { set[x.split('|')[0]] = 1; });
  var l = Object.keys(set);
  return k === 'hoja' ? l.sort(function (a, b) { return (+a || 9999) - (+b || 9999); }) : l.sort(function (a, b) { return a.localeCompare(b, 'es'); });
}
function elegir(k, sel) {
  var v = sel.value;
  if (v === '__otro') {
    v = prompt({ rubro: 'Nuevo rubro', loc: 'Nueva localidad', hoja: 'Número de hoja', exhibidores: 'Cantidad de exhibidores' }[k] || 'Nuevo valor');
    if (v == null || !v.trim()) { pintarFicha(); return; }
  }
  editar(k, v);
  if (sel.value === '__otro') pintarFicha();
}
/* ── Ubicar direcciones ──────────────────────────────────────
   Sin clave de Google se usa OpenStreetMap: Photon (sugerencias al tipear) y Nominatim
   (entiende nombres alternativos, ej: "Calle 844" = "Av. José A. López").
   Reglas: la altura es siempre la que escribiste; nunca se acepta otra calle parecida
   ("Calle 849" no es "Calle 844"); si el mapa no tiene esa altura, se calcula entre dos
   alturas conocidas de la misma calle; y si tampoco, avisa que es aproximado. */
var _ultGeo = 0;
var BBOX = '&lat=-34.8&lon=-58.3&bbox=-59.6,-35.4,-57.6,-34.2';
async function photon(q, limit) {
  var r = await fetch('https://photon.komoot.io/api/?limit=' + (limit || 10) + BBOX + '&q=' + encodeURIComponent(q));
  return ((await r.json()).features || []).filter(function (f) { return f.properties && f.properties.countrycode === 'AR'; });
}
async function nominatim(q) {
  var espera = 1100 - (Date.now() - _ultGeo); if (espera > 0) await new Promise(function (r) { setTimeout(r, espera); });
  _ultGeo = Date.now();
  var r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=3&addressdetails=1&countrycodes=ar&accept-language=es&q=' + encodeURIComponent(q));
  return (await r.json()) || [];
}
function posDe(f) { return [f.geometry.coordinates[1], f.geometry.coordinates[0]]; }
function calleDe(f) { var p = f.properties; return p.street || (p.osm_key === 'highway' || p.type === 'street' ? p.name : '') || ''; }
function lugarDe(p) { return p.city || p.district || p.locality || ''; }
function locNom(a) { var c = [a.suburb, a.quarter, a.neighbourhood, a.town, a.city, a.village].filter(Boolean); return c.find(function (x) { return locConocida(norm(x)); }) || a.town || a.city || a.village || a.suburb || ''; }
function km(a, b) { var dy = (a[0] - b[0]) * 111, dx = (a[1] - b[1]) * 91; return Math.sqrt(dx * dx + dy * dy); }
/* "calle 844 2100 solano" → calle "calle 844", altura "2100", lugar "solano" */
function partirDir(t) {
  var partes = String(t || '').split(','), seg = partes[0].trim();
  var resto = partes.slice(1).join(',').replace(/\b[A-Z]\d{4}[A-Z]{0,3}\b/g, '').replace(/provincia de buenos aires|argentina/ig, '').replace(/(,\s*)+/g, ', ').replace(/^[\s,]+|[\s,]+$/g, '');
  var re = /\d{1,5}/g, m, ult = null; while ((m = re.exec(seg))) ult = { n: m[0], i: m.index };
  var calle = seg, altura = '', extra = '';
  if (ult) {
    var antes = seg.slice(0, ult.i).trim();
    if (antes && !/^(calle|avenida|av\.?|avda\.?|diagonal|diag\.?|ruta|pasaje|pje\.?)$/i.test(antes)) {
      calle = antes.replace(/\s+(n[°º]?|nro\.?|n[uú]mero|al)$/i, ''); altura = ult.n; extra = seg.slice(ult.i + ult.n.length).trim();
    }
  }
  return { calle: calle.trim(), altura: altura, lugar: [extra, resto].filter(Boolean).join(', ') };
}
var PALABRAS_CALLE = /\b(avenida|av|avda|calle|diagonal|diag|pasaje|pje|boulevard|bv|bulevar|camino|doctor|dr|general|gral|presidente|pres|ingeniero|ing|coronel|cnel|teniente|tte|de|del|la|el|los|las)\b/g;
function limpiaCalle(s) { return norm(s).replace(PALABRAS_CALLE, ' ').replace(/\s+/g, ' ').trim(); }
/* true = misma calle · false = otra · 'alias' = no se puede saber (ej: nombre vs número) */
function mismaCalle(a, b) {
  var x = limpiaCalle(a), y = limpiaCalle(b);
  if (!x || !y) return 'alias';
  var dx = (x.match(/\d+/g) || []).join(','), dy = (y.match(/\d+/g) || []).join(',');
  if (dx && dy && dx !== dy) return false;
  if (dx && !dy) return 'alias';
  if (x === y || (' ' + y + ' ').indexOf(' ' + x + ' ') !== -1 || (' ' + x + ' ').indexOf(' ' + y + ' ') !== -1) return true;
  var tx = x.split(' '), ty = y.split(' '), comun = tx.filter(function (t) { return t.length > 2 && ty.indexOf(t) !== -1; }).length;
  return comun > 0 && comun >= Math.min(tx.length, ty.length) ? true : false;
}
/* Ubica "calle altura" → { pos, dir, loc, partido, tipo: exacta | entre | aprox | calle | zona } */
async function ubicar(texto, loc, partido) {
  var p = partirDir(texto), lugar = p.lugar || [loc, partido && partido !== loc ? partido : ''].filter(Boolean).join(', ');
  if (!p.calle) return null;
  var q = [p.calle + (p.altura ? ' ' + p.altura : ''), lugar].filter(Boolean).join(', ');
  var alt = p.altura ? ' ' + p.altura : '';
  function sal(pos, calle, pr, tipo) { pr = pr || {}; return { pos: pos, dir: titulo(calle || p.calle) + alt, loc: lugarDe(pr) || loc || '', partido: pr.county || partido || '', tipo: tipo }; }
  var feats = []; try { feats = await photon(q, 15); } catch (e) {}
  /* 1. la altura exacta en la misma calle */
  if (p.altura) {
    var ex = feats.find(function (f) { return f.properties.housenumber === p.altura && mismaCalle(p.calle, calleDe(f)) === true; });
    if (ex) return sal(posDe(ex), calleDe(ex), ex.properties, 'exacta');
  }
  /* 2. Nominatim: entiende nombres alternativos de la calle */
  var nd = []; try { nd = await nominatim(q + ', Buenos Aires'); } catch (e) {}
  var n0 = nd.find(function (x) { return x.address && x.address.road && mismaCalle(p.calle, x.address.road) !== false; });
  function salN(x, tipo) { var a = x.address; return { pos: [+x.lat, +x.lon], dir: titulo(a.road) + alt, loc: locNom(a) || loc || '', partido: a.state_district || a.county || partido || '', tipo: tipo }; }
  if (n0 && p.altura && n0.address.house_number === p.altura) return salN(n0, 'exacta');
  /* 3. la calle, y la altura calculada entre dos alturas conocidas */
  var fc = feats.find(function (f) { return calleDe(f) && mismaCalle(p.calle, calleDe(f)) === true; });
  var S = fc ? calleDe(fc) : n0 ? n0.address.road : '';
  var ref = fc ? posDe(fc) : n0 ? [+n0.lat, +n0.lon] : null;
  if (S && p.altura) {
    var ip = null; try { ip = await interpolar(S, fc ? lugarDe(fc.properties) : n0 ? locNom(n0.address) : lugar, +p.altura, ref); } catch (e) {}
    if (ip) return fc ? sal(ip.pos, S, fc.properties, ip.tipo) : Object.assign(salN(n0, ip.tipo), { pos: ip.pos });
  }
  if (fc) return sal(posDe(fc), S, fc.properties, p.altura ? 'calle' : 'exacta');
  if (n0) return salN(n0, p.altura ? 'calle' : 'exacta');
  if (feats[0]) return sal(posDe(feats[0]), calleDe(feats[0]) || p.calle, feats[0].properties, 'zona');
  return null;
}
/* Alturas conocidas de la misma calle (y cerca): se calcula el punto entre la de abajo y la de arriba */
async function interpolar(S, lugar, alt, ref) {
  var l = [];
  try { l = l.concat(await photon(S + ' ' + alt + ', ' + lugar, 40)); } catch (e) {}
  try { l = l.concat(await photon(S + ', ' + lugar, 40)); } catch (e) {}
  var vistas = {}, casas = l.filter(function (f) {
    var h = f.properties.housenumber, k = h + '|' + f.geometry.coordinates.join(',');
    if (!h || !/^\d+$/.test(h) || vistas[k] || norm(calleDe(f)) !== norm(S)) return false;
    if (ref && km(posDe(f), ref) > 5) return false;
    return (vistas[k] = 1);
  }).map(function (f) { return { n: +f.properties.housenumber, p: posDe(f) }; });
  if (!casas.length) return null;
  var abajo = casas.filter(function (c) { return c.n < alt; }).sort(function (a, b) { return b.n - a.n; });
  var arriba = casas.filter(function (c) { return c.n > alt; }).sort(function (a, b) { return a.n - b.n; });
  function entre(a, b) { var t = (alt - a.n) / (b.n - a.n); return [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t]; }
  if (abajo[0] && arriba[0] && arriba[0].n - abajo[0].n <= 3000) return { pos: entre(abajo[0], arriba[0]), tipo: 'entre' };
  var lado = abajo.length ? abajo : arriba, a = lado[0], b = lado.find(function (c) { return c.n !== a.n; });
  if (b && Math.abs(alt - a.n) <= 800 && km(a.p, b.p) > .02) return { pos: entre(b, a), tipo: 'aprox' };
  if (Math.abs(alt - a.n) <= 300) return { pos: a.p, tipo: 'aprox' };
  return null;
}
var TIPO_TXT = { exacta: 'altura exacta', entre: 'calculada entre dos alturas conocidas: revisá el pin', aprox: 'aproximada: revisá el pin', calle: 'no encontré esa altura, el pin está en la calle: movelo al lugar', zona: 'solo encontré la zona: mové el pin al lugar', coords: 'coordenadas pegadas', link: 'del link de Google Maps', lugar: 'lugar elegido' };
/* Entiende lo que se pegue o escriba: coordenadas, link de Google Maps (largo o corto), el texto que
   comparte Google Maps ("Nombre / Dirección / link") o una dirección */
async function entender(t, c) {
  t = String(t || '').trim(); if (!t) return null;
  var co = leerCoords(t); if (co) return { pos: co, tipo: 'coords' };
  var url = (t.match(/https?:\/\/\S+/) || [])[0];
  var lineas = t.replace(/https?:\/\/\S+/g, '\n').split(/\n/).map(function (x) { return x.trim(); }).filter(Boolean);
  var dirTxt = lineas.find(function (x) { return /\d/.test(x) && /[a-záéíóúñ]{3}/i.test(x); }) || '';
  if (url) {
    if (/goo\.gl|g\.co\//i.test(url)) { try { var r = await fetch('/api/link?u=' + encodeURIComponent(url)); if (r.ok) url = (await r.json()).url || url; } catch (e) {} }
    var u = url; try { u = decodeURIComponent(url); } catch (e) {}
    co = leerCoords(u);
    if (co) return { pos: co, tipo: 'link', texto: dirTxt };
    var m = u.match(/\/maps\/place\/([^/@?]+)/) || u.match(/[?&](?:q|query|destination|daddr)=([^&]+)/);
    if (m) dirTxt = m[1].replace(/\+/g, ' ');
    else if (!dirTxt) return { error: 'No pude leer ese link. Abrilo y copiá el link largo de la barra, o la dirección.' };
  }
  var r2 = await ubicar(dirTxt || lineas.join(', '), c.loc, c.partido);
  return r2 || { error: 'No encontré esa dirección' };
}
/* Sugerencias mientras escribís: siempre con la altura que escribiste, sin calles parecidas que no son */
async function sugerencias(q) {
  var p = partirDir(q), feats = await photon(q, 12), vistos = {}, l = [];
  feats.forEach(function (f) {
    var pr = f.properties, calle = calleDe(f), lugar = lugarDe(pr) || pr.county || '';
    if (calle) {
      if (p.calle && mismaCalle(p.calle, calle) === false) return;
      var alt = p.altura || pr.housenumber || '', k = norm(calle + '|' + lugar); if (vistos[k]) return; vistos[k] = 1;
      l.push({ label: titulo(calle) + (alt ? ' ' + alt : '') + (lugar ? ', ' + lugar : ''), texto: titulo(calle) + (alt ? ' ' + alt : '') + (lugar ? ', ' + lugar : '') });
    } else if (pr.name) {
      var k2 = norm(pr.name + '|' + lugar); if (vistos[k2]) return; vistos[k2] = 1;
      l.push({ label: pr.name + (lugar ? ', ' + lugar : '') + ' (lugar)', pos: posDe(f), loc: lugarDe(pr), partido: pr.county || '' });
    }
  });
  return l.slice(0, 6);
}
function pareceLink(q) { return /https?:\/\/|^\s*-?\d{1,2}\.\d+\s*[,; ]\s*-?\d{1,3}\.\d+\s*$/.test(q); }
async function resolverSug(s, c) {
  if (s.pos) return { pos: s.pos, loc: s.loc, partido: s.partido, tipo: 'lugar' };
  return (await entender(s.texto, c)) || { error: 'No encontré esa dirección' };
}

/* Buscador arriba del mapa */
var BM = { t: null, l: [], i: -1, q: '' };
function buscaMapa(q) {
  clearTimeout(BM.t); BM.q = q;
  if (pareceLink(q)) { cerrarBuscaMapa(); BM.t = setTimeout(function () { buscarTexto(q); }, 300); return; }
  if (q.trim().length < 3) { cerrarBuscaMapa(); return; }
  BM.t = setTimeout(async function () {
    try { var l = await sugerencias(q); if (BM.q !== q) return; BM.l = l; BM.i = -1; pintarBuscaMapa(); } catch (e) {}
  }, 250);
}
function pintarBuscaMapa() {
  var b = $('sugs-mapa'); if (!b) return;
  b.hidden = !BM.l.length;
  b.innerHTML = BM.l.map(function (s, i) { return '<button type="button" class="' + (i === BM.i ? 'on' : '') + '" onmousedown="event.preventDefault();elegirLugar(' + i + ')">' + esc(s.label) + '</button>'; }).join('');
}
function cerrarBuscaMapa() { var b = $('sugs-mapa'); if (b) b.hidden = true; }
function teclaMapa(e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!BM.l.length) return; e.preventDefault(); BM.i = (BM.i + (e.key === 'ArrowDown' ? 1 : -1) + BM.l.length) % BM.l.length; pintarBuscaMapa(); }
  else if (e.key === 'Escape') cerrarBuscaMapa();
  /* Enter busca lo escrito (con su altura); solo usa una sugerencia si la marcaste con las flechas */
  else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(BM.t); cerrarBuscaMapa(); if (BM.i >= 0 && BM.l[BM.i]) elegirLugar(BM.i); else buscarTexto(e.target.value); }
}
async function elegirLugar(i) {
  var s = BM.l[i], n = UI.sel; if (!s) return;
  cerrarBuscaMapa(); aviso('Buscando…');
  aplicarResultado(n, await resolverSug(s, cliente(n)));
}
async function buscarTexto(q) {
  var n = UI.sel; if (!String(q || '').trim()) return;
  aviso('Buscando…');
  try { aplicarResultado(n, await entender(q, cliente(n))); } catch (e) { aviso('No se pudo buscar (¿sin señal?)', true); }
}
/* Pone el pin y llena la dirección con lo encontrado */
function aplicarResultado(n, r) {
  if (!r || r.error) { aviso(r ? r.error : 'No encontré esa dirección', true); return; }
  if (UI.sel !== n) return;
  guardarPunto(n, r.pos[0], r.pos[1], 'manual', true);
  cambiarAv(n, { datos: { punto_tipo: r.tipo } });
  if (MAPA) { ponerPin(n, r.pos[0], r.pos[1]); MAPA.setView(r.pos, 18); }
  var dir = r.dir || (r.texto ? (function (p) { return p.altura ? titulo(p.calle) + ' ' + p.altura : ''; })(partirDir(r.texto)) : '');
  if (!dir) { dirDelPin(n, r.pos[0], r.pos[1]); return; }   // link o coordenadas sin texto: la dirección sale del punto
  editar2(n, 'dir', dir);
  var loc = r.loc || (r.texto ? partirDir(r.texto).lugar.split(',')[0] : '');
  if (loc) { var sl = separarLoc(loc); if (sl.loc) editar2(n, 'loc', sl.loc); if (!r.partido && sl.partido) editar2(n, 'partido', sl.partido); }
  if (r.partido) editar2(n, 'partido', partidoCanon(r.partido));
  cambiarAv(n, { datos: { sin_resultado: false } });
  var i = $('dir'); if (i) i.value = cliente(n).dir || '';
  ['loc', 'partido'].forEach(function (k) { var e = document.querySelector('.ficha [data-k="' + k + '"]'); if (e) e.value = cliente(n)[k] || ''; });
  var u = document.querySelector('.t-mapa a.btn'); if (u) u.href = urlGoogle(cliente(n));
  var pt = $('pie-txt'); if (pt) pt.textContent = textoPunto(cliente(n));
  aviso(cliente(n).dir + ' · ' + TIPO_TXT[r.tipo], r.tipo === 'calle' || r.tipo === 'zona');
}
/* Ubicar en el mapa la dirección que dice la ficha (no cambia la dirección) */
async function buscarDir(n, solo) {
  var c = cliente(n);
  if (!c.dir) { if (!solo) aviso('No tiene dirección para buscar', true); return; }
  if (!solo) aviso('Buscando…');
  try {
    var r = await ubicar(c.dir, c.loc, c.partido);
    if (!r) { if (cliente(n).lat == null) { cambiarAv(n, { datos: { sin_resultado: true } }); centrarEnLoc(n); } else cambiarAv(n, { datos: { dir_buscada: cliente(n).dir } }); if (!solo) aviso('No se encontró esa dirección: tocá el mapa donde está', true); return; }
    guardarPunto(n, r.pos[0], r.pos[1], solo ? 'auto' : 'manual', true);
    cambiarAv(n, { datos: { punto_tipo: r.tipo, dir_buscada: cliente(n).dir } });
    if (UI.sel === n && MAPA) { ponerPin(n, r.pos[0], r.pos[1]); MAPA.setView(r.pos, 18); var pt = $('pie-txt'); if (pt) pt.textContent = textoPunto(cliente(n)); }
    if (!solo) aviso('Ubicada: ' + TIPO_TXT[r.tipo], r.tipo === 'calle' || r.tipo === 'zona');
  } catch (e) { if (!solo) aviso('No se pudo buscar (¿sin señal?)', true); }
}
function editar(k, v) {
  var o = {}; o[k] = k === 'exhibidores' ? (+v || 0) : v.trim();
  if (k === 'local') { o[k] = nombreLocal(o[k]); var rd = rubroDelNombre(o[k]); if (rd && rd !== cliente(UI.sel).rubro) { o.rubro = rd; var tomo = true; } }
  else if (k === 'rubro') o[k] = rubroCanon(o[k]);
  else if (k === 'loc') { var sp = separarLoc(o[k]); o[k] = sp.loc; if (sp.partido && !(av(UI.sel).datos || {}).partido) o.partido = sp.partido; }
  else if (k === 'partido') o[k] = partidoCanon(o[k]);
  else if (k === 'dir' || k === 'duenio' || k === 'grupo') o[k] = titulo(o[k]);
  cambiarAv(UI.sel, { datos: o });
  var inp = document.querySelector('.ficha [data-k="' + k + '"]') || (k === 'dir' ? $('dir') : null);
  if (inp && typeof o[k] === 'string' && inp.value !== o[k]) inp.value = o[k];
  if (k === 'rubro' || k === 'local') { var br = $('boton-rubro'); if (br) br.outerHTML = botonRubro(cliente(UI.sel)); }
  if (k === 'local') { var h1 = document.querySelector('.ficha h1'); if (h1) h1.textContent = o[k] || '(sin nombre)'; }
  if (k === 'dir' || k === 'loc' || k === 'partido') cambiarAv(UI.sel, { datos: { sin_resultado: false } });
  if (k === 'loc') { var pe = document.querySelector('.ficha [data-k="partido"]'); if (pe) pe.value = cliente(UI.sel).partido || ''; }
  if (tomo) { pintarFicha(); aviso('Rubro: ' + o.rubro + ' (lo tomé del nombre)'); }
  pintarLista();
}
function marcar(n, estado) {
  var l = visibles(), i = l.indexOf(n);
  cambiarAv(n, { estado: estado });
  var sig = UI.filtro === 'todos' ? IDX.orden[IDX.orden.indexOf(n) + 1] : (l.filter(function (x) { return x !== n; })[Math.max(0, i)] || null);
  aviso({ aprobado: 'Aprobado', revisar: 'Queda para revisar', baja: 'Queda de baja (pasa como inactivo)' }[estado]);
  UI.sel = sig != null ? sig : null;
  pintar();
  scrollTo(0, 0); var fc = $('ficha-col'); if (fc) fc.scrollTop = 0;
}
function agregarA(n, id) {
  var d = av(n).datos; cambiarAv(n, { datos: { agregar: (d.agregar || []).filter(function (x) { return x !== id; }).concat([id]), quitar: (d.quitar || []).filter(function (x) { return x !== id; }) } });
  /* si estaba en la lista de otro, se saca de ahí */
  Object.keys(AV).forEach(function (k) { if (+k !== n && (AV[k].datos.agregar || []).indexOf(id) !== -1) cambiarAv(+k, { datos: { agregar: AV[k].datos.agregar.filter(function (x) { return x !== id; }) } }); });
}
function vincular(id, n) { agregarA(n, id); indexar(); pintar(); }
function vincularTodos(n) { posibles(n).forEach(function (r) { agregarA(n, r.id); }); indexar(); pintar(); }
function desvincular(id, n) {
  var d = av(n).datos; cambiarAv(n, { datos: { quitar: (d.quitar || []).concat([id]), agregar: (d.agregar || []).filter(function (x) { return x !== id; }) } });
  indexar(); pintar(); aviso('Remito separado: queda en "Remitos sin cliente"');
}

/* Remitos sin cliente: agrupados por el cliente al que se proponen vincular */
var MOTIVOS = { sin_ventas: 'No vendió', cerrado: 'Estaba cerrado', retiro_exhibidor: 'Retiró el exhibidor', realizada: 'Visita' };
/* Los de $0 son visitas (cerrado, no vendió…): se muestra eso en vez de "$ 0" */
function totalRemito(r) { return +r.total ? plata(r.total) : '<span class="visita">' + (MOTIVOS[r.motivo] || 'Sin cobro') + '</span>'; }
function propuesta(r, porNombre) {
  var l = porNombre[norm(r.cliente_nombre)];
  if (l && l.length === 1) return { n: l[0], exacto: true };
  var mejor = null, pm = .6;
  IDX.orden.forEach(function (n) { var p = parecido(r.cliente_nombre, cliente(n).local); if (p >= pm) { pm = p; mejor = n; } });
  return mejor != null ? { n: mejor, exacto: false } : null;
}
function pintarSueltos() {
  var l = D.remitos.filter(function (r) { return duenoRemito(r) == null; })
    .sort(function (a, b) { return (iso(b.fecha) || '').localeCompare(iso(a.fecha) || ''); });
  var porNombre = {};
  IDX.orden.forEach(function (n) { var k = norm(IDX.porNum[n].local); (porNombre[k] = porNombre[k] || []).push(n); });
  var grupos = {}, orden = [], sin = [];
  l.forEach(function (r) {
    var p = IDX.vinculo[r.id] === null ? null : propuesta(r, porNombre);
    if (!p) { sin.push(r); return; }
    if (!grupos[p.n]) { grupos[p.n] = { n: p.n, exacto: p.exacto, l: [] }; orden.push(p.n); }
    grupos[p.n].l.push(r); if (!p.exacto) grupos[p.n].exacto = false;
  });
  orden.sort(function (a, b) { return grupos[b].exacto - grupos[a].exacto || norm(cliente(a).local).localeCompare(norm(cliente(b).local)); });
  var ceros = l.filter(function (r) { return !(+r.total); }).length;
  function fila(r, n) {
    return '<div class="remito"><span class="f">' + fechaCorta(r.fecha || r.created_at) + '</span><span class="d">' + esc(r.cliente_nombre || '(sin nombre)') +
      '<small>' + esc([r.cliente_dir, r.cliente_loc].filter(Boolean).join(', ')) + '</small></span><span class="t">' + totalRemito(r) + '</span>' +
      '<button class="btn chico" onclick="verRemito(' + r.id + ')">Ver</button>' +
      (n != null ? '<button class="btn chico" onclick="vincularSuelto(' + r.id + ',' + n + ')">Es de acá</button>' : '') +
      '<button class="btn chico" onclick="elegirCliente(' + r.id + ')">' + (n != null ? 'Es de otro…' : 'Elegir cliente…') + '</button></div>';
  }
  $('app').innerHTML = '<div class="caja" style="max-width:820px"><div class="tarjeta"><h2>Remitos sin cliente · ' + l.length + '</h2>' +
    '<p>Se pasan igual (no se pierde ninguno). Están agrupados por el cliente al que parecen ser. Tocá <b>Ver</b> para ver el remito.</p>' +
    (ceros ? '<p class="nota">Los ' + ceros + ' de $0 son visitas sin venta (estaba cerrado, no vendió, retiró el exhibidor): la página vieja los guardaba sin cliente. No cambian la deuda; conviene vincularlos igual para que quede la visita en la ficha.</p>' : '') +
    (exactos().length ? '<p><button class="btn prim" onclick="vincularExactos()">Vincular los ' + exactos().length + ' que tienen exactamente el nombre de un solo cliente</button></p>' : '') +
    '</div>' +
    orden.map(function (n) {
      var g = grupos[n], c = cliente(n);
      return '<div class="tarjeta sug-cli"><div class="sug-cab"><div><b>' + esc(c.local) + '</b> <span class="num">' + esc(c.num_str) + '</span>' +
        '<small>' + esc([c.dir, c.loc, c.partido !== c.loc ? c.partido : ''].filter(Boolean).join(', ')) + '</small>' +
        '<small>' + (g.exacto ? 'Mismo nombre exacto' : 'Nombre parecido') + ' · ' + g.l.length + ' remito' + (g.l.length > 1 ? 's' : '') + ' para vincular</small></div>' +
        '<div class="sug-bot"><button class="btn chico" onclick="irFicha(' + n + ')">Ver la ficha</button>' +
        (g.l.length > 1 ? '<button class="btn chico prim" onclick="vincularGrupo(' + n + ',[' + g.l.map(function (r) { return r.id; }).join(',') + '])">Vincular los ' + g.l.length + '</button>' : '') + '</div></div>' +
        g.l.map(function (r) { return fila(r, n); }).join('') + '</div>';
    }).join('') +
    (sin.length ? '<div class="tarjeta"><h2>Sin cliente parecido · ' + sin.length + '</h2><p>No encontré a quién pueden ser. Si sabés, elegí el cliente.</p>' + sin.slice(0, 400).map(function (r) { return fila(r, null); }).join('') + '</div>' : '') +
    (l.length ? '' : '<div class="tarjeta"><div class="vacio">No queda ninguno.</div></div>') + '</div>';
}
function vincularGrupo(n, ids) { ids.forEach(function (id) { agregarA(n, id); }); indexar(); pintar(); aviso(ids.length + ' remitos vinculados a ' + cliente(n).local); }
function irFicha(n) { UI.pest = 'clientes'; UI.filtro = 'todos'; abrir(n); }
/* Ver el remito tal cual lo armaba la gestión (remito.js) */
function verRemito(id) {
  var r = D.remitos.find(function (x) { return x.id === id; }); if (!r) return;
  var html = '<div class="rem-img">' + remitoParaImagen(r) +
    (r.saldado ? '<div class="ri-caja ok">Deuda saldada' + (r.saldado_fecha ? ' el ' + esc(fechaCorta(r.saldado_fecha)) : '') + '</div>' : '') + '</div>';
  var m = document.createElement('div'); m.className = 'sv-fondo';
  m.innerHTML = '<div class="sv-caja rem-caja"><div class="sv-cab"><b>Remito</b><button class="btn chico" onclick="this.closest(\'.sv-fondo\').remove()">Cerrar</button></div>' + html + '</div>';
  m.onclick = function (e) { if (e.target === m) m.remove(); };
  document.body.appendChild(m);
}
/* Remitos sin cliente cuyo nombre coincide exacto con UN solo cliente */
function exactos() {
  var porNombre = {};
  IDX.orden.forEach(function (n) { var k = norm(IDX.porNum[n].local); (porNombre[k] = porNombre[k] || []).push(n); });
  return D.remitos.filter(function (r) { return duenoRemito(r) == null && IDX.vinculo[r.id] !== null; })
    .map(function (r) { var l = porNombre[norm(r.cliente_nombre)]; return l && l.length === 1 ? [r.id, l[0]] : null; }).filter(Boolean);
}
function vincularExactos() {
  var l = exactos();
  if (!confirm('¿Vincular ' + l.length + ' remitos a su cliente? Cada uno tiene exactamente el mismo nombre que un solo cliente. Se puede deshacer de a uno desde la ficha ("No es de acá").')) return;
  var por = {};
  l.forEach(function (x) { (por[x[1]] = por[x[1]] || []).push(x[0]); });
  Object.keys(por).forEach(function (n) {
    var d = av(n).datos;
    cambiarAv(+n, { datos: { agregar: (d.agregar || []).concat(por[n].filter(function (id) { return (d.agregar || []).indexOf(id) === -1; })) } });
  });
  indexar(); pintar(); aviso(l.length + ' remitos vinculados');
}
function vincularSuelto(id, n) { agregarA(n, id); indexar(); pintar(); aviso('Vinculado a ' + cliente(n).local); }
function elegirCliente(id) {
  var q = prompt('Escribí el código (R14-0003) o el nombre del cliente');
  if (!q) return;
  var b = norm(q), n = IDX.orden.find(function (x) { var c = cliente(x); return norm(c.num_str) === b || norm(c.cod_viejo) === b; }) ||
    IDX.orden.find(function (x) { return norm(cliente(x).local).indexOf(b) !== -1; });
  if (n == null) return aviso('No encontré ese cliente', true);
  if (confirm('¿Vincular este remito a ' + cliente(n).local + ' (' + (cliente(n).num_str || n) + ')?')) vincularSuelto(id, n);
}

/* ── Subir todo ─────────────────────────────────────────── */
function cfg(k) { var f = D.config.find(function (x) { return x.key === k; }); return f ? f.value : null; }
function armarSubida() {
  var ahora = new Date().toISOString();
  var clientes = D.clientes.map(function (o) {
    var c = cliente(o.num), a = av(o.num), r = rutaDe(o);
    var ruta = { horarios: c.horarios.length ? c.horarios : ['9:00-13:00'], notas: c.ruta_notas || '' };
    if (c.cierra.length) ruta.cierra = c.cierra.slice().sort();
    return {
      num: o.num, num_str: c.num_str, local: (c.local || '').trim() || '(sin nombre)', dir: c.dir || null, loc: c.loc || null, partido: c.partido || null,
      tel: c.tel || null, tel2: c.tel2 || null, rubro: c.rubro || null, duenio: c.duenio || null, ruta: ruta,
      exhibidores: c.exhibidores != null ? +c.exhibidores || 0 : 1, activo: a.estado === 'baja' ? false : o.activo !== false,
      grupo: c.grupo || null, avisar_antes: +c.avisar_antes || 0, aviso_aumento: !!o.aviso_aumento, aviso_aumento_fecha: iso(o.aviso_aumento_fecha),
      fecha: iso(o.fecha) || (o.created_at ? o.created_at.slice(0, 10) : null), lat: c.lat != null ? c.lat : null, lng: c.lng != null ? c.lng : null,
      revisado_at: a.estado === 'aprobado' || a.estado === 'baja' ? (a.actualizado || ahora) : null, created_at: o.created_at || ahora
    };
  });
  var remitos = D.remitos.map(function (r) {
    var dn = duenoRemito(r);
    return {
      id: r.id, uid: 'vieja-' + r.id, fecha: iso(r.fecha) || (r.created_at || ahora).slice(0, 10), cliente_num: dn,
      cliente_nombre: r.cliente_nombre, cliente_dir: r.cliente_dir, cliente_loc: r.cliente_loc, cliente_tel: r.cliente_tel,
      productos: json(r.productos) || [], total: +r.total || 0, unidades: +r.unidades || 0, pago: r.pago, alias: r.alias,
      pago2_tipo: r.pago2_tipo, pago2_monto: r.pago2_monto, pago2_alias: r.pago2_alias, pagos_detalle: json(r.pagos_detalle),
      cobrado_deuda: +r.cobrado_deuda || 0, saldado: !!r.saldado, saldado_fecha: iso(r.saldado_fecha), notas: r.notas, motivo: r.motivo,
      sin_cliente: dn == null, anterior: true, created_at: r.created_at || ahora
    };
  });
  var pagos = D.pagos.map(function (p) { return { id: p.id, remito_id: p.remito_id, cliente_nombre: p.cliente_nombre, monto: +p.monto || 0, medio: p.medio, alias: p.alias, fecha: iso(p.fecha), anterior: true, created_at: p.created_at || ahora }; });
  var compras = D.compras.map(function (x) { return { id: x.id, fecha: iso(x.fecha), tipo: x.tipo, items: json(x.items), total_unidades: +x.total_unidades || 0, total_costo: +x.total_costo || 0, notas: x.notas, created_at: x.created_at || ahora }; });
  var gastos = D.gastos.map(function (g) {
    return { id: g.id, descripcion: g.descripcion, categoria: g.categoria, monto: +g.monto || 0, fecha: iso(g.fecha), notas: g.notas, pagos_detalle: json(g.pagos_detalle),
      pagado_por: g.pagado_por, reparto: json(g.reparto), parte_empresa: g.parte_empresa, parte_personal: g.parte_personal, pagado: g.pagado !== false,
      pagado_fecha: iso(g.pagado_fecha), reintegrado: !!g.reintegrado, reintegrado_fecha: iso(g.reintegrado_fecha), compra_id: g.compra_id, created_at: g.created_at || ahora };
  });
  var tareas = D.tareas.filter(function (t) { return !t.hecha; }).map(function (t) { return { id: t.id, texto: t.texto, tipo: t.tipo || 'otro', cliente_nombre: t.cliente_nombre, loc: t.loc, hecha: false, created_at: t.created_at || ahora }; });
  var config = D.config.filter(function (x) { return x.key !== 'fecha_inicio' && x.key.indexOf('aumento_') !== 0; });
  var aumento = cfg('aumento_producto') && cfg('aumento_precio_nuevo') ? {
    producto: cfg('aumento_producto'), viejo: +cfg('aumento_precio_viejo') || 0, nuevo: +cfg('aumento_precio_nuevo') || 0,
    sugerido: +cfg('aumento_precio_sugerido') || null, activo: cfg('aumento_activo') !== 'false',
    fecha: D.clientes.map(function (c) { return iso(c.aviso_aumento_fecha); }).filter(Boolean).sort()[0] || new Date().toISOString().slice(0, 10)
  } : null;
  return { clientes: clientes, remitos: remitos, pagos: pagos, compras: compras, gastos: gastos, tareas: tareas, config: config, aumento: aumento };
}
function pintarSubir() {
  var s = armarSubida(), cuenta = { pendiente: 0, aprobado: 0, revisar: 0, baja: 0 };
  IDX.orden.forEach(function (n) { cuenta[av(n).estado]++; });
  var sinPunto = s.clientes.filter(function (c) { return c.lat == null; }).length;
  var deudaT = D.remitos.reduce(function (t, r) { return t + deuda(r); }, 0);
  $('app').innerHTML = '<div class="caja" style="max-width:560px">' +
    '<div class="tarjeta"><h2>Qué se va a subir</h2><p>Se lee la base vieja en el momento de subir, así entran también los remitos de hoy. Subir de nuevo no duplica: actualiza.</p>' +
    paso('Clientes', s.clientes.length + ' (' + cuenta.aprobado + ' aprobados, ' + cuenta.baja + ' de baja, ' + (cuenta.pendiente + cuenta.revisar) + ' sin revisar)') +
    paso('Sin punto en el mapa', sinPunto) +
    paso('Remitos (marcados como anteriores)', s.remitos.length + ' · ' + s.remitos.filter(function (r) { return r.sin_cliente; }).length + ' sin cliente') +
    paso('Deuda que pasa', plata(deudaT)) +
    paso('Cobros', s.pagos.length) + paso('Pedidos al proveedor', s.compras.length) + paso('Gastos', s.gastos.length) +
    paso('Pendientes sin hacer', s.tareas.length) + paso('Configuración', s.config.length + ' datos' + (s.aumento ? ' + aumento vigente' : '')) +
    '</div>' +
    '<div class="tarjeta"><h2>Ubicar todos en el mapa</h2><p>Busca por la dirección a todos los que no tienen punto, de a uno por segundo. Después revisás cada uno.</p>' +
      '<button class="btn" id="btn-geo" onclick="ubicarTodos()">Ubicar ' + sinPunto + ' clientes</button></div>' +
    '<div class="tarjeta"><h2>Subir a la base nueva</h2><p>Los que no revisaste pasan igual, marcados "sin revisar", para revisarlos después en la app.</p>' +
      '<button class="btn prim" id="btn-subir" onclick="subirTodo()">Subir todo</button><div id="log" style="margin-top:10px"></div></div>' +
    '<div style="text-align:center;margin:10px"><button class="btn chico" onclick="salir()">Cerrar sesión</button></div></div>';
}
function paso(a, b) { return '<div class="paso"><span>' + a + '</span><b>' + b + '</b></div>'; }
var _geoCorre = false;
async function ubicarTodos() {
  if (_geoCorre) { _geoCorre = false; return; }
  _geoCorre = true;
  var faltan = IDX.orden.filter(function (n) { var c = cliente(n); return c.lat == null && c.dir && !av(n).datos.sin_resultado; }), hechos = 0;
  for (var i = 0; i < faltan.length && _geoCorre; i++) {
    var b = $('btn-geo'); if (b) b.textContent = 'Ubicando ' + (i + 1) + ' de ' + faltan.length + '… (tocá para frenar)';
    try { var c = cliente(faltan[i]), r = await ubicar(c.dir, c.loc, c.partido); if (r) { guardarPunto(faltan[i], r.pos[0], r.pos[1], 'auto', true); cambiarAv(faltan[i], { datos: { punto_tipo: r.tipo } }); hechos++; } else cambiarAv(faltan[i], { datos: { sin_resultado: true } }); } catch (e) {}
  }
  _geoCorre = false;
  aviso(hechos + ' ubicados por la dirección');
  if (UI.pest === 'subir') pintarSubir();
}
async function subirTodo() {
  if (Object.keys(PEND).length) await sincronizar();
  if (!confirm('¿Subir todo a la base nueva? La base vieja no se toca.')) return;
  var log = $('log'), btn = $('btn-subir'); btn.disabled = true;
  function linea(t) { log.innerHTML += '<div class="paso"><span>' + t + '</span></div>'; }
  try {
    linea('Releyendo la base vieja…');
    var t = ['clientes', 'remitos', 'pagos', 'config', 'compras', 'gastos', 'tareas'];
    var res = await Promise.all(t.map(function (x) { return leerVieja(x); }));
    t.forEach(function (x, i) { D[x] = res[i]; }); indexar();
    var s = armarSubida();
    async function lotes(tabla, filas, pk) {
      for (var i = 0; i < filas.length; i += 400) {
        await nueva(tabla + '?on_conflict=' + pk, { method: 'POST', body: filas.slice(i, i + 400), prefer: 'resolution=merge-duplicates,return=minimal' });
      }
      linea('✓ ' + tabla + ': ' + filas.length);
    }
    await lotes('config', s.config, 'key');
    if (s.aumento) {
      var ya = await nueva('aumentos?select=id&limit=1');
      if (!ya.length) { await nueva('aumentos', { method: 'POST', body: s.aumento, prefer: 'return=minimal' }); linea('✓ aumento vigente'); }
    }
    await lotes('clientes', s.clientes, 'num');
    await lotes('remitos', s.remitos, 'id');
    await lotes('pagos', s.pagos, 'id');
    await lotes('compras', s.compras, 'id');
    await lotes('gastos', s.gastos, 'id');
    await lotes('tareas', s.tareas, 'id');
    linea('<b>Listo. Avisale a Claude para borrar la tabla provisoria.</b>');
    aviso('Todo subido');
  } catch (e) { linea('✗ ' + esc(e.message)); aviso('Se cortó la subida: podés volver a tocar "Subir todo"', true); }
  btn.disabled = false;
}

/* Modo oscuro: el botón de la barra alterna y queda guardado en este dispositivo */
function pintarTema() {
  var o = document.body.classList.contains('oscuro'), b = $('tema');
  if (b) b.textContent = o ? '☀' : '☾';
  var m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = o ? '#5e1f42' : '#a93a75';
}
function cambiarTema() {
  var o = document.body.classList.toggle('oscuro');
  try { localStorage.setItem('pc_tema', o ? 'oscuro' : 'claro'); } catch (e) {}
  pintarTema();
}
/* ── arranque ───────────────────────────────────────────── */
$('pestanas').addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b) return;
  UI.pest = b.dataset.p; pintar();
});
window.addEventListener('resize', function () { var m = innerWidth <= 860; if (m !== UI.movil) { UI.movil = m; if (UI.pest === 'clientes') pintar(); } });
UI.movil = innerWidth <= 860;
pintarTema();
pintarSync();
arrancar();
