// Comprobante de venta: se ve al terminar de cobrar y desde el historial de ventas.
// Se imprime en hoja normal o en impresora de boletas de 80 mm, o se manda por WhatsApp.
// Es un comprobante interno: no reemplaza a la boleta del SII.
const NOMBRES_MEDIO = Object.fromEntries(MEDIOS);
const AVISO_COMPROBANTE = "Comprobante interno, no válido como boleta.";
const formatoFechaHoraVenta = new Intl.DateTimeFormat("es-CL", {
  timeZone: ZONA, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

const numeroVenta = (id) => `N.º ${String(id).padStart(6, "0")}`;
const fechaHoraVenta = (marca) => formatoFechaHoraVenta.format(new Date(marca)).replace(",", " ·");

// "56922061919" → "+56 9 2206 1919"
function whatsappVisible(n) {
  const d = soloDigitos(n);
  return d.length === 11 ? `+${d.slice(0, 2)} ${d[2]} ${d.slice(3, 7)} ${d.slice(7)}` : d;
}

// Junta lo que va en el comprobante: líneas con sus indicaciones (si son de una receta),
// los medios de pago usados y los datos del cliente.
function datosComprobante(v) {
  const indicaciones = Object.fromEntries((v.receta || []).filter((r) => r.indicaciones).map((r) => [r.producto_id, r.indicaciones]));
  const h = v.hora;
  return {
    v,
    lineas: v.venta_items.map((i) => ({ ...i, indicaciones: i.recetado ? indicaciones[i.producto_id] || "" : "" })),
    pagos: MEDIOS.filter(([m]) => v[`pago_${m}`] > 0).map(([m, n]) => ({ nombre: n, monto: v[`pago_${m}`] })),
    cliente: h ? [["Tutor/a", h.tutor], ["Mascota", h.mascota], ["Ficha", h.ficha]].filter(([, x]) => x) : [],
    telefono: h?.telefono || "",
  };
}

function htmlComprobante(c) {
  const { v } = c;
  const contacto = [NEGOCIO.telefonoVisible && `Tel. ${NEGOCIO.telefonoVisible}`, NEGOCIO.whatsapp && `WhatsApp ${whatsappVisible(NEGOCIO.whatsapp)}`].filter(Boolean);
  return `<article class="comp">
    <header class="comp__cabeza">
      <img class="comp__logo" src="../img/logo-chico.jpg" alt="" width="52" height="52">
      <div><strong>${esc(NEGOCIO.nombre)}</strong>${NEGOCIO.direccion ? `<span>${esc(NEGOCIO.direccion)}</span>` : ""}${contacto.map((x) => `<span>${esc(x)}</span>`).join("")}</div>
    </header>
    <div class="comp__titulo"><strong>Comprobante de venta</strong><span>${numeroVenta(v.id)}</span></div>
    ${v.anulada ? `<p class="comp__anulada">VENTA ANULADA</p>` : ""}
    <dl class="comp__datos">
      <div><dt>Fecha</dt><dd>${esc(fechaHoraVenta(v.fecha))}</dd></div>
      ${c.cliente.map(([t, x]) => `<div><dt>${t}</dt><dd>${esc(x)}</dd></div>`).join("")}
    </dl>
    <table class="comp__items">
      <thead><tr><th>Cant.</th><th>Detalle</th><th>Total</th></tr></thead>
      <tbody>${c.lineas.map((i) => `<tr>
        <td>${i.cantidad}</td>
        <td>${esc(i.descripcion)}${i.cantidad > 1 ? `<small>${peso(i.precio_unitario)} c/u</small>` : ""}${i.indicaciones ? `<small class="comp__indicacion">Indicaciones: ${esc(i.indicaciones)}</small>` : ""}</td>
        <td>${peso(i.subtotal)}</td></tr>`).join("")}</tbody>
    </table>
    <div class="comp__total"><span>Total</span><strong>${peso(v.total)}</strong></div>
    ${c.pagos.length ? `<ul class="comp__pagos">${c.pagos.map((p) => `<li><span>${p.nombre}</span><span>${peso(p.monto)}</span></li>`).join("")}</ul>` : ""}
    ${v.nota ? `<p class="comp__nota">Nota: ${esc(v.nota)}</p>` : ""}
    <footer class="comp__pie"><p>¡Gracias por preferirnos!</p><p>${AVISO_COMPROBANTE}</p></footer>
  </article>`;
}

// El mismo comprobante en texto, para WhatsApp (*texto* sale en negrita)
function textoComprobante(c) {
  const { v } = c;
  const mascota = c.cliente.find(([t]) => t === "Mascota");
  return [
    `*${NEGOCIO.nombre}*`,
    `Comprobante de venta ${numeroVenta(v.id)}`,
    fechaHoraVenta(v.fecha),
    ...(mascota ? [`Mascota: ${mascota[1]}`] : []),
    ...(v.anulada ? ["*VENTA ANULADA*"] : []),
    "",
    ...c.lineas.flatMap((i) => [
      `${i.cantidad > 1 ? `${i.cantidad}× ` : ""}${i.descripcion}: ${peso(i.subtotal)}`,
      ...(i.indicaciones ? [`   _Indicaciones: ${i.indicaciones}_`] : []),
    ]),
    "",
    `*Total: ${peso(v.total)}*`,
    ...(c.pagos.length ? [`Pagado con: ${c.pagos.map((p) => `${p.nombre} ${peso(p.monto)}`).join(" + ")}`] : []),
    "",
    "¡Gracias por preferirnos!",
    `_${AVISO_COMPROBANTE}_`,
  ].join("\n");
}

// Imprime solo ese HTML (lo demás de la página se esconde mientras tanto). También lo usa la ficha clínica.
// titulo: el nombre que propone el navegador si se guarda como PDF
function imprimirHtml(html, { clase = "", margen = "15mm", titulo = document.title } = {}) {
  const caja = document.createElement("div");
  caja.className = `impresion ${clase}`;
  caja.innerHTML = html;
  const pagina = document.createElement("style");
  pagina.textContent = `@page { margin: ${margen}; }`;
  document.body.append(caja, pagina);
  document.body.classList.add("imprimiendo");
  const tituloPagina = document.title;
  document.title = titulo;
  const limpiar = () => { document.title = tituloPagina; caja.remove(); pagina.remove(); document.body.classList.remove("imprimiendo"); };
  window.addEventListener("afterprint", limpiar, { once: true });
  const logo = caja.querySelector("img");
  const listo = logo && !logo.complete ? new Promise((r) => { logo.onload = logo.onerror = r; }) : Promise.resolve();
  listo.then(() => window.print());
}

// recienGuardada: se abre justo después de cobrar
async function abrirComprobante(id, { recienGuardada = false } = {}) {
  let c;
  try { c = datosComprobante(await Datos.venta(id)); } catch (e) { mostrarError(e); return; }
  const html = htmlComprobante(c);
  let ticket = localStorage.getItem("veterinaria-toloza-ticket") === "1";

  const dlg = abrirDialogo({
    titulo: recienGuardada ? "Venta guardada" : `Comprobante ${numeroVenta(id)}`,
    cuerpo: `
      ${recienGuardada ? `<p class="comp-listo">${icono("check")} Venta guardada. Si el cliente quiere comprobante, imprímelo o mándalo por WhatsApp.</p>` : ""}
      <div class="comp-vista">${html}</div>
      <div class="comp-opciones">
        <div class="comp-opciones__grupo">
          <span>Imprimir en</span>
          <div class="periodo__chips">
            <button type="button" class="chip-boton" data-tamano="hoja">Hoja normal</button>
            <button type="button" class="chip-boton" data-tamano="ticket">Boleta 80 mm</button>
          </div>
        </div>
        <label class="campo comp-opciones__grupo"><span>WhatsApp del cliente</span>
          <input id="comp-telefono" inputmode="tel" autocomplete="off" placeholder="9 1234 5678" value="${esc(c.telefono)}"></label>
      </div>
      <div class="dialogo__pie">
        <button type="button" class="boton boton--claro" data-cerrar>${recienGuardada ? "Listo" : "Cerrar"}</button>
        <button type="button" class="boton boton--whatsapp" id="comp-whatsapp">${icono("mensaje")} Mandar por WhatsApp</button>
        <button type="button" class="boton" id="comp-imprimir">${icono("imprimir")} Imprimir</button>
      </div>`,
  });

  const marcarTamano = () => dlg.querySelectorAll("[data-tamano]").forEach((b) => b.classList.toggle("chip-boton--activo", (b.dataset.tamano === "ticket") === ticket));
  dlg.querySelectorAll("[data-tamano]").forEach((b) => b.addEventListener("click", () => {
    ticket = b.dataset.tamano === "ticket";
    localStorage.setItem("veterinaria-toloza-ticket", ticket ? "1" : "0");
    marcarTamano();
  }));
  marcarTamano();

  $("#comp-imprimir", dlg).addEventListener("click", () => imprimirHtml(html, {
    ...(ticket ? { clase: "impresion--ticket", margen: "3mm" } : {}), titulo: `Comprobante ${String(id).padStart(6, "0")}`,
  }));
  $("#comp-whatsapp", dlg).addEventListener("click", () => {
    const telefono = $("#comp-telefono", dlg).value;
    const texto = textoComprobante(c);
    // Sin número válido se abre WhatsApp para elegir el contacto ahí
    const link = linkWhatsapp(telefono, texto) || `https://wa.me/?text=${encodeURIComponent(texto)}`;
    if (soloDigitos(telefono) && !linkWhatsapp(telefono, texto)) aviso("El número no parece un celular chileno: elige el contacto en WhatsApp");
    window.open(link, "_blank", "noopener");
  });
}
