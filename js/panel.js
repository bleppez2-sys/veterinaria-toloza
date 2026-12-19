// Panel interno: entrada con clave, menú y utilidades que usan todas las pestañas.
// Cada pestaña está en su archivo (panel-*.js) y se agrega con registrarPestana().
const Panel = { sesion: null, pestanas: [], token: 0, iniciado: false };
const $ = (selector, raiz = document) => raiz.querySelector(selector);
const NOMBRES_ROL = { admin: "Administración", doctora: "Doctora", peluqueria: "Peluquería" };

function registrarPestana(pestana) {
  Panel.pestanas.push(pestana);
  Panel.pestanas.sort((a, b) => a.orden - b.orden);
}
const esAdmin = () => Panel.sesion?.rol === "admin";
const pestanasVisibles = () => Panel.pestanas.filter((p) => p.roles.includes(Panel.sesion?.rol));
const tituloDe = (p) => (typeof p.titulo === "string" ? p.titulo : p.titulo[Panel.sesion?.rol] ?? Object.values(p.titulo)[0]);

// ---------- Avisos cortos ----------
function aviso(texto, tipo = "ok") {
  const el = document.createElement("div");
  el.className = `aviso aviso--${tipo}`;
  el.innerHTML = `${icono(tipo === "error" ? "alerta" : "check")}<span>${esc(texto)}</span>`;
  const caja = $("#avisos");
  caja.append(el);
  // Como «popover» queda por encima de las ventanas abiertas; se reabre para pasar al frente
  if (caja.showPopover) {
    caja.popover = "manual";
    if (caja.matches(":popover-open")) caja.hidePopover();
    caja.showPopover();
  }
  setTimeout(() => el.classList.add("aviso--saliendo"), tipo === "error" ? 5000 : 2800);
  setTimeout(() => el.remove(), tipo === "error" ? 5400 : 3200);
}
function mostrarError(e) {
  console.error(e);
  aviso(mensajeError(e), "error");
}

// ---------- WhatsApp ----------
// WhatsApp a Chile (peluquería y comprobantes): 9 dígitos que parten en 9 → se antepone 56
const soloDigitos = (t) => String(t || "").replace(/\D/g, "");
function linkWhatsapp(telefono, mensaje) {
  let n = soloDigitos(telefono);
  if (n.length === 9 && n.startsWith("9")) n = `56${n}`;
  if (!(n.length === 11 && n.startsWith("569"))) return "";
  return `https://wa.me/${n}?text=${encodeURIComponent(mensaje)}`;
}

// ---------- Ventanas ----------
function abrirDialogo({ titulo, cuerpo, ancho = "normal" }) {
  const dlg = document.createElement("dialog");
  dlg.className = `dialogo dialogo--${ancho}`;
  dlg.innerHTML = `
    <div class="dialogo__cabeza"><h2>${esc(titulo)}</h2><button type="button" class="boton-icono" data-cerrar aria-label="Cerrar">${icono("x")}</button></div>
    <div class="dialogo__cuerpo">${cuerpo}</div>`;
  document.body.append(dlg);
  dlg.addEventListener("click", (e) => { if (e.target.closest("[data-cerrar]")) dlg.close(); });
  dlg.addEventListener("close", () => dlg.remove());
  dlg.showModal();
  return dlg;
}

function confirmar(texto, { boton = "Aceptar", peligro = false, detalle = "" } = {}) {
  return new Promise((resolver) => {
    let respuesta = false;
    const dlg = abrirDialogo({
      titulo: texto, ancho: "chico",
      cuerpo: `${detalle ? `<p class="dialogo__texto">${esc(detalle)}</p>` : ""}
        <div class="dialogo__pie"><button type="button" class="boton boton--claro" data-cerrar>Cancelar</button>
        <button type="button" class="boton ${peligro ? "boton--peligro" : ""}" data-si>${esc(boton)}</button></div>`,
    });
    dlg.querySelector("[data-si]").addEventListener("click", () => { respuesta = true; dlg.close(); });
    dlg.addEventListener("close", () => resolver(respuesta));
  });
}

// Mientras algo se guarda, el botón queda deshabilitado
async function conBoton(boton, tarea, mientras = "Guardando…") {
  const contenido = boton.innerHTML;
  boton.disabled = true;
  boton.textContent = mientras;
  try {
    return await tarea();
  } finally {
    if (boton.isConnected) { boton.disabled = false; boton.innerHTML = contenido; }
  }
}

// ---------- Formularios ----------
// campos: [{ nombre, etiqueta, tipo, requerido, opciones: [[valor, texto]], ayuda, ancho, defecto, lista }]
function htmlCampos(campos, valores = {}) {
  return campos.map((c) => {
    const v = valores[c.nombre] ?? c.defecto ?? "";
    const req = c.requerido ? "required" : "";
    if (c.tipo === "casilla") {
      return `<label class="casilla campo--completo"><input type="checkbox" name="${c.nombre}" ${v ? "checked" : ""}><span>${esc(c.etiqueta)}</span></label>`;
    }
    let control;
    switch (c.tipo) {
      case "textarea":
        control = `<textarea name="${c.nombre}" rows="3" ${req}>${esc(v)}</textarea>`; break;
      case "select":
        control = `<select name="${c.nombre}" ${req}>${c.opciones.map(([valor, texto]) =>
          `<option value="${esc(valor)}" ${String(valor) === String(v) ? "selected" : ""}>${esc(texto)}</option>`).join("")}</select>`; break;
      case "dinero":
      case "entero":
        control = `<input name="${c.nombre}" inputmode="numeric" autocomplete="off" value="${esc(v === "" ? "" : numeroParaCampo(v))}" ${c.tipo === "dinero" ? 'placeholder="$0"' : ""} ${req}>`; break;
      case "decimal":
        control = `<input name="${c.nombre}" inputmode="decimal" autocomplete="off" value="${esc(v === "" || v == null ? "" : String(v).replace(".", ","))}" ${req}>`; break;
      default:
        control = `<input type="${c.tipo || "text"}" name="${c.nombre}" value="${esc(v)}" autocomplete="off" ${c.lista ? `list="${c.lista}"` : ""} ${req}>`;
    }
    return `<label class="campo ${c.ancho === "completo" ? "campo--completo" : ""}">
      <span>${esc(c.etiqueta)}${c.requerido ? "" : " <em>(opcional)</em>"}</span>${control}${c.ayuda ? `<small>${esc(c.ayuda)}</small>` : ""}</label>`;
  }).join("");
}

// Lee y revisa los campos. Lanza un error con un mensaje claro si algo falta o no es número.
function leerCampos(form, campos) {
  const valores = {};
  for (const c of campos) {
    const el = form.elements[c.nombre];
    if (c.tipo === "casilla") { valores[c.nombre] = el.checked; continue; }
    const crudo = el.value.trim();
    if (c.tipo === "dinero" || c.tipo === "entero" || c.tipo === "decimal") {
      const n = c.tipo === "decimal" ? leerDecimal(crudo) : leerEntero(crudo);
      if (n === null) {
        if (c.requerido) throw new Error(`Falta "${c.etiqueta}".`);
        valores[c.nombre] = c.tipo === "dinero" ? 0 : null;
        continue;
      }
      if (Number.isNaN(n) || n < 0) throw new Error(`"${c.etiqueta}" tiene que ser un número.`);
      valores[c.nombre] = n;
    } else {
      if (!crudo && c.requerido) throw new Error(`Falta "${c.etiqueta}".`);
      valores[c.nombre] = crudo;
    }
  }
  return valores;
}

// ---------- Períodos (Hoy, Esta semana, Este mes…) ----------
const NOMBRES_PERIODO = { hoy: "Hoy", ayer: "Ayer", semana: "Esta semana", mes: "Este mes", "mes-pasado": "Mes pasado" };

function rangoPeriodo(clave) {
  const hoy = hoyISO();
  switch (clave) {
    case "ayer": { const a = sumarDias(hoy, -1); return [a, a]; }
    case "semana": return [sumarDias(hoy, -diaSemana(hoy)), hoy];
    case "mes": return [`${hoy.slice(0, 8)}01`, hoy];
    case "mes-pasado": { const fin = sumarDias(`${hoy.slice(0, 8)}01`, -1); return [`${fin.slice(0, 8)}01`, fin]; }
    default: return [hoy, hoy];
  }
}
// Los períodos relativos se recalculan cada vez (por si el panel quedó abierto de un día para otro)
function ajustarPeriodo(estado) {
  if (estado.periodo !== "otro") [estado.desde, estado.hasta] = rangoPeriodo(estado.periodo);
}
function textoPeriodo(estado) {
  if (estado.desde === estado.hasta) return fechaLarga(estado.desde);
  return `Del ${fechaCorta(estado.desde)} al ${fechaCorta(estado.hasta)}`;
}
function htmlPeriodo(estado, claves) {
  return `<div class="periodo">
    <div class="periodo__chips">${claves.map((k) => `<button type="button" class="chip-boton ${estado.periodo === k ? "chip-boton--activo" : ""}" data-periodo="${k}">${NOMBRES_PERIODO[k]}</button>`).join("")}</div>
    <div class="periodo__fechas">
      <input type="date" data-fecha="desde" value="${estado.desde}" aria-label="Desde"><span>a</span>
      <input type="date" data-fecha="hasta" value="${estado.hasta}" aria-label="Hasta">
    </div></div>`;
}
function conectarPeriodo(cont, estado, alCambiar) {
  cont.querySelectorAll("[data-periodo]").forEach((b) => b.addEventListener("click", () => {
    estado.periodo = b.dataset.periodo;
    alCambiar();
  }));
  cont.querySelectorAll("[data-fecha]").forEach((input) => input.addEventListener("change", () => {
    if (!input.value) return;
    estado.periodo = "otro";
    estado[input.dataset.fecha] = input.value;
    if (estado.desde > estado.hasta) [estado.desde, estado.hasta] = [estado.hasta, estado.desde];
    alCambiar();
  }));
}

// ---------- Navegación ----------
async function irAPestana() {
  const visibles = pestanasVisibles();
  const pestana = visibles.find((p) => p.id === location.hash.slice(1)) || visibles[0];
  const token = ++Panel.token;
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("activo", a.dataset.pestana === pestana.id));
  $("#barra-titulo").textContent = tituloDe(pestana);
  document.title = `${tituloDe(pestana)} · Veterinaria Toloza`;
  $("#app").classList.remove("app--menu-abierto");

  const vista = $("#vista");
  if (!vista.dataset.pestana || vista.dataset.pestana !== pestana.id) vista.innerHTML = `<p class="cargando">Cargando…</p>`;
  vista.dataset.pestana = pestana.id;
  const cont = document.createElement("div");
  cont.className = "pestana";
  try {
    await pestana.mostrar(cont);
  } catch (e) {
    console.error(e);
    cont.innerHTML = `<div class="error-carga">${icono("alerta")}<p>No se pudo cargar: ${esc(mensajeError(e))}</p><button type="button" class="boton boton--claro" data-reintentar>Reintentar</button></div>`;
    cont.querySelector("[data-reintentar]").addEventListener("click", irAPestana);
  }
  // Si mientras cargaba se eligió otra pestaña, esta ya no se muestra
  if (token === Panel.token) vista.replaceChildren(cont);
}
const recargarVista = () => irAPestana();

function mostrarApp() {
  $("#acceso").hidden = true;
  $("#app").hidden = false;
  $("#menu-rol").textContent = NOMBRES_ROL[Panel.sesion.rol];
  $("#usuario-nombre").textContent = Panel.sesion.nombre || Panel.sesion.correo;
  $("#salir").innerHTML = `${icono("salir")} Salir`;
  $("#menu-abrir").innerHTML = icono("menu");
  $("#nav").innerHTML = pestanasVisibles()
    .map((p) => `<a href="#${p.id}" data-pestana="${p.id}">${icono(p.icono)}<span>${esc(tituloDe(p))}</span></a>`).join("");
  if (!Panel.iniciado) {
    Panel.iniciado = true;
    window.addEventListener("hashchange", irAPestana);
    $("#menu-abrir").addEventListener("click", () => $("#app").classList.add("app--menu-abierto"));
    $("#menu-fondo").addEventListener("click", () => $("#app").classList.remove("app--menu-abierto"));
    $("#salir").addEventListener("click", async () => {
      await Datos.salir();
      Panel.sesion = null;
      history.replaceState(null, "", location.pathname);
      $("#vista").replaceChildren();
      delete $("#vista").dataset.pestana;
      mostrarAcceso();
    });
  }
  irAPestana();
}

function mostrarAcceso(mensaje = "") {
  $("#app").hidden = true;
  $("#acceso").hidden = false;
  $("#acceso-demo").hidden = !MODO_DEMO;
  $("#acceso-error").textContent = mensaje;
  const form = $("#form-acceso");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const boton = form.querySelector("button[type=submit]");
    $("#acceso-error").textContent = "";
    boton.disabled = true;
    try {
      const sesion = await Datos.entrar(form.correo.value.trim(), form.clave.value);
      if (!sesion?.rol) {
        await Datos.salir();
        throw new Error("Este usuario todavía no tiene permiso para el panel. Hay que darle un rol en la base (ver LEEME).");
      }
      Panel.sesion = sesion;
      form.reset();
      mostrarApp();
    } catch (err) {
      $("#acceso-error").textContent = mensajeError(err);
    } finally {
      boton.disabled = false;
    }
  };
  form.correo.focus();
}

async function arrancar() {
  if (MODO_DEMO) {
    $("#demo-aviso").hidden = false;
    $("#demo-reiniciar").addEventListener("click", async () => {
      if (!await confirmar("¿Volver a los datos de ejemplo?", { boton: "Sí, reiniciar", detalle: "Se borra todo lo que hayas cargado en el modo demo." })) return;
      Demo.reiniciar();
      location.reload();
    });
  }
  try {
    Panel.sesion = await Datos.sesion();
  } catch (e) {
    console.error(e);
    Panel.sesion = null;
  }
  if (Panel.sesion?.rol) mostrarApp();
  else mostrarAcceso();
}

document.addEventListener("DOMContentLoaded", arrancar);
