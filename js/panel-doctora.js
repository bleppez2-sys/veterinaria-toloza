// Panel de la doctora: «Mi día», la consulta (notas, receta y visitas anteriores) y «Pacientes».
// La receta se arma con el catálogo y su stock real; le llega a recepción, que la cobra desde
// Inicio o desde la agenda. Lo recetado que se vende le da a la doctora su porcentaje (COMISION.recetado).

const ahoraChile = () => formatoHoraChile.format(new Date());
const clavePaciente = (h) => (h.ficha ? `f:${normalizar(h.ficha)}` : `m:${normalizar(h.mascota)}|${normalizar(h.tutor)}`);
const ordenarConsultas = (lista) => lista.sort((a, b) => b.fecha.localeCompare(a.fecha) || horaCorta(b.hora).localeCompare(horaCorta(a.hora)));
const ESTADOS_RECETA = { pendiente: "Receta por cobrar", cobrada: "Receta cobrada", no_compro: "No compró la receta" };

// Todas las consultas del mismo paciente: por n.º de ficha o, si no tiene, por mascota + tutor
async function consultasDelPaciente(h) {
  const lista = h.ficha
    ? await Datos.listar("horas_doctora", { donde: { ficha: h.ficha } })
    : await Datos.buscarConsultas(h.mascota, 300);
  const clave = clavePaciente(h);
  return ordenarConsultas(lista.filter((x) => clavePaciente(x) === clave && x.estado !== "cancelada"));
}

// "2× Antiparasitario · 1 comprimido al día" (para listas)
const textoReceta = (r) => `${r.cantidad}× ${r.nombre}${r.indicaciones ? ` · ${r.indicaciones}` : ""}`;
function htmlRecetaCorta(h) {
  if (!h.receta?.length) return "";
  return `<div class="receta-corta receta-corta--${h.receta_estado || "pendiente"}">
    <span class="receta-corta__estado">${icono("pastilla")} ${ESTADOS_RECETA[h.receta_estado] || "Receta"}</span>
    <ul>${h.receta.map((r) => `<li>${esc(textoReceta(r))}</li>`).join("")}</ul>
  </div>`;
}

function htmlVisitas(visitas, actual = null) {
  if (!visitas.length) return `<p class="vacio vacio--chico">Es su primera consulta.</p>`;
  const hoy = hoyISO();
  return `<ol class="visitas">${visitas.map((v) => {
    const futura = v.fecha > hoy || (v.fecha === hoy && v.estado === "agendada");
    return `<li class="${v.id === actual ? "visitas--actual" : ""}">
      <div class="visitas__fecha"><strong>${esc(fechaCorta(v.fecha))}</strong><small>${v.fecha.slice(0, 4)}</small></div>
      <div class="visitas__texto">
        <b>${esc(v.motivo || "Consulta")}</b>
        ${v.id === actual ? `<span class="chip chip--agendada">Esta consulta</span>` : futura ? `<span class="chip chip--agendada">Agendada ${horaCorta(v.hora)}</span>` : ""}
        ${v.notas ? `<p>${esc(v.notas)}</p>` : v.id === actual || futura || v.receta?.length ? "" : `<p class="tenue">Sin notas.</p>`}
        ${v.receta?.length ? `<p class="visitas__receta">${icono("pastilla")}<span>${v.receta.map((r) => esc(textoReceta(r))).join("<br>")}</span></p>` : ""}
      </div>
    </li>`;
  }).join("")}</ol>`;
}

// ---------- Cobro (recepción) ----------
function lineaConsulta(h, servicios) {
  const s = servicios.find((x) => x.tipo === "servicio" && /consulta/i.test(x.nombre)) || servicios.find((x) => x.tipo === "servicio");
  return {
    tipo: "servicio", servicio_id: s?.id ?? null, producto_id: null, cantidad: 1,
    descripcion: `${s?.nombre ?? "Consulta"} – ${h.mascota}`, precio_unitario: s?.precio > 0 ? s.precio : null,
  };
}

// Cobra lo que falte de una consulta: la consulta (si no se ha pagado) y la receta (si está pendiente)
function cobrarConsulta(h) {
  const conConsulta = !h.venta_id && h.estado !== "cancelada";
  const conReceta = h.receta_estado === "pendiente" && h.receta?.length > 0;
  let faltan = [];
  abrirNuevaVenta({
    titulo: `Cobrar ${conConsulta && conReceta ? "consulta y receta" : conConsulta ? "consulta" : "receta"} · ${h.mascota}`,
    lineas: (servicios, productos) => {
      const receta = [];
      for (const r of conReceta ? h.receta : []) {
        const p = productos.find((x) => x.id === r.producto_id);
        if (!p) { faltan.push(r.nombre); continue; }
        receta.push({
          tipo: "producto", producto_id: p.id, servicio_id: null, descripcion: p.nombre, cantidad: r.cantidad,
          precio_unitario: p.precio > 0 ? p.precio : null, stock: p.stock, recetado: true, indicaciones: r.indicaciones,
        });
      }
      if (faltan.length) setTimeout(() => aviso(`Ya no está en el catálogo: ${faltan.join(", ")}`, "error"), 300);
      return [...(conConsulta ? [lineaConsulta(h, servicios)] : []), ...receta];
    },
    hora: conConsulta ? { agenda: "doctora", id: h.id } : null,
    recetaHoraId: conReceta ? h.id : null,
  });
}

// ---------- La consulta ----------
async function abrirConsulta(h) {
  let visitas, productos;
  try {
    [visitas, productos] = await Promise.all([consultasDelPaciente(h), Datos.listar("productos", { orden: [["nombre"]] })]);
  } catch (e) { mostrarError(e); return; }
  const anteriores = visitas.filter((v) => v.id !== h.id);
  const porAtender = h.estado === "agendada";
  // Una receta ya cobrada (o que no se compró) queda solo para mirar
  const recetaEditable = !["cobrada", "no_compro"].includes(h.receta_estado);
  let receta = (h.receta || []).map((r) => ({ ...r }));
  const catalogo = productos.map((p) => ({ ...p, buscar: normalizar(`${p.nombre} ${p.categoria} ${p.descripcion}`) }));

  const dlg = abrirDialogo({
    titulo: `${porAtender ? "Atender a" : "Consulta de"} ${h.mascota}`, ancho: "ancho",
    cuerpo: `<div class="consulta">
      <div class="consulta__principal">
        <dl class="consulta__datos">
          <div><dt>Día</dt><dd>${esc(fechaLarga(h.fecha))}, ${horaCorta(h.hora)}</dd></div>
          <div><dt>Tutor o tutora</dt><dd>${esc(h.tutor)}</dd></div>
          <div><dt>Teléfono</dt><dd>${telLink(h.telefono) || `<span class="tenue">—</span>`}</dd></div>
          <div><dt>N.º de ficha</dt><dd>${h.ficha ? esc(h.ficha) : `<span class="tenue">Sin ficha</span>`}</dd></div>
        </dl>
        <div class="consulta__motivo"><span>Motivo</span><p>${esc(h.motivo || "—")}</p></div>
        <form class="formulario">
          <label class="campo"><span>Notas de la consulta</span>
            <textarea name="notas" rows="5" placeholder="Diagnóstico, tratamiento, indicaciones, próximo control…">${esc(h.notas || "")}</textarea>
            <small>Las ven la doctora y administración. También salen en la ficha, si no las quitas.</small></label>
          <section class="receta">
            <div class="receta__cabeza">
              <h3>${icono("pastilla")} Receta</h3>
              ${h.receta_estado && h.receta?.length ? `<span class="chip chip--receta-${h.receta_estado}">${ESTADOS_RECETA[h.receta_estado]}</span>` : ""}
            </div>
            ${recetaEditable ? `
            <div class="nv__buscar">
              <label class="buscador">${icono("buscar")}<input type="search" data-receta-buscar placeholder="Buscar remedio o producto del catálogo…" autocomplete="off"></label>
              <div class="nv__resultados" data-receta-resultados hidden></div>
            </div>` : ""}
            <ul class="receta__lista" data-receta-lista></ul>
            <p class="receta__pie" data-receta-pie></p>
          </section>
          <div class="dialogo__pie">
            <div class="consulta__control">
              <button type="button" class="boton-texto" data-control>${icono("calendario")} Agendar control</button>
              <button type="button" class="boton-texto" data-ficha>${icono("imprimir")} Guardar y ver ficha</button>
            </div>
            <button type="submit" class="boton ${porAtender ? "boton--claro" : ""}" data-guardar>Guardar</button>
            ${porAtender ? `<button type="submit" class="boton" data-atendida>${icono("check")} Guardar y marcar atendida</button>` : ""}
          </div>
        </form>
      </div>
      <aside class="consulta__historial">
        <h3>${icono("nota")} Visitas anteriores <span class="tenue">${anteriores.length || ""}</span></h3>
        ${htmlVisitas(anteriores)}
      </aside>
    </div>`,
  });
  const form = dlg.querySelector("form");
  const lista = dlg.querySelector("[data-receta-lista]");
  const pie = dlg.querySelector("[data-receta-pie]");
  const buscar = dlg.querySelector("[data-receta-buscar]");
  const resultados = dlg.querySelector("[data-receta-resultados]");
  const stockDe = (id) => productos.find((p) => p.id === id)?.stock ?? 0;

  function pintarReceta() {
    if (!receta.length) {
      lista.innerHTML = recetaEditable ? `<li class="receta__vacia">Sin remedios recetados. Busca arriba para agregar.</li>` : "";
      pie.textContent = "";
      return;
    }
    lista.innerHTML = receta.map((r, i) => {
      const stock = stockDe(r.producto_id);
      const falta = r.cantidad > stock;
      return `<li class="receta__item ${falta ? "receta__item--aviso" : ""}" data-i="${i}">
        <div class="receta__nombre"><strong>${esc(r.nombre)}</strong>
          <small class="${falta ? "texto-aviso" : ""}">${stock <= 0 ? "Sin stock" : falta ? `Solo quedan ${stock}` : `Quedan ${stock}`}</small></div>
        ${recetaEditable ? `
          <label class="receta__cant"><span class="oculto">Cantidad</span><input data-campo="cantidad" inputmode="numeric" value="${r.cantidad}" autocomplete="off"></label>
          <button type="button" class="boton-icono" data-quitar aria-label="Quitar">${icono("x")}</button>
          <input class="receta__indic" data-campo="indicaciones" value="${esc(r.indicaciones || "")}" placeholder="Indicaciones (ej.: 1 cada 12 h por 7 días)" autocomplete="off">`
        : `<span class="receta__cant-fija">${r.cantidad}×</span>${r.indicaciones ? `<p class="receta__indic-fija">${esc(r.indicaciones)}</p>` : ""}`}
      </li>`;
    }).join("");
    const total = receta.reduce((s, r) => s + r.cantidad * (productos.find((p) => p.id === r.producto_id)?.precio || 0), 0);
    pie.innerHTML = recetaEditable
      ? `${total ? `Aprox. <b>${peso(total)}</b> · ` : ""}Al guardar, la receta le llega a recepción para cobrarla.`
      : h.receta_estado === "cobrada" ? "Recepción ya la cobró." : "El tutor no la compró.";
  }

  function pintarResultados() {
    const q = normalizar(buscar.value.trim());
    if (!q) { resultados.hidden = true; resultados.innerHTML = ""; return; }
    const palabras = q.split(/\s+/);
    const hallados = catalogo.filter((x) => palabras.every((p) => x.buscar.includes(p))).slice(0, 8);
    resultados.hidden = false;
    resultados.innerHTML = hallados.length
      ? hallados.map((x) => `<button type="button" class="resultado ${x.stock <= 0 ? "resultado--sin" : ""}" data-id="${x.id}" ${x.stock <= 0 ? "disabled" : ""}>
          <span><strong>${esc(x.nombre)}</strong><small>${esc(x.categoria)} · ${x.stock > 0 ? `quedan ${x.stock}` : "sin stock"}</small></span>
          <span class="resultado__precio">${x.precio ? peso(x.precio) : ""}</span></button>`).join("")
      : `<p class="vacio">No hay nada en el catálogo con “${esc(buscar.value)}”.</p>`;
  }

  if (recetaEditable) {
    buscar.addEventListener("input", pintarResultados);
    buscar.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      resultados.querySelector("[data-id]:not([disabled])")?.click();
    });
    resultados.addEventListener("click", (e) => {
      const b = e.target.closest("[data-id]");
      if (!b || b.disabled) return;
      const p = productos.find((x) => x.id === Number(b.dataset.id));
      const ya = receta.find((r) => r.producto_id === p.id);
      if (ya) ya.cantidad += 1;
      else receta.push({ producto_id: p.id, nombre: p.nombre, cantidad: 1, indicaciones: "" });
      buscar.value = "";
      pintarResultados();
      pintarReceta();
      if (!ya) lista.querySelector(`[data-i="${receta.length - 1}"] [data-campo=indicaciones]`)?.focus();
    });
    lista.addEventListener("input", (e) => {
      const fila = e.target.closest("[data-i]");
      if (!fila) return;
      const r = receta[Number(fila.dataset.i)];
      if (e.target.dataset.campo === "indicaciones") r.indicaciones = e.target.value;
      if (e.target.dataset.campo === "cantidad") {
        const n = leerEntero(e.target.value);
        r.cantidad = Number.isInteger(n) && n > 0 ? n : 0;
        const stock = stockDe(r.producto_id);
        fila.classList.toggle("receta__item--aviso", r.cantidad > stock);
      }
    });
    lista.addEventListener("change", (e) => { if (e.target.dataset.campo === "cantidad") pintarReceta(); });
    lista.addEventListener("click", (e) => {
      if (!e.target.closest("[data-quitar]")) return;
      receta.splice(Number(e.target.closest("[data-i]").dataset.i), 1);
      pintarReceta();
    });
  }
  pintarReceta();
  form.notas.focus();
  form.notas.setSelectionRange(form.notas.value.length, form.notas.value.length);

  const cambiosDe = () => {
    const cambios = { notas: form.notas.value.trim() };
    if (recetaEditable) {
      const limpia = receta.filter((r) => r.cantidad > 0).map((r) => ({ ...r, indicaciones: r.indicaciones.trim() }));
      cambios.receta = limpia;
      cambios.receta_estado = limpia.length ? "pendiente" : "";
    }
    return cambios;
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const boton = e.submitter || form.querySelector("[data-guardar]");
    const cambios = cambiosDe();
    if (boton.hasAttribute("data-atendida")) cambios.estado = "atendida";
    const recetaNueva = recetaEditable && cambios.receta.length && JSON.stringify(cambios.receta) !== JSON.stringify(h.receta || []);
    try {
      await conBoton(boton, () => Datos.actualizar("horas_doctora", h.id, cambios));
      dlg.close();
      aviso(recetaNueva ? "Receta enviada a recepción" : cambios.estado ? `${h.mascota} quedó como atendida` : "Guardado");
      recargarVista();
    } catch (err) { mostrarError(err); }
  });
  dlg.querySelector("[data-control]").addEventListener("click", async (e) => {
    // Lo que ya escribió no se pierde: se guarda antes de abrir la nueva hora
    const boton = e.currentTarget;
    try { await conBoton(boton, () => Datos.actualizar("horas_doctora", h.id, cambiosDe())); } catch (err) { mostrarError(err); return; }
    dlg.close();
    AGENDAS.doctora.nueva({ fecha: sumarDias(hoyISO(), 7), mascota: h.mascota, tutor: h.tutor, telefono: h.telefono, ficha: h.ficha, motivo: `Control: ${h.motivo || "consulta"}` });
  });
  dlg.querySelector("[data-ficha]").addEventListener("click", async (e) => {
    let guardada;
    try { guardada = await conBoton(e.currentTarget, () => Datos.actualizar("horas_doctora", h.id, cambiosDe())); } catch (err) { mostrarError(err); return; }
    dlg.close();
    recargarVista();
    abrirFicha(guardada);
  });
}

// ---------- Mi día ----------
registrarPestana({
  id: "mi-dia", titulo: "Mi día", icono: "casa", roles: ["doctora"], orden: 0,
  async mostrar(cont) {
    const hoy = hoyISO();
    const manana = sumarDias(hoy, 1);
    const [horas, comisiones] = await Promise.all([
      Datos.listar("horas_doctora", { rango: ["fecha", hoy, sumarDias(hoy, 2)], orden: [["fecha"], ["hora"]] }),
      Datos.comisiones(inicioDia(`${hoy.slice(0, 8)}01`).toISOString(), finDia(hoy).toISOString()),
    ]);
    const deHoy = horas.filter((h) => h.fecha === hoy && h.estado !== "cancelada");
    const deManana = horas.filter((h) => h.fecha === manana && h.estado !== "cancelada");
    const pendientes = deHoy.filter((h) => h.estado === "agendada");
    const ahora = ahoraChile();
    // La próxima: la primera pendiente que no ha pasado hace más de una hora; si no, la primera pendiente
    const unaHoraAntes = `${dos(Math.max(0, Number(ahora.slice(0, 2)) - 1))}:${ahora.slice(3)}`;
    const proxima = pendientes.find((h) => horaCorta(h.hora) >= unaHoraAntes) || pendientes[0];
    const mes = comisiones.reduce((s, f) => s + f.comision, 0);
    const saludo = Number(ahora.slice(0, 2)) < 12 ? "Buenos días" : Number(ahora.slice(0, 2)) < 20 ? "Buenas tardes" : "Buenas noches";

    cont.innerHTML = `
      <div class="cabecera">
        <div><h1>${saludo}, ${esc(Panel.sesion.nombre)}</h1><p>${esc(fechaLarga(hoy))}</p></div>
        <button type="button" class="boton boton--claro" data-nueva>${icono("mas")} Agendar hora</button>
      </div>
      <div class="kpis">
        <div class="kpi kpi--destacado"><span>Consultas de hoy</span><strong>${deHoy.length}</strong><small>${pendientes.length ? `${pendientes.length} por atender` : deHoy.length ? "Todas atendidas" : "Día libre"}</small></div>
        <div class="kpi"><span>Atendidas hoy</span><strong>${deHoy.length - pendientes.length}</strong></div>
        <div class="kpi"><span>Mañana</span><strong>${deManana.length}</strong><small>${deManana.length === 1 ? "consulta" : "consultas"}</small></div>
        <a class="kpi" href="#pagos"><span>Te corresponde este mes</span><strong>${peso(mes)}</strong><small>Ver detalle</small></a>
      </div>
      ${proxima ? `
      <section class="proxima">
        <div class="proxima__hora"><span>${horaCorta(proxima.hora) < ahora ? "Atrasada" : "Próxima"}</span><strong>${horaCorta(proxima.hora)}</strong></div>
        <div class="proxima__info">
          <h2>${esc(proxima.mascota)} <span>· ${esc(proxima.tutor)}</span></h2>
          <p>${esc(proxima.motivo || "Sin motivo anotado")}</p>
          <small>${[proxima.ficha ? `Ficha ${esc(proxima.ficha)}` : "Sin ficha", telLink(proxima.telefono)].filter(Boolean).join(" · ")}</small>
        </div>
        <button type="button" class="boton proxima__boton" data-atender="${proxima.id}">${icono("estetoscopio")} Atender</button>
      </section>` : ""}
      <div class="columnas">
        <section class="tarjeta">
          <div class="tarjeta__cabeza"><h2>Hoy</h2><a href="#doctora" class="enlace">Ver la semana</a></div>
          ${deHoy.length ? `<ul class="consultas">${deHoy.map((h) => htmlConsulta(h, proxima)).join("")}</ul>`
            : `<p class="vacio">No tienes consultas agendadas para hoy.</p>`}
        </section>
        <section class="tarjeta">
          <div class="tarjeta__cabeza"><h2>Mañana</h2><span class="tenue">${esc(fechaCorta(manana))}</span></div>
          ${deManana.length ? `<ul class="mini-agenda">${deManana.map((h) => `
            <li><strong>${horaCorta(h.hora)}</strong><span class="mini-agenda__tipo mini-agenda__tipo--doctora">${icono("estetoscopio")}</span>
              <div><b>${esc(h.mascota)}</b><small>${esc(h.motivo || h.tutor)}</small></div></li>`).join("")}</ul>`
            : `<p class="vacio">Nada agendado para mañana.</p>`}
        </section>
      </div>`;

    cont.querySelector("[data-nueva]").addEventListener("click", () => AGENDAS.doctora.nueva({ fecha: hoy }));
    cont.querySelectorAll("[data-atender]").forEach((b) => b.addEventListener("click", () => {
      abrirConsulta(horas.find((h) => h.id === Number(b.dataset.atender)));
    }));
  },
});

function htmlConsulta(h, proxima) {
  const lista = h.estado !== "agendada";
  return `<li class="consultas__item ${lista ? "consultas__item--lista" : ""} ${h.id === proxima?.id ? "consultas__item--proxima" : ""}">
    <strong class="consultas__hora">${horaCorta(h.hora)}</strong>
    <div class="consultas__info"><b>${esc(h.mascota)}</b> <span class="tenue">· ${esc(h.tutor)}</span><small>${esc(h.motivo || "Sin motivo anotado")}</small>
      ${h.receta?.length ? `<span class="chip chip--receta-${h.receta_estado}">${icono("pastilla")} ${ESTADOS_RECETA[h.receta_estado] || "Receta"}</span>` : ""}</div>
    ${lista ? `<button type="button" class="boton boton--claro boton--mini" data-atender="${h.id}">${icono(h.notas ? "nota" : "lapiz")} ${h.notas ? "Ver notas" : "Anotar"}</button>`
      : `<button type="button" class="boton boton--mini" data-atender="${h.id}">Atender</button>`}
  </li>`;
}

// ---------- Pacientes ----------
const estadoPacientes = { texto: "" };

registrarPestana({
  id: "pacientes", titulo: "Pacientes", icono: "huella", roles: ["admin", "doctora"], orden: 4.5,
  async mostrar(cont) {
    cont.innerHTML = `
      <div class="cabecera">
        <div><h1>Pacientes</h1><p>Historial de consultas de cada mascota con sus notas.</p></div>
      </div>
      <label class="buscador buscador--grande">${icono("buscar")}
        <input type="search" data-buscar placeholder="Nombre de la mascota, del tutor o n.º de ficha" value="${esc(estadoPacientes.texto)}" aria-label="Buscar paciente">
      </label>
      <div data-resultados><p class="cargando">Cargando…</p></div>`;
    const input = cont.querySelector("[data-buscar]");
    const resultados = cont.querySelector("[data-resultados]");
    let espera, turno = 0;
    const buscar = async () => {
      const yo = ++turno;
      const texto = input.value.trim();
      estadoPacientes.texto = texto;
      try {
        const lista = texto.length >= 2
          ? await Datos.buscarConsultas(texto)
          : ordenarConsultas(await Datos.listar("horas_doctora", { rango: ["fecha", sumarDias(hoyISO(), -60), sumarDias(hoyISO(), 31)] }));
        if (yo === turno) pintarPacientes(resultados, lista.filter((h) => h.estado !== "cancelada"), texto);
      } catch (e) {
        if (yo === turno) resultados.innerHTML = `<div class="error-carga">${icono("alerta")}<p>No se pudo buscar: ${esc(mensajeError(e))}</p></div>`;
      }
    };
    input.addEventListener("input", () => { clearTimeout(espera); espera = setTimeout(buscar, 250); });
    await buscar();
    if (matchMedia("(min-width: 900px)").matches) input.focus();
  },
});

function pintarPacientes(cont, consultas, texto) {
  const grupos = new Map();
  for (const h of consultas) {
    const k = clavePaciente(h);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(h);
  }
  const hoy = hoyISO();
  const pacientes = [...grupos.values()];
  if (!pacientes.length) {
    cont.innerHTML = `<p class="vacio">${texto.length >= 2 ? `No hay pacientes que coincidan con «${esc(texto)}».` : "No hay consultas en los últimos 60 días ni horas agendadas."}</p>`;
    return;
  }
  cont.innerHTML = `
    <p class="nota">${texto.length >= 2 ? `${pacientes.length} ${pacientes.length === 1 ? "paciente" : "pacientes"}` : "Atendidos en los últimos 60 días o con hora agendada"}</p>
    <ul class="pacientes">${pacientes.map((lista, i) => {
      const h = lista[0];
      const pasadas = lista.filter((v) => v.fecha < hoy || (v.fecha === hoy && v.estado !== "agendada"));
      const ultima = pasadas[0];
      const proxima = lista.filter((v) => v.fecha >= hoy && v.estado === "agendada").at(-1);
      return `<li><button type="button" class="paciente" data-paciente="${i}">
        <span class="paciente__icono">${icono("huella")}</span>
        <span class="paciente__info"><strong>${esc(h.mascota)}</strong><small>${esc(h.tutor)}${h.ficha ? ` · Ficha ${esc(h.ficha)}` : ""}</small></span>
        <span class="paciente__fechas">
          ${ultima ? `<small>Última: ${esc(fechaCorta(ultima.fecha))}</small>` : ""}
          ${proxima ? `<span class="chip chip--agendada">${proxima.fecha === hoy ? "Hoy" : esc(fechaCorta(proxima.fecha))} ${horaCorta(proxima.hora)}</span>` : ""}
        </span>
        ${icono("derecha")}
      </button></li>`;
    }).join("")}</ul>`;
  cont.querySelectorAll("[data-paciente]").forEach((b) => b.addEventListener("click", () => abrirPaciente(pacientes[Number(b.dataset.paciente)][0])));
}

async function abrirPaciente(h) {
  let visitas;
  try { visitas = await consultasDelPaciente(h); } catch (e) { mostrarError(e); return; }
  const dlg = abrirDialogo({
    titulo: h.mascota, ancho: "normal",
    cuerpo: `<dl class="consulta__datos">
        <div><dt>Tutor o tutora</dt><dd>${esc(h.tutor)}</dd></div>
        <div><dt>Teléfono</dt><dd>${telLink(h.telefono) || `<span class="tenue">—</span>`}</dd></div>
        <div><dt>N.º de ficha</dt><dd>${h.ficha ? esc(h.ficha) : `<span class="tenue">Sin ficha</span>`}</dd></div>
        <div><dt>Consultas</dt><dd>${visitas.length}</dd></div>
      </dl>
      ${htmlVisitas(visitas)}
      <div class="dialogo__pie">
        <button type="button" class="boton boton--claro" data-cerrar>Cerrar</button>
        <button type="button" class="boton boton--claro" data-ficha>${icono("imprimir")} Ficha</button>
        <button type="button" class="boton" data-agendar>${icono("calendario")} Agendar hora</button>
      </div>`,
  });
  dlg.querySelector("[data-ficha]").addEventListener("click", () => { dlg.close(); abrirFicha(h, { completa: true }); });
  dlg.querySelector("[data-agendar]").addEventListener("click", () => {
    dlg.close();
    AGENDAS.doctora.nueva({ fecha: hoyISO(), mascota: h.mascota, tutor: h.tutor, telefono: h.telefono, ficha: h.ficha });
  });
}
