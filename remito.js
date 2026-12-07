/* ── El remito, armado igual que en la gestión (copiado de gestion-fusion/js/pag-remito.js) ── */
var TIPOS_PAGO = {
  efectivo:      { etiqueta: 'Efectivo',      color: '#059669' },
  transferencia: { etiqueta: 'Transferencia', color: '#2563eb' },
  deuda:         { etiqueta: 'Deuda pendiente', color: '#d97706' },
  sin_definir:   { etiqueta: 'Sin definir',   color: '#9c8b88' }
};
function partesDe(r) { return partes(r); }
function textoPagoPendiente(alias) {
  return 'Pago pendiente — Por favor, realizá la transferencia al alias ' + (alias || '[alias no seleccionado]') +
    ' (el alias no distingue entre mayúsculas y minúsculas) y enviá el comprobante al ' + (cfg('tel_comprobantes') || '11-0000-0000') +
    '. Si transferís desde otro número o desde una cuenta a otro nombre, aclarános el nombre del local: sin eso no podemos dar de baja la deuda del sistema.';
}
function sinCortar(html) {
  return String(html)
    /* Primero los guiones de los teléfonos, por uno que no rompe
       línea. Se hace antes de envolver, para no tocar el CSS. */
    .replace(/\d(?:[-\u2011]\d+){1,3}/g, function (t) { return t.replace(/-/g, '\u2011'); })
    /* Y después teléfonos y alias quedan en una sola pieza */
    .replace(/\d[\d\u2011]{6,}/g, '<span style="white-space:nowrap">$&</span>')
    .replace(/(^|[\s(])([a-z0-9]+\.[a-z0-9]+)(?=[\s.,)]|$)/gi,
             '$1<span style="white-space:nowrap">$2</span>');
}

function remitoParaImagen(r) {
  var prods = [];
  prods = json(r.productos); if (!Array.isArray(prods)) prods = [];
  var partes = partesDe(r);
  var visibles = partes.filter(function (p) { return p.monto > 0; });

  return '<div style="font-family:Inter,Arial,sans-serif;color:#1e1a1a;background:#fff;padding:26px">' +
    '<div style="display:flex;align-items:center;gap:12px;padding-bottom:16px;border-bottom:1px solid #ede8e8">' +
      '<img src="' + LOGO_INTENCIONAL + '" style="width:46px;height:46px;object-fit:contain"/>' +
      '<div>' +
        '<div style="font-family:Georgia,serif;font-size:21px;font-weight:600">Intencional</div>' +
        '<div style="font-size:9px;letter-spacing:1.6px;text-transform:uppercase;color:#9c8b88;margin-top:2px">Esmaltes · Cremas · Belleza</div>' +
      '</div>' +
      '<div style="margin-left:auto;text-align:right">' +
        '<div style="font-size:9px;letter-spacing:1.4px;text-transform:uppercase;color:#9c8b88">Fecha</div>' +
        '<div style="font-weight:600;font-size:14px">' + esc(r.fecha) + '</div>' +
      '</div>' +
    '</div>' +

    '<div style="padding:16px 0;border-bottom:1px solid #ede8e8">' +
      '<div style="font-size:9px;letter-spacing:1.4px;text-transform:uppercase;color:#9c8b88">Cliente</div>' +
      '<div style="font-size:17px;font-weight:600;margin-top:2px">' + esc(r.cliente_nombre) + '</div>' +
      '<div style="font-size:13px;color:#5a4e4c;margin-top:3px">' +
        [r.cliente_dir, r.cliente_loc, r.cliente_tel].filter(Boolean).map(esc).join(' · ') + '</div>' +
    '</div>' +

    '<table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:13px">' +
      '<thead><tr>' +
        '<th style="text-align:left;padding:7px 0;font-size:9px;letter-spacing:1.4px;text-transform:uppercase;color:#9c8b88;border-bottom:1px solid #ede8e8">Producto</th>' +
        '<th style="text-align:right;padding:7px 0;font-size:9px;letter-spacing:1.4px;text-transform:uppercase;color:#9c8b88;border-bottom:1px solid #ede8e8">Cant</th>' +
        '<th style="text-align:right;padding:7px 0;font-size:9px;letter-spacing:1.4px;text-transform:uppercase;color:#9c8b88;border-bottom:1px solid #ede8e8">Precio</th>' +
        '<th style="text-align:right;padding:7px 0;font-size:9px;letter-spacing:1.4px;text-transform:uppercase;color:#9c8b88;border-bottom:1px solid #ede8e8">Subtotal</th>' +
      '</tr></thead><tbody>' +
      prods.map(function (p) {
        return '<tr>' +
          '<td style="padding:8px 0;border-bottom:1px solid #f5f0f0">' + esc(p.prod) + '</td>' +
          '<td style="padding:8px 0;text-align:right;border-bottom:1px solid #f5f0f0">' + (+p.cant || 0) + '</td>' +
          '<td style="padding:8px 0;text-align:right;border-bottom:1px solid #f5f0f0">' + plata(p.precio) + '</td>' +
          '<td style="padding:8px 0;text-align:right;border-bottom:1px solid #f5f0f0;font-weight:600">' +
            plata((+p.cant || 0) * (+p.precio || 0)) + '</td>' +
        '</tr>';
      }).join('') +
    '</tbody></table>' +

    (+r.cobrado_deuda > 0
      ? '<div style="margin-top:12px;border:1px solid #cde9d5;background:#f2fbf5;border-radius:10px;padding:10px 13px;font-size:13px;color:#1c6b3f">' +
        '<div style="display:flex;justify-content:space-between"><span>Productos de hoy</span>' +
          '<strong>' + plata((+r.total || 0) - (+r.cobrado_deuda || 0)) + '</strong></div>' +
        '<div style="display:flex;justify-content:space-between"><span>Deuda anterior que se paga hoy</span>' +
          '<strong>' + plata(r.cobrado_deuda) + '</strong></div>' +
        '<div style="display:flex;justify-content:space-between;margin-top:4px;padding-top:4px;border-top:1px solid #cde9d5">' +
          '<strong>Total a pagar</strong><strong>' + plata(r.total) + '</strong></div>' +
        '<div style="text-align:center;margin-top:5px">✓ Con esto la deuda anterior queda saldada</div>' +
      '</div>'
      : '') +

    (r.motivo === 'sin_ventas'
      ? '<div style="margin-top:14px;border:1px solid #ead8e4;background:#fbf2f7;border-radius:10px;padding:10px 12px;font-size:13px;color:#8a2f68;text-align:center">' +
        '<strong>Visita sin reposición</strong> — el cliente no vendió</div>'
      : '') +

    (r.motivo === 'retiro_exhibidor'
      ? '<div style="margin-top:14px;border:1px solid #ead8e4;background:#fbf2f7;border-radius:10px;padding:10px 13px;font-size:13px;color:#8a2f68">' +
        '<div style="text-align:center;font-weight:700;margin-bottom:4px">Se retiró el exhibidor</div>' +
        '<div style="text-align:center">' +
          (deuda(r) > 0
            ? 'Queda una deuda pendiente de <strong>' + plata(deuda(r)) + '</strong>.'
            : 'La cuenta queda saldada: el cliente no tiene deuda.') +
        '</div></div>'
      : '') +

    (r.notas
      ? '<div style="margin-top:14px;background:#fbf2f7;border-radius:10px;padding:10px 12px;font-size:12.5px;color:#5a4e4c">' +
        '<strong>Notas:</strong> ' + esc(r.notas) + '</div>'
      : '') +

    '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;padding-top:14px;border-top:1px solid #ede8e8">' +
      '<div style="font-size:9px;letter-spacing:1.4px;text-transform:uppercase;color:#9c8b88">Total</div>' +
      '<div style="font-size:27px;font-weight:700;color:#c84b8c">' + plata(r.total) + '</div>' +
    '</div>' +

    (visibles.length
      ? '<div style="margin-top:12px;border:1px solid #ead8e4;border-radius:10px;padding:10px 13px;background:#fffafd">' +
        '<div style="font-size:9px;letter-spacing:1.4px;text-transform:uppercase;color:#b099a8;margin-bottom:4px">Forma de pago</div>' +
        visibles.map(function (p) {
          var d = TIPOS_PAGO[p.tipo] || TIPOS_PAGO.sin_definir;
          return '<div style="display:flex;justify-content:space-between;padding:3px 0;font-size:13px">' +
            '<span style="color:' + d.color + ';font-weight:600">' + esc(d.etiqueta) + '</span>' +
            '<strong>' + plata(p.monto) + '</strong></div>';
        }).join('') +
      '</div>'
      : '') +

    (visibles.some(function (p) { return p.tipo === 'deuda'; })
      ? '<div style="margin-top:12px;border:1px solid #fed7aa;background:#fff7ed;border-radius:10px;' +
        'padding:10px 13px;font-size:12.5px;color:#9a3412;line-height:1.55;text-align:left">' +
        '⚠️ <strong>Pago pendiente</strong> — ' +
        sinCortar(esc(textoPagoPendiente(r.alias || r.pago2_alias).replace('Pago pendiente — ', ''))) +
        '</div>'
      : '') +

    '<div style="margin-top:18px;text-align:center;font-size:11px;color:#9c8b88">Documento no válido como factura</div>' +
    '<div style="margin-top:4px;text-align:center;font-family:Georgia,serif;font-size:13px;color:#c84b8c">¡Gracias por elegirnos!</div>' +
  '</div>';
}
