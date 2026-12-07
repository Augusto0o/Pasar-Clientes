/* ═══════════════════════════════════════════════════════════
   LOCALIDAD Y PARTIDO
   En la base vieja, a veces la localidad trae el partido pegado
   ("San Francisco Solano Quilmes"). Acá se separan.
   Formato: "Localidad|Partido". Armado con las localidades que hay
   en la base vieja (6/12/2026).
   ═══════════════════════════════════════════════════════════ */
var LOCALIDADES = [
  'Florencio Varela|Florencio Varela', 'Villa Vatteone|Florencio Varela', 'Ingeniero Juan Allan|Florencio Varela', 'Gobernador Costa|Florencio Varela',
  'Santa Rosa|Florencio Varela', 'Villa San Luis|Florencio Varela', 'Zeballos|Florencio Varela', 'Bosques|Florencio Varela', 'La Capilla|Florencio Varela',
  'Berazategui|Berazategui', 'Guillermo Enrique Hudson|Berazategui', 'Juan María Gutiérrez|Berazategui', 'Ranelagh|Berazategui', 'Plátanos|Berazategui',
  'El Pato|Berazategui', 'Villa España|Berazategui', 'Barrio Marítimo|Berazategui', 'Sourigues|Berazategui',
  'Quilmes|Quilmes', 'Quilmes Oeste|Quilmes', 'Bernal|Quilmes', 'Bernal Oeste|Quilmes', 'Ezpeleta|Quilmes', 'Ezpeleta Oeste|Quilmes', 'Ezpeleta Este|Quilmes',
  'Don Bosco|Quilmes', 'San Francisco Solano|Quilmes', 'Villa La Florida|Quilmes',
  'Burzaco|Almirante Brown', 'Longchamps|Almirante Brown', 'Claypole|Almirante Brown', 'Rafael Calzada|Almirante Brown', 'San José|Almirante Brown',
  'José Mármol|Almirante Brown', 'Glew|Almirante Brown', 'Adrogué|Almirante Brown', 'Ministro Rivadavia|Almirante Brown', 'Malvinas Argentinas|Almirante Brown',
  'Don Orione|Almirante Brown', 'Loma Verde|Almirante Brown',
  'Lomas de Zamora|Lomas de Zamora', 'Ingeniero Budge|Lomas de Zamora', 'Temperley|Lomas de Zamora', 'Temperley Este|Lomas de Zamora', 'Banfield|Lomas de Zamora',
  'Turdera|Lomas de Zamora', 'Llavallol|Lomas de Zamora', 'Villa Centenario|Lomas de Zamora', 'Villa Fiorito|Lomas de Zamora',
  'Lanús|Lanús', 'Lanús Oeste|Lanús', 'Lanús Este|Lanús', 'Monte Chingolo|Lanús', 'Remedios de Escalada|Lanús', 'Valentín Alsina|Lanús', 'Gerli|Lanús',
  'Avellaneda|Avellaneda', 'Wilde|Avellaneda', 'Villa Domínico|Avellaneda', 'Sarandí|Avellaneda', 'Dock Sud|Avellaneda', 'Piñeyro|Avellaneda', 'Crucecita|Avellaneda',
  'Monte Grande|Esteban Echeverría', 'Luis Guillón|Esteban Echeverría', 'El Jagüel|Esteban Echeverría', '9 de Abril|Esteban Echeverría', 'Canning|Esteban Echeverría',
  'Ezeiza|Ezeiza', 'Tristán Suárez|Ezeiza',
  'Guernica|Presidente Perón', 'San Vicente|San Vicente', 'Alejandro Korn|San Vicente',
  'La Plata|La Plata', 'Los Hornos|La Plata', 'Villa Elvira|La Plata', 'San Carlos|La Plata', 'Abasto|La Plata', 'Villa Elisa|La Plata', 'City Bell|La Plata',
  'Gonnet|La Plata', 'Tolosa|La Plata', 'Ringuelet|La Plata', 'Etcheverry|La Plata', 'Lisandro Olmos|La Plata', 'Arturo Seguí|La Plata',
  'Altos de San Lorenzo|La Plata', 'Hernández|La Plata', 'Melchor Romero|La Plata', 'Gorina|La Plata',
  'Berisso|Berisso', 'Ensenada|Ensenada',
  'Gregorio de Laferrere|La Matanza', 'Isidro Casanova|La Matanza', 'González Catán|La Matanza', 'Ramos Mejía|La Matanza', 'San Justo|La Matanza',
  'Rafael Castillo|La Matanza', 'Villa Celina|La Matanza', 'La Tablada|La Matanza', 'Villa Luzuriaga|La Matanza', 'Villa Madero|La Matanza',
  'Ciudad Evita|La Matanza', 'Lomas del Mirador|La Matanza', 'Aldo Bonzi|La Matanza',
  'Morón|Morón', 'Haedo|Morón', 'Villa Sarmiento|Morón', 'Ciudadela|Tres de Febrero',
  'Liniers|CABA', 'Villa Soldati|CABA', 'Barracas|CABA', 'La Boca|CABA',
  'General Rodríguez|General Rodríguez', 'Chascomús|Chascomús', 'Cañuelas|Cañuelas', 'Navarro|Navarro', 'Luján|Luján', 'Brandsen|Brandsen',
  'Jeppener|Brandsen', 'Gómez|Brandsen', 'General Belgrano|General Belgrano', 'Ranchos|General Paz', 'Mercedes|Mercedes', 'San Miguel del Monte|San Miguel del Monte',
  'Magdalena|Magdalena', 'General Las Heras|General Las Heras', 'Villars|General Las Heras'
];
var PARTIDOS = ['Florencio Varela', 'Berazategui', 'Quilmes', 'Almirante Brown', 'Lomas de Zamora', 'Lanús', 'Avellaneda', 'Esteban Echeverría', 'Ezeiza',
  'Presidente Perón', 'San Vicente', 'La Plata', 'Berisso', 'Ensenada', 'La Matanza', 'Morón', 'Tres de Febrero', 'CABA', 'General Rodríguez', 'Chascomús',
  'Cañuelas', 'Navarro', 'Luján', 'Brandsen', 'General Belgrano', 'General Paz', 'Mercedes', 'San Miguel del Monte', 'Magdalena', 'General Las Heras'];
/* Formas cortas o mal escritas que aparecen en la base vieja */
var ALIAS_LOC = {
  'solano': 'san francisco solano', 'sf solano': 'san francisco solano', 'gobernado costa': 'gobernador costa', 'valenin alsina': 'valentin alsina',
  'riguelet': 'ringuelet', 'lavallol': 'llavallol', 'ing budge': 'ingeniero budge', 'gutierrez': 'juan maria gutierrez', 'hudson': 'guillermo enrique hudson',
  'olmos': 'lisandro olmos', 'gomez brandsen': 'gomez', 'caba': 'caba', 'capital federal': 'caba'
};
var ALIAS_PARTIDO = { 'lomas': 'lomas de zamora', 'gral las heras': 'general las heras', '3 de febrero': 'tres de febrero', 'quilmes oeste': 'quilmes', 'capital federal': 'caba' };

var _LOC = null, _PAR = null;
function _armarLoc() {
  if (_LOC) return;
  _LOC = {}; _PAR = {};
  LOCALIDADES.forEach(function (x) { var p = x.split('|'); _LOC[norm(p[0])] = { loc: p[0], partido: p[1] }; });
  PARTIDOS.forEach(function (p) { _PAR[norm(p)] = p; });
  Object.keys(ALIAS_PARTIDO).forEach(function (a) { _PAR[a] = _PAR[ALIAS_PARTIDO[a]]; });
  _LOC['caba'] = { loc: 'CABA', partido: 'CABA' };
}
function locConocida(n) { _armarLoc(); n = ALIAS_LOC[n] || n; return _LOC[n] || null; }
function partidoCanon(s) {
  _armarLoc();
  var n = norm(String(s || '').replace(/^partido de /i, ''));
  if (!n) return '';
  return _PAR[n] || titulo(s);
}
/* "San Francisco Solano Quilmes" → {loc: "San Francisco Solano", partido: "Quilmes"} */
function separarLoc(raw) {
  _armarLoc();
  var n = norm(String(raw || '').replace(/^(partido de|gran buenos aires)\s+/i, ''));
  if (!n) return { loc: '', partido: '' };
  var k = locConocida(n);
  if (k) return { loc: k.loc, partido: k.partido };
  var pars = Object.keys(_PAR).sort(function (a, b) { return b.length - a.length; });
  for (var i = 0; i < pars.length; i++) {
    var p = pars[i];
    if (n.length > p.length && n.slice(-p.length - 1) === ' ' + p) {          // el partido al final
      var pre = n.slice(0, -p.length - 1).trim(), kp = locConocida(pre);
      return { loc: kp ? kp.loc : titulo(pre), partido: _PAR[p] };
    }
    if (n.indexOf(p + ' ') === 0) {                                             // el partido adelante
      var resto = n.slice(p.length + 1).trim(), kr = locConocida(resto);
      if (kr) return { loc: kr.loc, partido: _PAR[p] };
    }
  }
  if (_PAR[n]) return { loc: _PAR[n], partido: _PAR[n] };
  return { loc: titulo(raw), partido: '' };
}
