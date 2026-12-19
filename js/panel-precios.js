// Precios de servicios, exámenes y peluquería. Se guardan solos al cambiarlos.
// Los precios de los productos están en Stock.
const GRUPOS_PRECIOS = [
  { tipo: "servicio", titulo: "Consultas y servicios", regla: `La doctora recibe el ${COMISION.servicio * 100} % de lo cobrado.`, icono: "estetoscopio", nuevo: "Nuevo servicio" },
  { tipo: "examen", titulo: "Exámenes", regla: `La doctora recibe ${peso(COMISION.examen)} por examen, sin importar el precio.`, icono: "matraz", nuevo: "Nuevo examen" },
  { tipo: "peluqueria", titulo: "Peluquería", regla: "No tiene comisión para la doctora.", icono: "tijeras", nuevo: "Nuevo servicio de peluquería" },
];

registrarPestana({
  id: "precios", titulo: "Precios", icono: "etiqueta", roles: ["admin"], orden: 6,
  async mostrar(cont) {
    const servicios = await Datos.listar("servicios", { orden: [["orden"], ["id"]] });
    pintarPrecios(cont, servicios);
  },
});

function pintarPrecios(cont, servicios, enfocar = null) {
  const sinPrecio = servicios.filter((s) => !s.precio).length;
  cont.innerHTML = `
    <div class="cabecera">
      <div><h1>Precios</h1><p>Los cambios se guardan solos. Los precios de los productos se cambian en <a href="#stock">Stock</a>.</p></div>
    </div>
    ${sinPrecio ? `<p class="alerta-linea">${icono("alerta")} Hay ${sinPrecio} ${sinPrecio === 1 ? "servicio" : "servicios"} sin precio. Al cobrarlos habrá que escribirlo a mano.</p>` : ""}
    <div class="grupos-precios">${GRUPOS_PRECIOS.map((g) => {
      const lista = servicios.filter((s) => s.tipo === g.tipo);
      return `<section class="tarjeta grupo-precios">
        <div class="grupo-precios__cabeza">
          <span class="grupo-precios__icono">${icono(g.icono)}</span>
          <div><h2>${g.titulo}</h2><small>${esc(g.regla)}</small></div>
        </div>
        <div class="precio-titulos"><span>Nombre</span><span>Precio</span><span title="Mostrar en la página pública">En la página</span><span></span></div>
        ${lista.map((s) => `
          <div class="precio-fila ${s.precio ? "" : "precio-fila--sin"}" data-id="${s.id}">
            <input data-campo="nombre" value="${esc(s.nombre)}" aria-label="Nombre" autocomplete="off">
            <input data-campo="precio" inputmode="numeric" value="${s.precio ? numeroParaCampo(s.precio) : ""}" placeholder="Sin precio" aria-label="Precio" autocomplete="off">
            <label class="interruptor" title="Mostrar en la página pública"><input type="checkbox" data-campo="mostrar_en_pagina" ${s.mostrar_en_pagina ? "checked" : ""} aria-label="Mostrar en la página"><span></span></label>
            <button type="button" class="boton-icono boton-icono--peligro" data-borrar aria-label="Borrar">${icono("basura")}</button>
          </div>`).join("") || `<p class="vacio">Sin servicios.</p>`}
        <button type="button" class="boton-texto" data-agregar="${g.tipo}">${icono("mas")} ${g.nuevo}</button>
      </section>`;
    }).join("")}</div>`;

  const buscar = (el) => servicios.find((s) => s.id === Number(el.closest("[data-id]").dataset.id));

  cont.addEventListener("change", async (e) => {
    const campo = e.target.dataset.campo;
    if (!campo) return;
    const s = buscar(e.target);
    let valor;
    if (campo === "mostrar_en_pagina") valor = e.target.checked;
    else if (campo === "precio") {
      valor = leerEntero(e.target.value) ?? 0;
      if (Number.isNaN(valor) || valor < 0) { aviso("El precio tiene que ser un número.", "error"); e.target.value = s.precio ? numeroParaCampo(s.precio) : ""; return; }
      e.target.value = valor ? numeroParaCampo(valor) : "";
      e.target.closest(".precio-fila").classList.toggle("precio-fila--sin", !valor);
    } else {
      valor = e.target.value.trim();
      if (!valor) { aviso("El nombre no puede quedar vacío.", "error"); e.target.value = s.nombre; return; }
    }
    try {
      await Datos.actualizar("servicios", s.id, { [campo]: valor });
      s[campo] = valor;
      aviso("Guardado");
    } catch (err) { mostrarError(err); }
  });

  cont.addEventListener("click", async (e) => {
    const agregar = e.target.closest("[data-agregar]");
    if (agregar) {
      const tipo = agregar.dataset.agregar;
      const grupo = GRUPOS_PRECIOS.find((g) => g.tipo === tipo);
      try {
        const nuevo = await Datos.insertar("servicios", {
          nombre: grupo.nuevo, tipo, precio: 0, mostrar_en_pagina: true, activo: true,
          orden: Math.max(0, ...servicios.filter((s) => s.tipo === tipo).map((s) => s.orden)) + 1,
        });
        recargarDespues(cont, nuevo.id);
      } catch (err) { mostrarError(err); }
      return;
    }
    if (e.target.closest("[data-borrar]")) {
      const s = buscar(e.target);
      if (!await confirmar(`¿Borrar «${s.nombre}»?`, { boton: "Borrar", peligro: true, detalle: "Las ventas anteriores se mantienen con su nombre y precio." })) return;
      try { await Datos.borrar("servicios", s.id); aviso("Borrado"); recargarDespues(cont); } catch (err) { mostrarError(err); }
    }
  });

  if (enfocar) {
    const input = cont.querySelector(`[data-id="${enfocar}"] [data-campo="nombre"]`);
    input?.focus();
    input?.select();
  }
}

// Vuelve a pintar en el mismo contenedor (los eventos se conectan a uno nuevo)
async function recargarDespues(cont, enfocar = null) {
  try {
    const servicios = await Datos.listar("servicios", { orden: [["orden"], ["id"]] });
    const nuevo = cont.cloneNode(false);
    cont.replaceWith(nuevo);
    pintarPrecios(nuevo, servicios, enfocar);
  } catch (e) { mostrarError(e); }
}
