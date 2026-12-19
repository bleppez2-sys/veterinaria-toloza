// Pagos de la doctora: lo que le corresponde según las ventas.
// La doctora ve esta misma pantalla (como «Mis pagos») con su propia clave.
const estadoPagos = { periodo: "mes", desde: "", hasta: "" };

registrarPestana({
  id: "pagos", titulo: { admin: "Pagos doctora", doctora: "Mis pagos" }, icono: "billetera", roles: ["admin", "doctora"], orden: 7,
  async mostrar(cont) {
    ajustarPeriodo(estadoPagos);
    const filas = await Datos.comisiones(inicioDia(estadoPagos.desde).toISOString(), finDia(estadoPagos.hasta).toISOString());
    pintarPagos(cont, filas);
  },
});

function pintarPagos(cont, filas) {
  const esElla = Panel.sesion.rol === "doctora";
  const de = (tipo) => filas.filter((f) => f.tipo === tipo);
  const suma = (lista, campo) => lista.reduce((s, f) => s + f[campo], 0);
  const servicios = de("servicio");
  const examenes = de("examen");
  const productos = de("producto");
  const total = suma(filas, "comision");

  cont.innerHTML = `
    <div class="cabecera">
      <div><h1>${esElla ? "Mis pagos" : "Pagos de la doctora"}</h1><p>${esc(textoPeriodo(estadoPagos))}</p></div>
      <button type="button" class="boton boton--claro" data-imprimir>${icono("imprimir")} Imprimir</button>
    </div>
    ${htmlPeriodo(estadoPagos, ["semana", "mes", "mes-pasado"])}
    <div class="pago-total">
      <span>${esElla ? "Te corresponde" : "Le corresponde a la doctora"}</span>
      <strong>${peso(total)}</strong>
      <small>${esc(textoPeriodo(estadoPagos))}</small>
    </div>
    <div class="reparto">
      <div class="reparto__item">
        <span class="reparto__icono">${icono("estetoscopio")}</span>
        <div><h3>Servicios</h3><p>${servicios.length} ${servicios.length === 1 ? "atención" : "atenciones"} · ${peso(suma(servicios, "subtotal"))} cobrado</p><small>${COMISION.servicio * 100} % del total</small></div>
        <strong>${peso(suma(servicios, "comision"))}</strong>
      </div>
      <div class="reparto__item">
        <span class="reparto__icono">${icono("matraz")}</span>
        <div><h3>Exámenes</h3><p>${suma(examenes, "cantidad")} × ${peso(COMISION.examen)}</p><small>Monto fijo por examen</small></div>
        <strong>${peso(suma(examenes, "comision"))}</strong>
      </div>
      <div class="reparto__item">
        <span class="reparto__icono">${icono("caja")}</span>
        <div><h3>${COMISION.producto ? "Productos" : "Productos recetados"}</h3><p>${peso(suma(productos, "subtotal"))} vendido</p><small>${COMISION.recetado * 100} % de lo que ${esElla ? "recetaste" : "recetó"} y se vendió${COMISION.producto ? ` · ${COMISION.producto * 100} % del resto` : ""}</small></div>
        <strong>${peso(suma(productos, "comision"))}</strong>
      </div>
    </div>
    <div class="tarjeta">
      <div class="tarjeta__cabeza"><h2>Detalle</h2><span class="tenue">${filas.length} ${filas.length === 1 ? "línea" : "líneas"}</span></div>
      ${filas.length ? `<table class="tabla tabla--pagos">
        <thead><tr><th>Fecha</th><th>Detalle</th><th>Tipo</th><th class="num">Cobrado</th><th class="num">${esElla ? "Te corresponde" : "Le corresponde"}</th></tr></thead>
        <tbody>${filas.map((f) => `<tr>
          <td data-titulo="Fecha">${diaDe(f.fecha)} <span class="tenue">${horaDe(f.fecha)}</span></td>
          <td data-titulo="Detalle">${f.cantidad > 1 ? `<b>${f.cantidad}×</b> ` : ""}${esc(f.descripcion)}</td>
          <td data-titulo="Tipo">${TIPOS_LINEA[f.tipo]}</td>
          <td class="num" data-titulo="Cobrado">${peso(f.subtotal)}</td>
          <td class="num" data-titulo="Le corresponde"><b>${peso(f.comision)}</b></td>
        </tr>`).join("")}</tbody>
        <tfoot><tr><td colspan="4">Total</td><td class="num"><b>${peso(total)}</b></td></tr></tfoot>
      </table>` : `<p class="vacio">No hay atenciones ni ventas en este período.</p>`}
    </div>`;

  cont.querySelector("[data-imprimir]").addEventListener("click", () => window.print());
  conectarPeriodo(cont, estadoPagos, recargarVista);
}
