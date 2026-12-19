// Ficha clínica con el logo, para imprimir, descargar en PDF y entregar al tutor.
// Puede llevar una sola consulta o el historial completo, con o sin las notas de la doctora.

// Se carga solo al descargar el primer PDF. «integrity» asegura que sea exactamente ese archivo.
const LIBRERIA_PDF = {
  src: "https://cdn.jsdelivr.net/npm/html2pdf.js@0.14.0/dist/html2pdf.bundle.min.js",
  integrity: "sha256-lWPEXwMhecc0VCk6ZJkp5g/CTAWjJuirKBHPqPJcNgc=",
};
let cargaPdf = null;
function cargarLibreriaPdf() {
  cargaPdf ??= new Promise((resolver, rechazar) => {
    const s = Object.assign(document.createElement("script"), { ...LIBRERIA_PDF, crossOrigin: "anonymous" });
    s.onload = () => resolver(window.html2pdf);
    s.onerror = () => { cargaPdf = null; s.remove(); rechazar(new Error("No se pudo preparar el PDF. Revisa la conexión a internet o usa Imprimir.")); };
    document.head.append(s);
  });
  return cargaPdf;
}

// Va como imagen y no como <svg> porque al pasar a PDF los dibujos sueltos se pierden
const huellaFicha = () => `<img class="ficha__huella" alt="" width="58" height="58" src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="232" height="232" viewBox="0 0 24 24" fill="#c9e6ec">${ICONOS.huella}</svg>`)}">`;

const conAnio = (iso) => `${fechaLarga(iso)} de ${iso.slice(0, 4)}`;

function htmlVisitaFicha(v, conNotas) {
  const lineas = conNotas ? String(v.notas || "").split(/\n+/).filter((l) => l.trim()) : [];
  return `<div class="ficha__bloque"><section class="ficha__visita">
    <div class="ficha__visita-cabeza"><strong>${esc(v.motivo || "Consulta")}</strong><span>${esc(conAnio(v.fecha))}</span></div>
    ${lineas.length ? `<h3>Diagnóstico e indicaciones</h3>${lineas.map((l) => `<p class="ficha__linea">${esc(l)}</p>`).join("")}` : ""}
    ${v.receta?.length ? `<h3>Receta</h3><div class="ficha__receta">${v.receta.map((r) => `
      <div class="ficha__remedio"><b>${r.cantidad}</b><div><strong>${esc(r.nombre)}</strong>${r.indicaciones ? `<span>${esc(r.indicaciones)}</span>` : ""}</div></div>`).join("")}</div>` : ""}
    ${!lineas.length && !v.receta?.length ? `<p class="ficha__linea ficha__tenue">Sin indicaciones registradas.</p>` : ""}
  </section></div>`;
}

function htmlFicha(h, visitas, control, conNotas) {
  const contacto = [NEGOCIO.direccion, NEGOCIO.telefonoVisible, NEGOCIO.whatsapp && `WhatsApp ${whatsappVisible(NEGOCIO.whatsapp)}`, NEGOCIO.instagram && `@${NEGOCIO.instagram}`].filter(Boolean);
  const datos = [["Tutor/a", h.tutor], ["Teléfono", h.telefono], ["N.º de ficha", h.ficha]].filter(([, x]) => x);
  return `<article class="ficha">
    <header class="ficha__cabeza">
      <img class="ficha__logo" src="../img/logo-180.png" alt="" width="84" height="84">
      <div class="ficha__marca"><strong>${esc(NEGOCIO.nombre)}</strong><span>${esc(NEGOCIO.eslogan)}</span></div>
      <div class="ficha__contacto">${contacto.map((x) => `<span>${esc(x)}</span>`).join("")}</div>
    </header>
    <div class="ficha__titulo"><h1>Ficha clínica</h1><span>Emitida el ${esc(conAnio(hoyISO()))}</span></div>
    <section class="ficha__paciente">
      ${huellaFicha()}
      <div class="ficha__nombre"><span>Paciente</span><strong>${esc(h.mascota)}</strong></div>
      ${datos.map(([t, x]) => `<div class="ficha__dato"><span>${t}</span><strong>${esc(x)}</strong></div>`).join("")}
    </section>
    <h2>${visitas.length > 1 ? "Historial de atenciones" : "Atención"}</h2>
    ${visitas.length ? visitas.map((v) => htmlVisitaFicha(v, conNotas)).join("") : `<p class="ficha__linea ficha__tenue">Todavía no tiene consultas registradas.</p>`}
    <div class="ficha__cierre">
      ${control ? `<div class="ficha__control"><span>Próxima hora</span><strong>${esc(fechaLarga(control.fecha).replace(/^./, (c) => c.toUpperCase()))}, ${horaCorta(control.hora)} h</strong>${control.motivo ? `<small>${esc(control.motivo)}</small>` : ""}</div>` : ""}
      <div class="ficha__firma"><i></i><strong>${esc(NEGOCIO.doctora || "Firma y timbre")}</strong>${NEGOCIO.doctora ? "<span>Médica veterinaria</span>" : ""}</div>
    </div>
  </article>`;
}

async function descargarFicha(html, nombre) {
  const html2pdf = await cargarLibreriaPdf();
  await document.fonts.ready;
  const trabajo = html2pdf().set({
    margin: 12, filename: nombre,
    image: { type: "jpeg", quality: 0.95 },
    html2canvas: { scale: 2, scrollX: 0, scrollY: 0, windowWidth: 1100, logging: false },
    jsPDF: { unit: "mm", format: "letter" },
    pagebreak: { mode: ["css"], avoid: [".ficha__bloque", ".ficha__visita-cabeza", ".ficha__linea", ".ficha__remedio", ".ficha__cierre"] },
  }).from(html).toPdf();
  const pdf = await trabajo.get("pdf");
  const paginas = pdf.internal.getNumberOfPages();
  const [ancho, alto] = [pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight()];
  pdf.setFontSize(8).setTextColor(120);
  for (let i = 1; i <= paginas; i++) {
    pdf.setPage(i);
    pdf.text(`${NEGOCIO.nombre} · ${NEGOCIO.ciudad}${paginas > 1 ? ` · Página ${i} de ${paginas}` : ""}`, ancho / 2, alto - 6, { align: "center" });
  }
  await trabajo.save();
}

// completa: parte mostrando el historial (desde Pacientes) en vez de una sola consulta
async function abrirFicha(h, { completa = false } = {}) {
  let todas;
  try { todas = await consultasDelPaciente(h); } catch (e) { mostrarError(e); return; }
  const hoy = hoyISO();
  // La consulta de hoy ya cuenta si tiene algo anotado, aunque falte marcarla como atendida
  const atendidas = todas.filter((v) => v.estado === "atendida" || v.fecha < hoy || v.notas || v.receta?.length);
  const una = completa ? atendidas[0] : todas.find((v) => v.id === h.id) || h;
  const control = todas.filter((v) => v.estado === "agendada" && v.id !== una?.id && v.fecha >= hoy).at(-1);
  const st = { completa, notas: true };

  const dlg = abrirDialogo({
    titulo: `Ficha de ${h.mascota}`, ancho: "ancho",
    cuerpo: `
      <div class="ficha-opciones">
        <div class="periodo__chips">
          <button type="button" class="chip-boton" data-alcance="una">${completa ? "Última consulta" : "Esta consulta"}</button>
          <button type="button" class="chip-boton" data-alcance="completa">Historial completo</button>
        </div>
        <label class="casilla"><input type="checkbox" data-notas checked><span>Incluir las notas de la consulta</span></label>
      </div>
      <div class="ficha-vista" data-vista></div>
      <div class="dialogo__pie">
        <button type="button" class="boton boton--claro" data-cerrar>Cerrar</button>
        <button type="button" class="boton boton--claro" data-imprimir>${icono("imprimir")} Imprimir</button>
        <button type="button" class="boton" data-descargar>${icono("descargar")} Descargar PDF</button>
      </div>`,
  });
  const vista = dlg.querySelector("[data-vista]");
  const armar = () => htmlFicha(h, st.completa ? atendidas : una ? [una] : [], control, st.notas);
  const pintar = () => {
    dlg.querySelectorAll("[data-alcance]").forEach((b) => b.classList.toggle("chip-boton--activo", (b.dataset.alcance === "completa") === st.completa));
    vista.innerHTML = armar();
    // En pantallas chicas se ve la hoja entera, achicada
    const hoja = vista.firstElementChild;
    hoja.style.zoom = Math.min(1, (vista.clientWidth - 24) / hoja.offsetWidth);
  };
  dlg.querySelectorAll("[data-alcance]").forEach((b) => b.addEventListener("click", () => { st.completa = b.dataset.alcance === "completa"; pintar(); }));
  dlg.querySelector("[data-notas]").addEventListener("change", (e) => { st.notas = e.target.checked; pintar(); });
  const nombre = `Ficha ${h.mascota} ${hoy}`.replace(/[\\/:*?"<>|]/g, "");
  dlg.querySelector("[data-imprimir]").addEventListener("click", () => imprimirHtml(armar(), { margen: "12mm", titulo: nombre }));
  dlg.querySelector("[data-descargar]").addEventListener("click", async (e) => {
    try {
      await conBoton(e.currentTarget, () => descargarFicha(armar(), `${nombre}.pdf`), "Preparando…");
      aviso("Ficha descargada");
    } catch (err) { mostrarError(err); }
  });
  pintar();
}
