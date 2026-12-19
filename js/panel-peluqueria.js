// Panel de peluquería: «Mi día», atender un servicio (notas, valor final, visitas anteriores),
// avisar por WhatsApp que la mascota está lista y «Clientes» (historial).
// Peluquería entra con su propia clave; no ve ventas ni cobra. Recepción cobra desde Inicio.

// Cada cliente se reconoce por teléfono + mascota (o tutor + mascota si no dejó teléfono)
const claveCliente = (h) => `${soloDigitos(h.telefono).slice(-8) || normalizar(h.tutor)}|${normalizar(h.mascota || h.tutor)}`;

async function visitasDelCliente(h) {
  const texto = h.mascota || h.tutor;
  const lista = await Datos.buscarHoras("horas_peluqueria", ["mascota", "tutor"], texto, 300);
  const clave = claveCliente(h);
  return ordenarConsultas(lista.filter((x) => claveCliente(x) === clave && x.estado !== "cancelada"));
}

function htmlAvisarListo(h, mini = false) {
  const link = linkWhatsapp(h.telefono, `Hola ${h.tutor.split(" ")[0]}, ${h.mascota || "tu mascota"} ya está ${/a$/i.test(h.mascota || "") ? "lista" : "listo"} para retirar en ${NEGOCIO.nombre}. ¡Te esperamos!`);
  return link ? `<a class="boton boton--whatsapp ${mini ? "boton--mini" : ""}" href="${link}" target="_blank" rel="noopener">${icono("mensaje")} Avisar que está listo</a>` : "";
}

const pesoTexto = (kg) => (kg != null ? `${String(kg).replace(".", ",")} kg` : "");

function htmlVisitasPelu(visitas) {
  if (!visitas.length) return `<p class="vacio vacio--chico">Es su primera visita.</p>`;
  const hoy = hoyISO();
  return `<ol class="visitas">${visitas.map((v) => {
    const futura = v.fecha > hoy || (v.fecha === hoy && v.estado === "agendada");
    return `<li>
      <div class="visitas__fecha"><strong>${esc(fechaCorta(v.fecha))}</strong><small>${v.fecha.slice(0, 4)}</small></div>
      <div class="visitas__texto">
        <b>${esc(v.servicio)}</b>${futura ? ` <span class="chip chip--agendada">Agendada ${horaCorta(v.hora)}</span>` : ""}
        <small class="visitas__dato">${[peso(v.valor), pesoTexto(v.peso_kg)].filter(Boolean).join(" · ")}</small>
        ${v.notas ? `<p>${esc(v.notas)}</p>` : futura ? "" : `<p class="tenue">Sin notas.</p>`}
      </div>
    </li>`;
  }).join("")}</ol>`;
}

// ---------- Atender un servicio ----------
async function abrirServicioPeluqueria(h) {
  let visitas;
  try { visitas = await visitasDelCliente(h); } catch (e) { mostrarError(e); return; }
  const anteriores = visitas.filter((v) => v.id !== h.id);
  const porAtender = h.estado === "agendada";
  const pagada = Boolean(h.venta_id);
  const dlg = abrirDialogo({
    titulo: `${porAtender ? "Atender a" : "Servicio de"} ${h.mascota || h.tutor}`, ancho: "ancho",
    cuerpo: `<div class="consulta">
      <div class="consulta__principal">
        <dl class="consulta__datos">
          <div><dt>Día</dt><dd>${esc(fechaLarga(h.fecha))}, ${horaCorta(h.hora)}</dd></div>
          <div><dt>Tutor o tutora</dt><dd>${esc(h.tutor)}</dd></div>
          <div><dt>Teléfono</dt><dd>${telLink(h.telefono) || `<span class="tenue">—</span>`}</dd></div>
          <div><dt>Raza</dt><dd>${h.raza ? esc(h.raza) : `<span class="tenue">—</span>`}</dd></div>
        </dl>
        <div class="consulta__motivo"><span>Servicio</span><p>${esc(h.servicio)}</p></div>
        <form class="formulario">
          <div class="campos">
            <label class="campo"><span>Peso (kg)</span><input name="peso_kg" inputmode="decimal" autocomplete="off" value="${esc(h.peso_kg != null ? String(h.peso_kg).replace(".", ",") : "")}"></label>
            <label class="campo"><span>Valor final</span><input name="valor" inputmode="numeric" autocomplete="off" value="${esc(numeroParaCampo(h.valor))}" ${pagada ? "disabled" : ""}>
              <small>${pagada ? "Ya se cobró." : "Si hubo que cobrar más (nudos, tamaño), cámbialo aquí."}</small></label>
          </div>
          <label class="campo"><span>Notas del servicio</span>
            <textarea name="notas" rows="5" placeholder="Corte y largo, comportamiento, piel, pulgas, nudos, recomendaciones…">${esc(h.notas || "")}</textarea>
            <small>Quedan en el historial para la próxima visita.</small></label>
          <div class="dialogo__pie">
            ${!porAtender ? htmlAvisarListo(h) : ""}
            <button type="submit" class="boton ${porAtender ? "boton--claro" : ""}" data-guardar>Guardar</button>
            ${porAtender ? `<button type="submit" class="boton" data-terminado>${icono("check")} Guardar y marcar terminado</button>` : ""}
          </div>
        </form>
      </div>
      <aside class="consulta__historial">
        <h3>${icono("nota")} Visitas anteriores <span class="tenue">${anteriores.length || ""}</span></h3>
        ${htmlVisitasPelu(anteriores)}
      </aside>
    </div>`,
  });
  const form = dlg.querySelector("form");
  form.notas.focus();
  form.notas.setSelectionRange(form.notas.value.length, form.notas.value.length);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const boton = e.submitter || form.querySelector("[data-guardar]");
    try {
      const pesoKg = leerDecimal(form.peso_kg.value);
      if (Number.isNaN(pesoKg) || (pesoKg !== null && pesoKg <= 0)) throw new Error('"Peso" tiene que ser un número.');
      const cambios = { notas: form.notas.value.trim(), peso_kg: pesoKg };
      if (!pagada) {
        const valor = leerEntero(form.valor.value);
        if (valor === null || Number.isNaN(valor) || valor < 0) throw new Error('"Valor final" tiene que ser un número.');
        cambios.valor = valor;
      }
      if (boton.hasAttribute("data-terminado")) cambios.estado = "atendida";
      await conBoton(boton, () => Datos.actualizar("horas_peluqueria", h.id, cambios));
      dlg.close();
      aviso(cambios.estado ? `${h.mascota || "Listo"}: terminado. Recepción ya lo ve para cobrar.` : "Guardado");
      recargarVista();
    } catch (err) { mostrarError(err); }
  });
}

// ---------- Mi día ----------
registrarPestana({
  id: "mi-dia-peluqueria", titulo: "Mi día", icono: "casa", roles: ["peluqueria"], orden: 0,
  async mostrar(cont) {
    const hoy = hoyISO();
    const manana = sumarDias(hoy, 1);
    const horas = await Datos.listar("horas_peluqueria", { rango: ["fecha", hoy, sumarDias(hoy, 2)], orden: [["fecha"], ["hora"]] });
    const deHoy = horas.filter((h) => h.fecha === hoy && h.estado !== "cancelada");
    const deManana = horas.filter((h) => h.fecha === manana && h.estado !== "cancelada");
    const pendientes = deHoy.filter((h) => h.estado === "agendada");
    const ahora = ahoraChile();
    const unaHoraAntes = `${dos(Math.max(0, Number(ahora.slice(0, 2)) - 1))}:${ahora.slice(3)}`;
    const proxima = pendientes.find((h) => horaCorta(h.hora) >= unaHoraAntes) || pendientes[0];
    const hora = Number(ahora.slice(0, 2));
    const saludo = hora < 12 ? "Buenos días" : hora < 20 ? "Buenas tardes" : "Buenas noches";

    cont.innerHTML = `
      <div class="cabecera">
        <div><h1>${saludo}, ${esc(Panel.sesion.nombre)}</h1><p>${esc(fechaLarga(hoy))}</p></div>
        <button type="button" class="boton boton--claro" data-nueva>${icono("mas")} Agendar hora</button>
      </div>
      <div class="kpis">
        <div class="kpi kpi--destacado"><span>Mascotas de hoy</span><strong>${deHoy.length}</strong><small>${pendientes.length ? `${pendientes.length} por atender` : deHoy.length ? "Todas listas" : "Día libre"}</small></div>
        <div class="kpi"><span>Terminadas hoy</span><strong>${deHoy.length - pendientes.length}</strong></div>
        <div class="kpi"><span>Mañana</span><strong>${deManana.length}</strong><small>${deManana.length === 1 ? "mascota" : "mascotas"}</small></div>
      </div>
      ${proxima ? `
      <section class="proxima">
        <div class="proxima__hora"><span>${horaCorta(proxima.hora) < ahora ? "Atrasada" : "Próxima"}</span><strong>${horaCorta(proxima.hora)}</strong></div>
        <div class="proxima__info">
          <h2>${esc(proxima.mascota || proxima.tutor)} ${proxima.mascota ? `<span>· ${esc(proxima.tutor)}</span>` : ""}</h2>
          <p>${esc(proxima.servicio)}</p>
          <small>${[proxima.raza ? esc(proxima.raza) : "", pesoTexto(proxima.peso_kg), telLink(proxima.telefono)].filter(Boolean).join(" · ")}</small>
        </div>
        <button type="button" class="boton proxima__boton" data-atender="${proxima.id}">${icono("tijeras")} Atender</button>
      </section>` : ""}
      <div class="columnas">
        <section class="tarjeta">
          <div class="tarjeta__cabeza"><h2>Hoy</h2><a href="#peluqueria" class="enlace">Ver la semana</a></div>
          ${deHoy.length ? `<ul class="consultas">${deHoy.map((h) => htmlServicioHoy(h, proxima)).join("")}</ul>`
            : `<p class="vacio">No hay mascotas agendadas para hoy.</p>`}
        </section>
        <section class="tarjeta">
          <div class="tarjeta__cabeza"><h2>Mañana</h2><span class="tenue">${esc(fechaCorta(manana))}</span></div>
          ${deManana.length ? `<ul class="mini-agenda">${deManana.map((h) => `
            <li><strong>${horaCorta(h.hora)}</strong><span class="mini-agenda__tipo mini-agenda__tipo--peluqueria">${icono("tijeras")}</span>
              <div><b>${esc(h.mascota || h.tutor)}</b><small>${esc(h.servicio)}${h.raza ? ` · ${esc(h.raza)}` : ""}</small></div></li>`).join("")}</ul>`
            : `<p class="vacio">Nada agendado para mañana.</p>`}
        </section>
      </div>`;

    cont.querySelector("[data-nueva]").addEventListener("click", () => AGENDAS.peluqueria.nueva({ fecha: hoy }));
    cont.querySelectorAll("[data-atender]").forEach((b) => b.addEventListener("click", () => {
      abrirServicioPeluqueria(horas.find((h) => h.id === Number(b.dataset.atender)));
    }));
  },
});

function htmlServicioHoy(h, proxima) {
  const lista = h.estado !== "agendada";
  return `<li class="consultas__item ${lista ? "consultas__item--lista" : ""} ${h.id === proxima?.id ? "consultas__item--proxima" : ""}">
    <strong class="consultas__hora">${horaCorta(h.hora)}</strong>
    <div class="consultas__info"><b>${esc(h.mascota || h.tutor)}</b>${h.mascota ? ` <span class="tenue">· ${esc(h.tutor)}</span>` : ""}
      <small>${esc(h.servicio)}${h.raza ? ` · ${esc(h.raza)}` : ""}${h.peso_kg != null ? ` · ${pesoTexto(h.peso_kg)}` : ""}</small>
      ${lista ? `<span class="chip chip--${h.venta_id ? "pagada" : "atendida"}">${h.venta_id ? "Pagada" : "Terminada"}</span>` : ""}</div>
    <div class="consultas__botones">
      ${lista && !h.venta_id ? htmlAvisarListo(h, true) : ""}
      ${lista ? `<button type="button" class="boton boton--claro boton--mini" data-atender="${h.id}">${icono(h.notas ? "nota" : "lapiz")} ${h.notas ? "Notas" : "Anotar"}</button>`
        : `<button type="button" class="boton boton--mini" data-atender="${h.id}">Atender</button>`}
    </div>
  </li>`;
}

// ---------- Clientes ----------
const estadoClientes = { texto: "" };

registrarPestana({
  id: "clientes", titulo: "Clientes", icono: "huella", roles: ["peluqueria"], orden: 5.5,
  async mostrar(cont) {
    cont.innerHTML = `
      <div class="cabecera">
        <div><h1>Clientes</h1><p>Historial de cada mascota: servicios, peso y notas.</p></div>
      </div>
      <label class="buscador buscador--grande">${icono("buscar")}
        <input type="search" data-buscar placeholder="Nombre de la mascota, del tutor o teléfono" value="${esc(estadoClientes.texto)}" aria-label="Buscar cliente">
      </label>
      <div data-resultados><p class="cargando">Cargando…</p></div>`;
    const input = cont.querySelector("[data-buscar]");
    const resultados = cont.querySelector("[data-resultados]");
    let espera, turno = 0;
    const buscar = async () => {
      const yo = ++turno;
      const texto = input.value.trim();
      estadoClientes.texto = texto;
      try {
        const lista = texto.length >= 2
          ? await Datos.buscarHoras("horas_peluqueria", ["mascota", "tutor", "telefono"], texto)
          : ordenarConsultas(await Datos.listar("horas_peluqueria", { rango: ["fecha", sumarDias(hoyISO(), -60), sumarDias(hoyISO(), 31)] }));
        if (yo === turno) pintarClientes(resultados, lista.filter((h) => h.estado !== "cancelada"), texto);
      } catch (e) {
        if (yo === turno) resultados.innerHTML = `<div class="error-carga">${icono("alerta")}<p>No se pudo buscar: ${esc(mensajeError(e))}</p></div>`;
      }
    };
    input.addEventListener("input", () => { clearTimeout(espera); espera = setTimeout(buscar, 250); });
    await buscar();
    if (matchMedia("(min-width: 900px)").matches) input.focus();
  },
});

function pintarClientes(cont, horas, texto) {
  const grupos = new Map();
  for (const h of horas) {
    const k = claveCliente(h);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(h);
  }
  const hoy = hoyISO();
  const clientes = [...grupos.values()];
  if (!clientes.length) {
    cont.innerHTML = `<p class="vacio">${texto.length >= 2 ? `No hay clientes que coincidan con «${esc(texto)}».` : "No hay visitas en los últimos 60 días ni horas agendadas."}</p>`;
    return;
  }
  cont.innerHTML = `
    <p class="nota">${texto.length >= 2 ? `${clientes.length} ${clientes.length === 1 ? "cliente" : "clientes"}` : "Atendidos en los últimos 60 días o con hora agendada"}</p>
    <ul class="pacientes">${clientes.map((lista, i) => {
      const h = lista[0];
      const ultima = lista.find((v) => v.fecha < hoy || (v.fecha === hoy && v.estado !== "agendada"));
      const proxima = lista.filter((v) => v.fecha >= hoy && v.estado === "agendada").at(-1);
      return `<li><button type="button" class="paciente" data-cliente="${i}">
        <span class="paciente__icono paciente__icono--peluqueria">${icono("tijeras")}</span>
        <span class="paciente__info"><strong>${esc(h.mascota || h.tutor)}</strong><small>${[h.mascota ? esc(h.tutor) : "", h.raza ? esc(h.raza) : ""].filter(Boolean).join(" · ")}</small></span>
        <span class="paciente__fechas">
          ${ultima ? `<small>Última: ${esc(fechaCorta(ultima.fecha))}</small>` : ""}
          ${proxima ? `<span class="chip chip--agendada">${proxima.fecha === hoy ? "Hoy" : esc(fechaCorta(proxima.fecha))} ${horaCorta(proxima.hora)}</span>` : ""}
        </span>
        ${icono("derecha")}
      </button></li>`;
    }).join("")}</ul>`;
  cont.querySelectorAll("[data-cliente]").forEach((b) => b.addEventListener("click", () => abrirCliente(clientes[Number(b.dataset.cliente)][0])));
}

async function abrirCliente(h) {
  let visitas;
  try { visitas = await visitasDelCliente(h); } catch (e) { mostrarError(e); return; }
  const conPeso = visitas.find((v) => v.peso_kg != null);
  const dlg = abrirDialogo({
    titulo: h.mascota || h.tutor,
    cuerpo: `<dl class="consulta__datos">
        <div><dt>Tutor o tutora</dt><dd>${esc(h.tutor)}</dd></div>
        <div><dt>Teléfono</dt><dd>${telLink(h.telefono) || `<span class="tenue">—</span>`}</dd></div>
        <div><dt>Raza</dt><dd>${h.raza ? esc(h.raza) : `<span class="tenue">—</span>`}</dd></div>
        <div><dt>Último peso</dt><dd>${conPeso ? pesoTexto(conPeso.peso_kg) : `<span class="tenue">—</span>`}</dd></div>
      </dl>
      ${htmlVisitasPelu(visitas)}
      <div class="dialogo__pie">
        <button type="button" class="boton boton--claro" data-cerrar>Cerrar</button>
        <button type="button" class="boton" data-agendar>${icono("calendario")} Agendar hora</button>
      </div>`,
  });
  dlg.querySelector("[data-agendar]").addEventListener("click", () => {
    dlg.close();
    AGENDAS.peluqueria.nueva({ fecha: hoyISO(), tutor: h.tutor, telefono: h.telefono, mascota: h.mascota, raza: h.raza, peso_kg: h.peso_kg, servicio: visitas[0]?.servicio });
  });
}
