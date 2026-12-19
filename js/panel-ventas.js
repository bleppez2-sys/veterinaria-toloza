// Ventas: historial por fechas y formulario de venta con pago combinado
// (por ejemplo, una parte con débito y otra en efectivo).
const MEDIOS = [["debito", "Débito"], ["transferencia", "Transferencia"], ["efectivo", "Efectivo"]];
const TIPOS_LINEA = { producto: "Producto", servicio: "Servicio", examen: "Examen", peluqueria: "Peluquería" };
const estadoVentas = { periodo: "hoy", desde: "", hasta: "" };

registrarPestana({
  id: "ventas", titulo: "Ventas", icono: "carrito", roles: ["admin"], orden: 2,
  async mostrar(cont) {
    ajustarPeriodo(estadoVentas);
    const ventas = await Datos.ventas(inicioDia(estadoVentas.desde).toISOString(), finDia(estadoVentas.hasta).toISOString());
    pintarVentas(cont, ventas);
  },
});

function pintarVentas(cont, ventas) {
  const validas = ventas.filter((v) => !v.anulada);
  const suma = (campo) => validas.reduce((s, v) => s + v[campo], 0);
  cont.innerHTML = `
    <div class="cabecera">
      <div><h1>Ventas</h1><p>${esc(textoPeriodo(estadoVentas))}</p></div>
      <button type="button" class="boton" data-nueva>${icono("mas")} Nueva venta</button>
    </div>
    ${htmlPeriodo(estadoVentas, ["hoy", "ayer", "semana", "mes", "mes-pasado"])}
    <div class="kpis">
      <div class="kpi kpi--destacado"><span>Total vendido</span><strong>${peso(suma("total"))}</strong><small>${validas.length} ${validas.length === 1 ? "venta" : "ventas"}</small></div>
      ${MEDIOS.map(([m, n]) => `<div class="kpi kpi--${m}"><span>${n}</span><strong>${peso(suma(`pago_${m}`))}</strong></div>`).join("")}
      <div class="kpi"><span>Para la doctora</span><strong>${peso(suma("comision_doctora"))}</strong></div>
    </div>
    <div class="tarjeta">
      ${ventas.length ? `<ul class="ventas">${ventas.map(htmlVenta).join("")}</ul>` : `<p class="vacio">No hay ventas en este período.</p>`}
    </div>`;
  cont.querySelector("[data-nueva]").addEventListener("click", () => abrirNuevaVenta());
  conectarPeriodo(cont, estadoVentas, recargarVista);
  cont.querySelectorAll("[data-comprobante]").forEach((b) => b.addEventListener("click", () => abrirComprobante(Number(b.dataset.comprobante))));
  cont.querySelectorAll("[data-anular]").forEach((b) => b.addEventListener("click", async () => {
    // Si el efectivo entró en una caja ya cerrada, devolverlo descuadra la de ahora
    const venta = ventas.find((v) => v.id === Number(b.dataset.anular));
    let caja = null;
    try { caja = venta.pago_efectivo > 0 ? await Datos.cajaAbierta() : null; } catch (e) { mostrarError(e); return; }
    const deOtraCaja = caja && new Date(venta.fecha) < new Date(caja.abierta);
    const ok = await confirmar("¿Anular esta venta?", {
      boton: "Anular venta", peligro: true,
      detalle: "Los productos vuelven al stock y la venta deja de contar en los totales y en los pagos de la doctora."
        + (deOtraCaja ? ` Es de una caja ya cerrada: si devuelves los ${peso(venta.pago_efectivo)} en efectivo, anótalo como retiro en Caja.` : ""),
    });
    if (!ok) return;
    try {
      await Datos.anularVenta(Number(b.dataset.anular));
      aviso("Venta anulada");
      recargarVista();
    } catch (e) { mostrarError(e); }
  }));
}

function htmlVenta(v) {
  const medios = MEDIOS.filter(([m]) => v[`pago_${m}`] > 0)
    .map(([m, n]) => `<span class="chip chip--${m}">${n} ${peso(v[`pago_${m}`])}</span>`).join("");
  const varios = estadoVentas.desde !== estadoVentas.hasta;
  return `<li class="venta ${v.anulada ? "venta--anulada" : ""}">
    <div class="venta__hora"><strong>${horaDe(v.fecha)}</strong>${varios ? `<small>${diaDe(v.fecha)}</small>` : ""}</div>
    <div class="venta__detalle">
      <ul>${v.venta_items.map((i) => `<li>${i.cantidad > 1 ? `<b>${i.cantidad}×</b> ` : ""}${esc(i.descripcion)} <span class="tenue">· ${TIPOS_LINEA[i.tipo]}${i.recetado ? " recetado" : ""}</span></li>`).join("")}</ul>
      <div class="venta__medios">${v.anulada ? '<span class="chip chip--anulada">Anulada</span>' : medios}${v.nota ? `<span class="tenue">“${esc(v.nota)}”</span>` : ""}</div>
    </div>
    <div class="venta__total"><strong>${peso(v.total)}</strong>${v.comision_doctora && !v.anulada ? `<small>Doctora ${peso(v.comision_doctora)}</small>` : ""}</div>
    <div class="venta__botones">
      <button type="button" class="boton-icono" data-comprobante="${v.id}" title="Comprobante" aria-label="Ver comprobante">${icono("imprimir")}</button>
      ${v.anulada ? "" : `<button type="button" class="boton-icono boton-icono--peligro" data-anular="${v.id}" title="Anular venta" aria-label="Anular venta">${icono("anular")}</button>`}
    </div>
  </li>`;
}

// ---------- Nueva venta ----------
// lineas: lista o función (servicios, productos) => lista, para cuando se cobra desde una agenda.
// hora: { agenda: "doctora" | "peluqueria", id } para marcar la hora como pagada.
// recetaHoraId: consulta cuya receta se está cobrando (deja de aparecer como pendiente).
async function abrirNuevaVenta({ lineas = [], hora = null, recetaHoraId = null, titulo = "Nueva venta" } = {}) {
  let catalogo, servicios, productos;
  try {
    const [listaProductos, listaServicios] = await Promise.all([
      Datos.listar("productos", { orden: [["nombre"]] }),
      Datos.listar("servicios", { donde: { activo: true }, orden: [["tipo"], ["orden"], ["nombre"]] }),
    ]);
    servicios = listaServicios;
    productos = listaProductos;
    catalogo = [
      ...servicios.map((s) => ({ clave: `s${s.id}`, tipo: s.tipo, servicio_id: s.id, producto_id: null, nombre: s.nombre, precio: s.precio })),
      ...productos.map((p) => ({ clave: `p${p.id}`, tipo: "producto", producto_id: p.id, servicio_id: null, nombre: p.nombre, precio: p.precio, stock: p.stock, categoria: p.categoria })),
    ].map((x) => ({ ...x, buscar: normalizar(`${x.nombre} ${TIPOS_LINEA[x.tipo]} ${x.categoria || ""}`) }));
  } catch (e) { mostrarError(e); return; }

  let siguiente = 0;
  const iniciales = typeof lineas === "function" ? lineas(servicios, productos) : lineas;
  const st = {
    lineas: iniciales.map((l) => ({ ...l, uid: ++siguiente })),
    pagos: { debito: 0, transferencia: 0, efectivo: 0 },
    pagoInvalido: false,
  };

  const dlg = abrirDialogo({
    titulo, ancho: "ancho",
    cuerpo: `
      <div class="nv">
        <div class="nv__buscar">
          <label class="buscador">${icono("buscar")}<input type="search" id="nv-buscar" placeholder="Buscar producto, servicio o examen…" autocomplete="off"></label>
          <div class="nv__resultados" id="nv-resultados" hidden></div>
          <button type="button" class="boton-texto" id="nv-libre">${icono("mas")} Otro cobro que no está en la lista</button>
        </div>
        <div class="nv__lineas" id="nv-lineas"></div>
        <div class="nv__total"><span>Total</span><strong id="nv-total">$0</strong></div>
        <fieldset class="nv__pagos">
          <legend>¿Cómo pagó?</legend>
          <p class="nota">Si pagó una parte con débito y otra en efectivo, escribe cada monto. «Completar» pone lo que falta.</p>
          <div class="pagos">${MEDIOS.map(([m, n]) => `
            <div class="pago">
              <label for="nv-${m}">${n}</label>
              <div class="pago__fila"><input id="nv-${m}" data-medio="${m}" inputmode="numeric" placeholder="$0" autocomplete="off">
              <button type="button" class="boton boton--claro boton--mini" data-completar="${m}">Completar</button></div>
            </div>`).join("")}</div>
          <p class="cuadre" id="nv-cuadre"></p>
        </fieldset>
        <label class="campo"><span>Nota <em>(opcional)</em></span><input id="nv-nota" autocomplete="off" placeholder="Ej.: paga el resto mañana, descuento por cliente frecuente"></label>
        <div class="dialogo__pie">
          <span class="nv__comision" id="nv-comision"></span>
          <button type="button" class="boton boton--claro" data-cerrar>Cancelar</button>
          <button type="button" class="boton" id="nv-guardar" disabled>Guardar venta</button>
        </div>
      </div>`,
  });

  const buscar = $("#nv-buscar", dlg);
  const resultados = $("#nv-resultados", dlg);
  const cajaLineas = $("#nv-lineas", dlg);

  const lineaValida = (l) => Number.isInteger(l.cantidad) && l.cantidad > 0 && Number.isInteger(l.precio_unitario) && l.precio_unitario >= 0 && String(l.descripcion).trim() !== "";
  const total = () => st.lineas.reduce((s, l) => s + (lineaValida(l) ? l.cantidad * l.precio_unitario : 0), 0);

  function pintarResultados() {
    const q = normalizar(buscar.value.trim());
    if (!q) { resultados.hidden = true; resultados.innerHTML = ""; return; }
    const palabras = q.split(/\s+/);
    const hallados = catalogo.filter((x) => palabras.every((p) => x.buscar.includes(p))).slice(0, 8);
    resultados.hidden = false;
    resultados.innerHTML = hallados.length
      ? hallados.map((x) => `<button type="button" class="resultado" data-clave="${x.clave}">
          <span><strong>${esc(x.nombre)}</strong><small>${TIPOS_LINEA[x.tipo]}${x.tipo === "producto" ? ` · ${x.stock > 0 ? `quedan ${x.stock}` : "sin stock"}` : ""}</small></span>
          <span class="resultado__precio">${x.precio ? peso(x.precio) : "Sin precio"}</span></button>`).join("")
      : `<p class="vacio">Nada coincide con “${esc(buscar.value)}”.</p>`;
  }

  function agregar(x) {
    const existente = x.tipo === "producto" && st.lineas.find((l) => l.producto_id === x.producto_id);
    if (existente) existente.cantidad = (existente.cantidad || 0) + 1;
    else st.lineas.push({
      uid: ++siguiente, tipo: x.tipo, producto_id: x.producto_id, servicio_id: x.servicio_id, descripcion: x.nombre,
      cantidad: 1, precio_unitario: x.precio > 0 ? x.precio : null, stock: x.stock,
    });
    buscar.value = "";
    pintarResultados();
    pintarLineas();
    buscar.focus();
  }

  function pintarLineas() {
    cajaLineas.innerHTML = st.lineas.length ? st.lineas.map((l) => `
      <div class="linea" data-uid="${l.uid}">
        <div class="linea__info">
          <input class="linea__desc" data-campo="descripcion" value="${esc(l.descripcion)}" placeholder="¿Qué se cobra?" aria-label="Descripción">
          ${l.libre
            ? `<select data-campo="tipo" aria-label="Tipo">${["servicio", "examen", "peluqueria"].map((t) => `<option value="${t}" ${l.tipo === t ? "selected" : ""}>${TIPOS_LINEA[t]}</option>`).join("")}</select>`
            : `<small>${TIPOS_LINEA[l.tipo]}${l.recetado ? ` <span class="chip chip--receta">Recetado</span>` : ""}${l.tipo === "producto" ? ` · quedan ${l.stock}` : ""}${l.indicaciones ? ` · ${esc(l.indicaciones)}` : ""}</small>`}
        </div>
        <label class="linea__num"><span>Cant.</span><input data-campo="cantidad" inputmode="numeric" value="${l.cantidad ?? ""}" autocomplete="off"></label>
        <label class="linea__num linea__precio"><span>Precio</span><input data-campo="precio_unitario" inputmode="numeric" value="${numeroParaCampo(l.precio_unitario)}" placeholder="$0" autocomplete="off"></label>
        <strong class="linea__sub"></strong>
        <button type="button" class="boton-icono" data-quitar aria-label="Quitar">${icono("x")}</button>
      </div>`).join("")
      : `<p class="vacio">Busca arriba y toca un producto o servicio para agregarlo.</p>`;
    recalcular();
  }

  function recalcular() {
    for (const l of st.lineas) {
      const fila = cajaLineas.querySelector(`[data-uid="${l.uid}"]`);
      const ok = lineaValida(l);
      fila.querySelector(".linea__sub").textContent = ok ? peso(l.cantidad * l.precio_unitario) : "—";
      fila.classList.toggle("linea--error", !ok);
      fila.classList.toggle("linea--aviso", ok && l.tipo === "producto" && l.cantidad > l.stock);
    }
    const t = total();
    $("#nv-total", dlg).textContent = peso(t);
    const pagado = st.pagos.debito + st.pagos.transferencia + st.pagos.efectivo;
    const sinStock = st.lineas.find((l) => l.tipo === "producto" && l.cantidad > l.stock);
    const cuadre = $("#nv-cuadre", dlg);
    let listo = false;
    let [clase, texto] = ["", ""];
    if (!st.lineas.length) [clase, texto] = ["", ""];
    else if (!st.lineas.every(lineaValida)) [clase, texto] = ["error", "Revisa lo marcado en rojo: falta el precio, la cantidad o qué se cobra."];
    else if (sinStock) [clase, texto] = ["error", `No hay stock suficiente de ${sinStock.descripcion} (quedan ${sinStock.stock}).`];
    else if (st.pagoInvalido) [clase, texto] = ["error", "Un monto de pago no es un número."];
    else if (pagado === t) { [clase, texto] = ["ok", "Pago completo"]; listo = true; }
    else if (pagado < t) [clase, texto] = ["falta", `Falta asignar ${peso(t - pagado)}`];
    else [clase, texto] = ["error", `Los pagos suman ${peso(pagado - t)} de más`];
    cuadre.className = `cuadre ${clase ? `cuadre--${clase}` : ""}`;
    cuadre.innerHTML = texto ? `${icono(clase === "ok" ? "check" : "alerta")}<span>${esc(texto)}</span>` : "";

    const comision = st.lineas.reduce((s, l) => s + (lineaValida(l) ? comisionItem(l.tipo, l.cantidad, l.cantidad * l.precio_unitario, l.recetado) : 0), 0);
    $("#nv-comision", dlg).textContent = comision ? `Para la doctora: ${peso(comision)}` : "";
    $("#nv-guardar", dlg).disabled = !listo;
  }

  function leerPagos() {
    st.pagoInvalido = false;
    for (const [m] of MEDIOS) {
      const n = leerEntero($(`#nv-${m}`, dlg).value);
      if (Number.isNaN(n) || n < 0) st.pagoInvalido = true;
      st.pagos[m] = Number.isInteger(n) && n > 0 ? n : 0;
    }
  }

  buscar.addEventListener("input", pintarResultados);
  buscar.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    resultados.querySelector("[data-clave]")?.click();
  });
  resultados.addEventListener("click", (e) => {
    const b = e.target.closest("[data-clave]");
    if (b) agregar(catalogo.find((x) => x.clave === b.dataset.clave));
  });
  $("#nv-libre", dlg).addEventListener("click", () => {
    st.lineas.push({ uid: ++siguiente, tipo: "servicio", libre: true, producto_id: null, servicio_id: null, descripcion: "", cantidad: 1, precio_unitario: null });
    pintarLineas();
    cajaLineas.querySelector(".linea:last-child .linea__desc").focus();
  });
  cajaLineas.addEventListener("input", (e) => {
    const fila = e.target.closest("[data-uid]");
    if (!fila) return;
    const l = st.lineas.find((x) => x.uid === Number(fila.dataset.uid));
    const campo = e.target.dataset.campo;
    if (campo === "descripcion" || campo === "tipo") l[campo] = e.target.value;
    else l[campo] = leerEntero(e.target.value);
    recalcular();
  });
  cajaLineas.addEventListener("click", (e) => {
    if (!e.target.closest("[data-quitar]")) return;
    const uid = Number(e.target.closest("[data-uid]").dataset.uid);
    st.lineas = st.lineas.filter((l) => l.uid !== uid);
    pintarLineas();
  });
  dlg.querySelectorAll("[data-medio]").forEach((input) => input.addEventListener("input", () => { leerPagos(); recalcular(); }));
  dlg.querySelectorAll("[data-completar]").forEach((b) => b.addEventListener("click", () => {
    const medio = b.dataset.completar;
    const otros = MEDIOS.filter(([m]) => m !== medio).reduce((s, [m]) => s + st.pagos[m], 0);
    const resto = Math.max(0, total() - otros);
    $(`#nv-${medio}`, dlg).value = resto ? numeroParaCampo(resto) : "";
    leerPagos();
    recalcular();
  }));

  $("#nv-guardar", dlg).addEventListener("click", (e) => conBoton(e.currentTarget, async () => {
    try {
      const ventaId = await Datos.registrarVenta({
        items: st.lineas.map(({ tipo, producto_id, servicio_id, descripcion, cantidad, precio_unitario, recetado }) =>
          ({ tipo, producto_id, servicio_id, descripcion: descripcion.trim(), cantidad, precio_unitario, recetado: tipo === "producto" && Boolean(recetado) })),
        ...st.pagos,
        nota: $("#nv-nota", dlg).value.trim(),
        hora_doctora_id: hora?.agenda === "doctora" ? hora.id : null,
        hora_peluqueria_id: hora?.agenda === "peluqueria" ? hora.id : null,
        receta_hora_id: recetaHoraId,
      });
      dlg.close();
      recargarVista();
      abrirComprobante(Number(ventaId), { recienGuardada: true });
    } catch (err) { mostrarError(err); }
  }));

  pintarLineas();
  buscar.focus();
}
