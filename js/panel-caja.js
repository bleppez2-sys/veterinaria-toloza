// Caja: se abre con el efectivo que hay y se cierra contándolo (por lo general, una vez por semana).
// El sistema calcula cuánto efectivo debería haber y muestra si sobra o falta.
const DIAS_CAJA = 7; // desde aquí Inicio recuerda que toca cerrar

const fechaISOde = (marca) => { const p = partesChile(new Date(marca)); return `${p.anio}-${dos(p.mes)}-${dos(p.dia)}`; };
const diaHora = (marca) => `${fechaLarga(fechaISOde(marca))}, ${horaDe(marca)}`;
const diasAbierta = (caja) => Math.round((aFecha(hoyISO()) - aFecha(fechaISOde(caja.abierta))) / 864e5);
const rangoCaja = (c) => `${fechaCorta(fechaISOde(c.abierta))} al ${fechaCorta(fechaISOde(c.cerrada))}`;

// Contado contra lo que debería haber → { clase, texto }
function cuadreCaja(contado, esperado) {
  const d = contado - esperado;
  if (d === 0) return { clase: "ok", texto: "Cuadra justo" };
  return d > 0 ? { clase: "falta", texto: `Sobran ${peso(d)}` } : { clase: "error", texto: `Faltan ${peso(-d)}` };
}

// La cuenta, paso a paso: de dónde sale el efectivo esperado
function htmlCuentaCaja(caja, r) {
  return `<dl class="cuenta">
    <div><dt>Había al abrir</dt><dd>${peso(caja.monto_inicial)}</dd></div>
    <div><dt>Ventas en efectivo</dt><dd>+ ${peso(r.efectivo)}</dd></div>
    ${r.ingresos ? `<div><dt>Ingresos</dt><dd>+ ${peso(r.ingresos)}</dd></div>` : ""}
    ${r.retiros ? `<div><dt>Retiros</dt><dd>− ${peso(r.retiros)}</dd></div>` : ""}
    <div class="cuenta__total"><dt>Debería haber</dt><dd>${peso(r.esperado)}</dd></div>
  </dl>`;
}

function htmlMovimientos(lista, conBorrar = false) {
  return `<ul class="movimientos">${lista.map((m) => `<li>
    <div><b>${esc(m.motivo || (m.tipo === "retiro" ? "Retiro" : "Ingreso"))}</b><small>${esc(fechaCorta(fechaISOde(m.fecha)))}, ${horaDe(m.fecha)}</small></div>
    <strong class="movimientos__${m.tipo}">${m.tipo === "retiro" ? "−" : "+"} ${peso(m.monto)}</strong>
    ${conBorrar ? `<button type="button" class="boton-icono boton-icono--peligro" data-borrar-mov="${m.id}" title="Borrar" aria-label="Borrar movimiento">${icono("basura")}</button>` : ""}
  </li>`).join("")}</ul>`;
}

registrarPestana({
  id: "caja", titulo: "Caja", icono: "billete", roles: ["admin"], orden: 2.5,
  async mostrar(cont) {
    const [abierta, todas] = await Promise.all([Datos.cajaAbierta(), Datos.listar("cajas", { orden: [["abierta", false]] })]);
    pintarCaja(cont, abierta, todas.filter((c) => c.cerrada));
  },
});

function pintarCaja(cont, caja, cerradas) {
  const r = caja?.resumen;
  cont.innerHTML = `
    <div class="cabecera">
      <div><h1>Caja</h1><p>${caja ? `Abierta desde el ${esc(diaHora(caja.abierta))}` : "Cerrada"}</p></div>
      ${caja ? `<button type="button" class="boton" data-cerrar-caja>${icono("check")} Cerrar caja</button>`
        : `<button type="button" class="boton" data-abrir-caja>${icono("billete")} Abrir caja</button>`}
    </div>
    ${caja ? `
    <div class="kpis">
      <div class="kpi kpi--destacado"><span>Efectivo que debería haber</span><strong>${peso(r.esperado)}</strong></div>
      <div class="kpi"><span>Vendido en total</span><strong>${peso(r.debito + r.transferencia + r.efectivo)}</strong><small>${r.ventas} ${r.ventas === 1 ? "venta" : "ventas"}</small></div>
      ${MEDIOS.filter(([m]) => m !== "efectivo").map(([m, n]) => `<div class="kpi kpi--${m}"><span>${n}</span><strong>${peso(r[m])}</strong></div>`).join("")}
    </div>
    <div class="columnas columnas--iguales">
      <section class="tarjeta">
        <div class="tarjeta__cabeza"><h2>La cuenta del efectivo</h2></div>
        ${htmlCuentaCaja(caja, r)}
      </section>
      <section class="tarjeta">
        <div class="tarjeta__cabeza"><h2>Retiros e ingresos</h2><button type="button" class="boton-texto" data-mover>${icono("mas")} Anotar</button></div>
        ${caja.movimientos.length ? htmlMovimientos(caja.movimientos, true)
          : `<p class="vacio vacio--chico">Si sacas o agregas efectivo sin que sea una venta, anótalo aquí para que la caja cuadre.</p>`}
      </section>
    </div>` : `
    <section class="tarjeta caja-cerrada">
      ${icono("billete")}
      <h2>La caja está cerrada</h2>
      <p>Cuenta el efectivo que hay y ábrela para empezar la semana.</p>
    </section>`}
    <section class="tarjeta">
      <div class="tarjeta__cabeza"><h2>Cierres anteriores</h2></div>
      ${cerradas.length ? `<ul class="cierres">${cerradas.map((c) => {
        const q = cuadreCaja(c.contado, c.esperado);
        return `<li><button type="button" class="cierre" data-cierre="${c.id}">
          <span class="cierre__fecha"><strong>${esc(rangoCaja(c))}</strong><small>${c.ventas} ${c.ventas === 1 ? "venta" : "ventas"} · ${peso(c.debito + c.transferencia + c.efectivo)}</small></span>
          <span class="cierre__contado"><small>Contado</small><strong>${peso(c.contado)}</strong></span>
          <span class="chip chip--cuadre-${q.clase}">${q.texto}</span>
          ${icono("derecha")}
        </button></li>`;
      }).join("")}</ul>` : `<p class="vacio">Todavía no hay cierres.</p>`}
    </section>`;

  cont.querySelector("[data-abrir-caja]")?.addEventListener("click", () => abrirDialogoCaja(cerradas[0]));
  cont.querySelector("[data-cerrar-caja]")?.addEventListener("click", cerrarDialogoCaja);
  cont.querySelector("[data-mover]")?.addEventListener("click", () => abrirMovimiento(caja));
  cont.querySelectorAll("[data-cierre]").forEach((b) => b.addEventListener("click", () => verCierre(cerradas.find((c) => c.id === Number(b.dataset.cierre)))));
  cont.querySelectorAll("[data-borrar-mov]").forEach((b) => b.addEventListener("click", async () => {
    const m = caja.movimientos.find((x) => x.id === Number(b.dataset.borrarMov));
    if (!await confirmar(`¿Borrar este ${m.tipo} de ${peso(m.monto)}?`, { boton: "Borrar", peligro: true, detalle: m.motivo })) return;
    try { await Datos.borrar("caja_movimientos", m.id); aviso("Borrado"); recargarVista(); } catch (e) { mostrarError(e); }
  }));
}

// Ventana con un formulario corto: lee los campos, guarda y recarga
function dialogoFormulario({ titulo, antes = "", campos, boton, guardar, listo }) {
  const dlg = abrirDialogo({
    titulo, ancho: "chico",
    cuerpo: `<form class="formulario" novalidate>${antes}
      <div class="campos campos--una">${htmlCampos(campos)}</div>
      <div data-extra></div>
      <div class="dialogo__pie"><button type="button" class="boton boton--claro" data-cerrar>Cancelar</button><button class="boton" type="submit">${esc(boton)}</button></div>
    </form>`,
  });
  const form = dlg.querySelector("form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const valores = leerCampos(form, campos);
      await conBoton(form.querySelector("[type=submit]"), () => guardar(valores));
      dlg.close();
      aviso(listo);
      recargarVista();
    } catch (err) { mostrarError(err); }
  });
  form.elements[campos[0].nombre].focus();
  return dlg;
}

function abrirDialogoCaja(ultima) {
  dialogoFormulario({
    titulo: "Abrir caja", boton: "Abrir caja", listo: "Caja abierta",
    campos: [{
      nombre: "monto", etiqueta: "¿Cuánto efectivo hay en la caja?", tipo: "dinero", requerido: true,
      ayuda: ultima ? `En el último cierre se contaron ${peso(ultima.contado)}. Si no hay nada, escribe 0.` : "Si no hay nada, escribe 0.",
    }],
    guardar: ({ monto }) => Datos.abrirCaja(monto),
  });
}

function abrirMovimiento(caja) {
  dialogoFormulario({
    titulo: "Anotar retiro o ingreso", boton: "Guardar", listo: "Anotado",
    campos: [
      { nombre: "tipo", etiqueta: "¿Qué pasó?", tipo: "select", requerido: true, opciones: [["retiro", "Saqué efectivo de la caja"], ["ingreso", "Puse efectivo en la caja"]] },
      { nombre: "monto", etiqueta: "Monto", tipo: "dinero", requerido: true },
      { nombre: "motivo", etiqueta: "Motivo", requerido: true, ayuda: "Ej.: pago a proveedor, sencillo, retiro del dueño" },
    ],
    guardar: async (v) => {
      if (!v.monto) throw new Error("El monto tiene que ser mayor que cero.");
      await Datos.moverCaja(caja.id, v);
    },
  });
}

async function cerrarDialogoCaja() {
  // Se vuelve a leer por si entró una venta desde que se abrió la pantalla
  let caja;
  try { caja = await Datos.cajaAbierta(); } catch (e) { mostrarError(e); return; }
  if (!caja) { recargarVista(); return; }
  const r = caja.resumen;
  const dlg = dialogoFormulario({
    titulo: "Cerrar caja", boton: "Cerrar caja", listo: "Caja cerrada",
    antes: `${htmlCuentaCaja(caja, r)}
      <p class="nota">Además: ${peso(r.debito)} en débito y ${peso(r.transferencia)} en transferencias. Compáralo con la máquina y el banco.</p>`,
    campos: [
      { nombre: "contado", etiqueta: "¿Cuánto efectivo contaste?", tipo: "dinero", requerido: true },
      { nombre: "nota", etiqueta: "Nota", ayuda: "Por ejemplo, por qué faltó o sobró" },
    ],
    guardar: ({ contado, nota }) => Datos.cerrarCaja(caja.id, contado, nota),
  });
  const extra = dlg.querySelector("[data-extra]");
  dlg.querySelector("[name=contado]").addEventListener("input", (e) => {
    const n = leerEntero(e.target.value);
    const q = Number.isInteger(n) && n >= 0 ? cuadreCaja(n, r.esperado) : null;
    extra.innerHTML = q ? `<p class="cuadre cuadre--${q.clase}">${icono(q.clase === "ok" ? "check" : "alerta")}<span>${q.texto}</span></p>` : "";
  });
}

async function verCierre(c) {
  let movimientos;
  try { movimientos = await Datos.listar("caja_movimientos", { donde: { caja_id: c.id }, orden: [["fecha"]] }); } catch (e) { mostrarError(e); return; }
  const q = cuadreCaja(c.contado, c.esperado);
  abrirDialogo({
    titulo: `Caja del ${rangoCaja(c)}`,
    cuerpo: `
      <dl class="consulta__datos">
        <div><dt>Se abrió</dt><dd>${esc(diaHora(c.abierta))}</dd></div>
        <div><dt>Se cerró</dt><dd>${esc(diaHora(c.cerrada))}</dd></div>
      </dl>
      <div class="kpis">${MEDIOS.map(([m, n]) => `<div class="kpi kpi--${m}"><span>${n}</span><strong>${peso(c[m])}</strong></div>`).join("")}</div>
      ${htmlCuentaCaja(c, c)}
      <dl class="cuenta"><div><dt>Se contó</dt><dd>${peso(c.contado)}</dd></div></dl>
      <p class="cuadre cuadre--${q.clase}">${icono(q.clase === "ok" ? "check" : "alerta")}<span>${q.texto}</span></p>
      ${c.nota ? `<p class="nota">Nota: ${esc(c.nota)}</p>` : ""}
      ${movimientos.length ? `<h3 class="subtitulo">Retiros e ingresos</h3>${htmlMovimientos(movimientos)}` : ""}
      <div class="dialogo__pie"><button type="button" class="boton boton--claro" data-cerrar>Cerrar</button></div>`,
  });
}

// Aviso para Inicio: la caja está cerrada o ya lleva una semana abierta
function htmlAvisoCaja(caja) {
  const dias = caja ? diasAbierta(caja) : 0;
  if (caja && dias < DIAS_CAJA) return "";
  return `<a class="aviso-caja" href="#caja">${icono("billete")}<span>${caja ? `La caja lleva <b>${dias} días</b> abierta.` : "<b>La caja está cerrada.</b>"}</span><b class="aviso-caja__ir">${caja ? "Cerrar caja" : "Abrir caja"}</b></a>`;
}
