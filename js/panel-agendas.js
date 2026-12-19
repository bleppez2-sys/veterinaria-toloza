// Agendas: horas de la doctora y horas de peluquería. Las dos funcionan igual
// (semana, lista del día, nueva hora, cobrar); cambian los campos de cada una.
const AGENDAS = {};
const ESTADOS_HORA = { agendada: "Agendada", atendida: "Atendida", cancelada: "Cancelada" };

const telLink = (tel) => {
  const limpio = String(tel || "").replace(/[^\d+]/g, "");
  return limpio ? `<a href="tel:${limpio}">${esc(tel)}</a>` : "";
};

function crearAgenda(cfg) {
  const estado = { fecha: hoyISO() };
  const nueva = (valores = {}) => abrirHora(null, valores);
  AGENDAS[cfg.agenda] = { nueva, cobrar: (h) => accion("cobrar", h) };

  registrarPestana({
    id: cfg.id, titulo: cfg.titulo, icono: cfg.icono, roles: cfg.roles, orden: cfg.orden,
    async mostrar(cont) {
      const lunes = sumarDias(estado.fecha, -diaSemana(estado.fecha));
      const horas = await Datos.listar(cfg.tabla, { rango: ["fecha", lunes, sumarDias(lunes, 7)], orden: [["fecha"], ["hora"]] });
      pintar(cont, lunes, horas);
    },
  });

  function pintar(cont, lunes, horas) {
    const puedeEditar = cfg.editan.includes(Panel.sesion.rol);
    const hoy = hoyISO();
    const semana = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
    const delDia = horas.filter((h) => h.fecha === estado.fecha);
    const activas = delDia.filter((h) => h.estado !== "cancelada");
    const titulo = tituloDe({ titulo: cfg.titulo });

    cont.innerHTML = `
      <div class="cabecera">
        <div><h1>${esc(titulo)}</h1><p>${esc(cfg.descripcion)}</p></div>
        ${puedeEditar ? `<button type="button" class="boton" data-nueva>${icono("mas")} Nueva hora</button>` : ""}
      </div>
      <div class="semana">
        <button type="button" class="boton-icono" data-mover="-7" aria-label="Semana anterior">${icono("izquierda")}</button>
        <div class="semana__dias">${semana.map((dia) => {
          const n = horas.filter((h) => h.fecha === dia && h.estado !== "cancelada").length;
          return `<button type="button" class="dia ${dia === estado.fecha ? "dia--activo" : ""} ${dia === hoy ? "dia--hoy" : ""}" data-dia="${dia}">
            <span>${diaCorto(dia)}</span><strong>${Number(dia.slice(8))}</strong><small>${n ? `${n} ${n === 1 ? "hora" : "horas"}` : "—"}</small></button>`;
        }).join("")}</div>
        <button type="button" class="boton-icono" data-mover="7" aria-label="Semana siguiente">${icono("derecha")}</button>
        <div class="semana__ir">
          ${estado.fecha !== hoy ? `<button type="button" class="boton boton--claro boton--mini" data-dia="${hoy}">Hoy</button>` : ""}
          <input type="date" data-ir value="${estado.fecha}" aria-label="Ir a una fecha">
        </div>
      </div>
      <div class="tarjeta">
        <div class="tarjeta__cabeza">
          <h2>${esc(fechaLarga(estado.fecha))}</h2>
          <span class="tenue">${activas.length ? `${activas.length} ${activas.length === 1 ? "hora" : "horas"}${cfg.resumen ? ` · ${cfg.resumen(activas)}` : ""}` : ""}</span>
        </div>
        ${delDia.length ? `<ul class="horas">${delDia.map((h) => htmlHora(h, puedeEditar)).join("")}</ul>`
          : `<p class="vacio">No hay horas para este día.${puedeEditar ? " Agrega una con «Nueva hora»." : ""}</p>`}
      </div>`;

    cont.querySelector("[data-nueva]")?.addEventListener("click", () => nueva());
    cont.querySelectorAll("[data-dia]").forEach((b) => b.addEventListener("click", () => { estado.fecha = b.dataset.dia; recargarVista(); }));
    cont.querySelectorAll("[data-mover]").forEach((b) => b.addEventListener("click", () => { estado.fecha = sumarDias(estado.fecha, Number(b.dataset.mover)); recargarVista(); }));
    cont.querySelector("[data-ir]").addEventListener("change", (e) => { if (e.target.value) { estado.fecha = e.target.value; recargarVista(); } });
    cont.querySelector(".horas")?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-accion]");
      if (b) accion(b.dataset.accion, delDia.find((h) => h.id === Number(b.closest("[data-id]").dataset.id)));
    });
  }

  function htmlHora(h, puedeEditar) {
    const pagada = Boolean(h.venta_id);
    const chip = pagada ? ["pagada", "Pagada"] : [h.estado, ESTADOS_HORA[h.estado]];
    const admin = esAdmin();
    let acciones = "";
    if (puedeEditar) {
      acciones = `<div class="hora__acciones">
        ${cfg.botones?.(h) ?? ""}
        ${admin && !pagada && h.estado !== "cancelada" ? `<button type="button" class="boton boton--mini" data-accion="cobrar">${icono("carrito")} Cobrar</button>` : ""}
        ${h.estado === "agendada" ? `<button type="button" class="boton boton--claro boton--mini" data-accion="atendida">${icono("check")} Atendida</button>` : ""}
        ${h.estado === "cancelada" ? `<button type="button" class="boton boton--claro boton--mini" data-accion="reactivar">Reactivar</button>` : ""}
        <button type="button" class="boton-icono" data-accion="editar" aria-label="Editar" title="Editar o cambiar de día">${icono("lapiz")}</button>
        ${h.estado === "agendada" ? `<button type="button" class="boton-icono boton-icono--peligro" data-accion="cancelar" aria-label="Cancelar hora" title="Cancelar hora">${icono("anular")}</button>`
          : admin ? `<button type="button" class="boton-icono boton-icono--peligro" data-accion="borrar" aria-label="Borrar" title="Borrar">${icono("basura")}</button>` : ""}
      </div>`;
    }
    return `<li class="hora hora--${h.estado}" data-id="${h.id}">
      <div class="hora__hora">${horaCorta(h.hora)}</div>
      <div class="hora__info">${cfg.detalle(h)}</div>
      <span class="chip chip--${chip[0]}">${chip[1]}</span>
      ${acciones}
    </li>`;
  }

  async function accion(nombre, h) {
    try {
      if (nombre === "editar") return abrirHora(h);
      if (cfg.acciones?.[nombre]) return cfg.acciones[nombre](h);
      if (nombre === "cobrar" && cfg.cobrar) return cfg.cobrar(h);
      if (nombre === "cobrar") return abrirNuevaVenta({ lineas: (servicios) => [cfg.lineaCobro(h, servicios)], hora: { agenda: cfg.agenda, id: h.id } });
      if (nombre === "atendida") { await Datos.actualizar(cfg.tabla, h.id, { estado: "atendida" }); aviso("Marcada como atendida"); }
      if (nombre === "reactivar") { await Datos.actualizar(cfg.tabla, h.id, { estado: "agendada" }); aviso("Hora reactivada"); }
      if (nombre === "cancelar") {
        if (!await confirmar(`¿Cancelar la hora de las ${horaCorta(h.hora)}?`, { boton: "Cancelar hora", peligro: true, detalle: "Queda en la lista como cancelada; después la puedes reactivar o borrar." })) return;
        await Datos.actualizar(cfg.tabla, h.id, { estado: "cancelada" });
        aviso("Hora cancelada");
      }
      if (nombre === "borrar") {
        if (!await confirmar("¿Borrar esta hora?", { boton: "Borrar", peligro: true, detalle: h.venta_id ? "La venta asociada no se borra." : "" })) return;
        await Datos.borrar(cfg.tabla, h.id);
        aviso("Hora borrada");
      }
      recargarVista();
    } catch (e) { mostrarError(e); }
  }

  async function abrirHora(hora = null, valoresIniciales = {}) {
    let extra = {};
    try { extra = (await cfg.cargarExtra?.()) || {}; } catch (e) { mostrarError(e); return; }
    const campos = cfg.campos(extra);
    const valores = hora ? { ...hora, hora: horaCorta(hora.hora) } : { fecha: estado.fecha, ...valoresIniciales };
    const dlg = abrirDialogo({
      titulo: hora ? "Editar hora" : `Nueva hora · ${cfg.nombreCorto}`,
      cuerpo: `<form class="formulario">
        <div class="campos">${htmlCampos(campos, valores)}</div>
        <div class="dialogo__pie"><button type="button" class="boton boton--claro" data-cerrar>Cancelar</button><button class="boton" type="submit">Guardar</button></div>
      </form>`,
    });
    const form = dlg.querySelector("form");
    cfg.alAbrirFormulario?.(form, extra, Boolean(hora));
    if (!hora) form.querySelector("[name=hora]").focus();

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const datos = leerCampos(form, campos);
        // ¿Ya hay otra hora a esa misma hora ese día?
        const mismas = (await Datos.listar(cfg.tabla, { donde: { fecha: datos.fecha } }))
          .filter((x) => horaCorta(x.hora) === datos.hora && x.estado !== "cancelada" && x.id !== hora?.id);
        if (mismas.length && !await confirmar(`Ya hay una hora a las ${datos.hora} ese día`, {
          boton: "Agendar igual", detalle: `Está ${cfg.quien(mismas[0])}. ¿Quieres agendar de todas formas?`,
        })) return;
        await conBoton(form.querySelector("[type=submit]"), () => (hora ? Datos.actualizar(cfg.tabla, hora.id, datos) : Datos.insertar(cfg.tabla, datos)));
        dlg.close();
        estado.fecha = datos.fecha;
        aviso(hora ? "Hora actualizada" : "Hora agendada");
        recargarVista();
      } catch (err) { mostrarError(err); }
    });
  }
}

// ---------- Doctora ----------
crearAgenda({
  agenda: "doctora", id: "doctora", tabla: "horas_doctora", orden: 4, icono: "estetoscopio",
  roles: ["admin", "doctora"], editan: ["admin", "doctora"],
  titulo: { admin: "Agenda doctora", doctora: "Mis horas" },
  nombreCorto: "doctora",
  descripcion: "Consultas agendadas con la doctora.",
  // «Atender» abre la consulta con sus notas y las visitas anteriores (panel-doctora.js)
  // (administración solo ve el botón «Notas»: atender es cosa de la doctora)
  botones: (h) => {
    if (h.estado === "cancelada") return "";
    const atender = h.estado === "agendada" && !esAdmin();
    const receta = esAdmin() && h.venta_id && h.receta_estado === "pendiente"
      ? `<button type="button" class="boton boton--mini" data-accion="cobrar-receta">${icono("pastilla")} Cobrar receta</button>` : "";
    return `${receta}<button type="button" class="boton ${atender ? "" : "boton--claro"} boton--mini" data-accion="consulta">${icono(atender ? "estetoscopio" : "nota")} ${atender ? "Atender" : "Notas"}</button>`;
  },
  acciones: { consulta: (h) => abrirConsulta(h), "cobrar-receta": (h) => cobrarConsulta(h) },
  // Cobrar la consulta incluye la receta, si la doctora dejó una
  cobrar: (h) => cobrarConsulta(h),
  campos: () => [
    { nombre: "fecha", etiqueta: "Fecha", tipo: "date", requerido: true },
    { nombre: "hora", etiqueta: "Hora", tipo: "time", requerido: true },
    { nombre: "mascota", etiqueta: "Nombre de la mascota", requerido: true },
    { nombre: "tutor", etiqueta: "Tutor o tutora", requerido: true },
    { nombre: "telefono", etiqueta: "Teléfono", tipo: "tel" },
    { nombre: "ficha", etiqueta: "N.º de ficha" },
    { nombre: "motivo", etiqueta: "Motivo de la consulta", tipo: "textarea", requerido: true, ancho: "completo" },
  ],
  quien: (h) => `${h.mascota} (${h.tutor})`,
  detalle: (h) => `
    <strong>${esc(h.mascota)}</strong> <span class="tenue">· ${esc(h.tutor)}</span>
    ${h.motivo ? `<p>${esc(h.motivo)}</p>` : ""}
    ${h.notas ? `<p class="hora__notas">${icono("nota")}<span>${esc(h.notas)}</span></p>` : ""}
    ${htmlRecetaCorta(h)}
    <small>${[h.ficha ? `Ficha ${esc(h.ficha)}` : "Sin ficha", telLink(h.telefono)].filter(Boolean).join(" · ")}</small>`,
  lineaCobro: (h, servicios) => lineaConsulta(h, servicios),
});

// ---------- Peluquería ----------
const SERVICIOS_PELUQUERIA = ["Baño", "Baño + peluquería", "Peluquería"];

crearAgenda({
  agenda: "peluqueria", id: "peluqueria", tabla: "horas_peluqueria", orden: 5, icono: "tijeras",
  roles: ["admin", "peluqueria"], editan: ["admin", "peluqueria"],
  titulo: { admin: "Peluquería", peluqueria: "Mis horas" },
  nombreCorto: "peluquería",
  descripcion: "Baños y peluquería agendados.",
  // «Atender» abre el servicio con sus notas y las visitas anteriores (panel-peluqueria.js)
  botones: (h) => {
    if (h.estado === "cancelada") return "";
    const atender = h.estado === "agendada" && !esAdmin();
    return `${!esAdmin() && h.estado === "atendida" ? htmlAvisarListo(h, true) : ""}<button type="button" class="boton ${atender ? "" : "boton--claro"} boton--mini" data-accion="servicio">${icono(atender ? "tijeras" : "nota")} ${atender ? "Atender" : "Notas"}</button>`;
  },
  acciones: { servicio: (h) => abrirServicioPeluqueria(h) },
  cargarExtra: async () => ({ servicios: await Datos.listar("servicios", { donde: { tipo: "peluqueria", activo: true }, orden: [["orden"], ["nombre"]] }) }),
  campos: ({ servicios = [] }) => {
    const nombres = servicios.length ? servicios.map((s) => s.nombre) : SERVICIOS_PELUQUERIA;
    return [
      { nombre: "fecha", etiqueta: "Fecha", tipo: "date", requerido: true },
      { nombre: "hora", etiqueta: "Hora", tipo: "time", requerido: true },
      { nombre: "tutor", etiqueta: "Tutor o tutora", requerido: true },
      { nombre: "telefono", etiqueta: "Teléfono", tipo: "tel", requerido: true },
      { nombre: "mascota", etiqueta: "Nombre de la mascota" },
      { nombre: "raza", etiqueta: "Raza" },
      { nombre: "peso_kg", etiqueta: "Peso (kg)", tipo: "decimal", requerido: true },
      { nombre: "servicio", etiqueta: "Servicio", tipo: "select", requerido: true, opciones: nombres.map((n) => [n, n]) },
      { nombre: "valor", etiqueta: "Valor", tipo: "dinero", requerido: true },
    ];
  },
  // Al elegir el servicio se pone su precio (se puede cambiar, por ejemplo según el tamaño)
  alAbrirFormulario: (form, { servicios = [] }, editando) => {
    const ponerPrecio = () => {
      const s = servicios.find((x) => x.nombre === form.servicio.value);
      if (s?.precio > 0) form.valor.value = numeroParaCampo(s.precio);
    };
    form.servicio.addEventListener("change", ponerPrecio);
    if (!editando) ponerPrecio();
  },
  quien: (h) => `${h.mascota || "la mascota"} de ${h.tutor}`,
  resumen: (horas) => `${peso(horas.reduce((s, h) => s + h.valor, 0))} en servicios`,
  detalle: (h) => `
    <strong>${esc(h.mascota || h.tutor)}</strong>${h.mascota ? ` <span class="tenue">· ${esc(h.tutor)}</span>` : ""}
    <p>${esc(h.servicio)} · <b>${peso(h.valor)}</b></p>
    ${h.notas ? `<p class="hora__notas">${icono("nota")}<span>${esc(h.notas)}</span></p>` : ""}
    <small>${[h.raza ? esc(h.raza) : "", h.peso_kg != null ? `${String(h.peso_kg).replace(".", ",")} kg` : "", telLink(h.telefono)].filter(Boolean).join(" · ")}</small>`,
  lineaCobro: (h, servicios) => {
    const s = servicios.find((x) => x.tipo === "peluqueria" && x.nombre === h.servicio);
    return {
      tipo: "peluqueria", servicio_id: s?.id ?? null, producto_id: null, cantidad: 1,
      descripcion: `${h.servicio} – ${h.mascota || h.tutor}`, precio_unitario: h.valor > 0 ? h.valor : null,
    };
  },
});
