// Inicio: resumen del día para administración.
registrarPestana({
  id: "inicio", titulo: "Inicio", icono: "casa", roles: ["admin"], orden: 1,
  async mostrar(cont) {
    const hoy = hoyISO();
    const [ventas, horasDoctora, horasPeluqueria, productos, recetas, caja] = await Promise.all([
      Datos.ventas(inicioDia(hoy).toISOString(), finDia(hoy).toISOString()),
      Datos.listar("horas_doctora", { donde: { fecha: hoy }, orden: [["hora"]] }),
      Datos.listar("horas_peluqueria", { donde: { fecha: hoy }, orden: [["hora"]] }),
      Datos.listar("productos", { orden: [["stock"], ["nombre"]] }),
      Datos.listar("horas_doctora", { donde: { receta_estado: "pendiente" }, orden: [["fecha", false], ["hora", false]] }),
      Datos.cajaAbierta(),
    ]);
    const precioDe = (id) => productos.find((p) => p.id === id)?.precio || 0;
    const validas = ventas.filter((v) => !v.anulada);
    const suma = (campo) => validas.reduce((s, v) => s + v[campo], 0);
    const agenda = [
      ...horasDoctora.map((h) => ({ ...h, agenda: "doctora", quien: h.mascota, que: h.motivo })),
      ...horasPeluqueria.map((h) => ({ ...h, agenda: "peluqueria", quien: h.mascota || h.tutor, que: h.servicio })),
    ].filter((h) => h.estado !== "cancelada").sort((a, b) => horaCorta(a.hora).localeCompare(horaCorta(b.hora)));
    const pendientes = agenda.filter((h) => h.estado === "agendada").length;
    const bajos = productos.filter((p) => p.stock <= p.stock_minimo);
    // Peluquería marcó «terminado» y falta cobrar: el tutor puede venir a buscarla
    const listos = horasPeluqueria.filter((h) => h.estado === "atendida" && !h.venta_id);

    cont.innerHTML = `
      <div class="cabecera">
        <div><h1>Hola, ${esc(Panel.sesion.nombre)}</h1><p>${esc(fechaLarga(hoy))}</p></div>
      </div>
      <div class="accesos">
        <button type="button" class="acceso-rapido" data-rapido="venta">${icono("carrito")}<span>Nueva venta</span></button>
        <button type="button" class="acceso-rapido" data-rapido="doctora">${icono("estetoscopio")}<span>Hora con la doctora</span></button>
        <button type="button" class="acceso-rapido" data-rapido="peluqueria">${icono("tijeras")}<span>Hora de peluquería</span></button>
      </div>
      ${htmlAvisoCaja(caja)}
      ${recetas.length ? `
      <section class="tarjeta tarjeta--recetas">
        <div class="tarjeta__cabeza"><h2>${icono("pastilla")} Recetas por cobrar</h2><span class="tenue">Las deja la doctora al atender</span></div>
        <ul class="recetas">${recetas.map((h) => `
          <li data-id="${h.id}">
            <div class="recetas__quien"><strong>${esc(h.mascota)}</strong><small>${esc(h.tutor)} · ${h.fecha === hoy ? `hoy ${horaCorta(h.hora)}` : esc(fechaCorta(h.fecha))}</small></div>
            <ul class="recetas__items">${h.receta.map((r) => `<li><b>${r.cantidad}×</b> ${esc(r.nombre)}${r.indicaciones ? `<small>${esc(r.indicaciones)}</small>` : ""}</li>`).join("")}</ul>
            <div class="recetas__acciones">
              <span class="recetas__monto"><b>${peso(h.receta.reduce((s, r) => s + r.cantidad * precioDe(r.producto_id), 0))}</b>${!h.venta_id && h.estado !== "cancelada" ? ` <small>+ consulta</small>` : ""}</span>
              <button type="button" class="boton boton--mini" data-cobrar>${icono("carrito")} Cobrar</button>
              <button type="button" class="boton-texto" data-no-compro>No la compró</button>
            </div>
          </li>`).join("")}</ul>
      </section>` : ""}
      ${listos.length ? `
      <section class="tarjeta tarjeta--listos">
        <div class="tarjeta__cabeza"><h2>${icono("tijeras")} Listos para retirar</h2><span class="tenue">Peluquería ya terminó; falta cobrar</span></div>
        <ul class="recetas">${listos.map((h) => `
          <li data-id="${h.id}">
            <div class="recetas__quien"><strong>${esc(h.mascota || h.tutor)}</strong><small>${esc(h.tutor)} · ${horaCorta(h.hora)}</small></div>
            <div class="recetas__items"><span>${esc(h.servicio)}</span>${h.notas ? `<small>${esc(h.notas)}</small>` : ""}</div>
            <div class="recetas__acciones">
              <span class="recetas__monto"><b>${peso(h.valor)}</b></span>
              <button type="button" class="boton boton--mini" data-cobrar-pelu>${icono("carrito")} Cobrar</button>
            </div>
          </li>`).join("")}</ul>
      </section>` : ""}
      <div class="kpis">
        <a class="kpi kpi--destacado" href="#ventas"><span>Vendido hoy</span><strong>${peso(suma("total"))}</strong><small>${validas.length} ${validas.length === 1 ? "venta" : "ventas"}</small></a>
        ${MEDIOS.map(([m, n]) => `<div class="kpi kpi--${m}"><span>${n}</span><strong>${peso(suma(`pago_${m}`))}</strong></div>`).join("")}
        <a class="kpi" href="#doctora"><span>Horas de hoy</span><strong>${agenda.length}</strong><small>${pendientes} por atender</small></a>
      </div>
      <div class="columnas">
        <section class="tarjeta">
          <div class="tarjeta__cabeza"><h2>Agenda de hoy</h2><a href="#doctora" class="enlace">Ver agendas</a></div>
          ${agenda.length ? `<ul class="mini-agenda">${agenda.map((h) => `
            <li class="${h.estado !== "agendada" ? "mini-agenda--lista" : ""}">
              <strong>${horaCorta(h.hora)}</strong>
              <span class="mini-agenda__tipo mini-agenda__tipo--${h.agenda}">${icono(h.agenda === "doctora" ? "estetoscopio" : "tijeras")}</span>
              <div><b>${esc(h.quien)}</b><small>${esc(h.que)}</small></div>
              <span class="chip chip--${h.venta_id ? "pagada" : h.estado}">${h.venta_id ? "Pagada" : ESTADOS_HORA[h.estado]}</span>
            </li>`).join("")}</ul>` : `<p class="vacio">No hay horas agendadas para hoy.</p>`}
        </section>
        <section class="tarjeta">
          <div class="tarjeta__cabeza"><h2>Stock bajo</h2><a href="#stock" class="enlace">Ver stock</a></div>
          ${bajos.length ? `<ul class="mini-stock">${bajos.slice(0, 8).map((p) => `
            <li><span>${esc(p.nombre)}</span><span class="stock stock--${p.stock <= 0 ? "agotado" : "bajo"}">${p.stock <= 0 ? "Agotado" : `Quedan ${p.stock}`}</span></li>`).join("")}</ul>
            ${bajos.length > 8 ? `<p class="nota">Y ${bajos.length - 8} más.</p>` : ""}`
            : `<p class="vacio">${icono("check")} Todo con stock suficiente.</p>`}
        </section>
      </div>`;

    cont.querySelectorAll("[data-cobrar-pelu]").forEach((b) => b.addEventListener("click", () => {
      AGENDAS.peluqueria.cobrar(listos.find((h) => h.id === Number(b.closest("[data-id]").dataset.id)));
    }));
    cont.querySelector(".tarjeta--recetas .recetas")?.addEventListener("click", async (e) => {
      const fila = e.target.closest("[data-id]");
      const h = fila && recetas.find((x) => x.id === Number(fila.dataset.id));
      if (!h) return;
      if (e.target.closest("[data-cobrar]")) cobrarConsulta(h);
      if (e.target.closest("[data-no-compro]")) {
        if (!await confirmar(`¿${h.tutor} no compró la receta de ${h.mascota}?`, { boton: "No la compró", detalle: "Deja de aparecer aquí. La doctora lo verá en la consulta." })) return;
        try { await Datos.actualizar("horas_doctora", h.id, { receta_estado: "no_compro" }); aviso("Listo"); recargarVista(); } catch (err) { mostrarError(err); }
      }
    });
    cont.querySelectorAll("[data-rapido]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.rapido === "venta") abrirNuevaVenta();
      else AGENDAS[b.dataset.rapido].nueva({ fecha: hoy });
    }));
  },
});

// Inicio y «Mi día» se actualizan solos cada minuto (así recepción ve las recetas nuevas sin recargar),
// salvo que haya una ventana abierta o la pestaña del navegador no se esté mirando.
setInterval(() => {
  const pestana = document.querySelector("#vista")?.dataset.pestana;
  if (Panel.sesion && !document.hidden && !document.querySelector("dialog[open]") && ["inicio", "mi-dia", "mi-dia-peluqueria"].includes(pestana)) recargarVista();
}, 60000);
