// Página pública: llena los datos del negocio y carga productos y precios desde la base.

function linkWhatsapp(mensaje) {
  return NEGOCIO.whatsapp ? `https://wa.me/${NEGOCIO.whatsapp}?text=${encodeURIComponent(mensaje)}` : null;
}

function rellenarNegocio() {
  document.querySelectorAll("[data-icono]").forEach((el) => { el.innerHTML = icono(el.dataset.icono); });

  const textos = {
    eslogan: NEGOCIO.eslogan,
    direccion: NEGOCIO.direccion,
    horarioCorto: NEGOCIO.horario.map((h) => `${h.dias}: ${h.horas}`).join(" · "),
  };
  document.querySelectorAll("[data-negocio]").forEach((el) => { el.textContent = textos[el.dataset.negocio] ?? ""; });

  // Sin número de WhatsApp los botones llevan a la sección de contacto
  document.querySelectorAll("[data-whatsapp]").forEach((el) => {
    const link = linkWhatsapp(el.dataset.whatsapp);
    if (link) { el.href = link; el.target = "_blank"; el.rel = "noopener"; }
  });

  document.getElementById("horario").innerHTML = NEGOCIO.horario
    .map((h) => `<li><span>${esc(h.dias)}</span><strong>${esc(h.horas)}</strong></li>`).join("");

  const contacto = [];
  if (NEGOCIO.telefonoVisible) {
    const tel = NEGOCIO.telefonoVisible.replace(/[^\d+]/g, "");
    contacto.push(`<li>${icono("telefono")}${tel.length > 6 ? `<a href="tel:${tel}">${esc(NEGOCIO.telefonoVisible)}</a>` : `<span>${esc(NEGOCIO.telefonoVisible)}</span>`}</li>`);
  }
  if (NEGOCIO.whatsapp) contacto.push(`<li>${icono("mensaje")}<a href="${linkWhatsapp("Hola, tengo una consulta.")}" target="_blank" rel="noopener">WhatsApp</a></li>`);
  if (NEGOCIO.correo) contacto.push(`<li>${icono("correo")}<a href="mailto:${esc(NEGOCIO.correo)}">${esc(NEGOCIO.correo)}</a></li>`);
  if (NEGOCIO.instagram) contacto.push(`<li>${icono("instagram")}<a href="https://www.instagram.com/${esc(NEGOCIO.instagram)}/" target="_blank" rel="noopener">@${esc(NEGOCIO.instagram)}</a></li>`);
  if (NEGOCIO.facebook) contacto.push(`<li>${icono("facebook")}<a href="${esc(NEGOCIO.facebook)}" target="_blank" rel="noopener">Facebook</a></li>`);
  document.getElementById("contacto").innerHTML = contacto.join("");

  document.getElementById("mapa").src = NEGOCIO.mapa;
  document.getElementById("como-llegar").href = NEGOCIO.comoLlegar;
  document.getElementById("anio").textContent = partesChile().anio;
}

// Menú del celular
function conectarMenu() {
  const boton = document.getElementById("menu-boton");
  const menu = document.getElementById("menu");
  const cerrar = () => { menu.classList.remove("menu--abierto"); boton.setAttribute("aria-expanded", "false"); };
  boton.addEventListener("click", () => {
    const abierto = menu.classList.toggle("menu--abierto");
    boton.setAttribute("aria-expanded", String(abierto));
  });
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) cerrar(); });
}

// ---------- Precios de servicios ----------
const GRUPOS_PUBLICOS = [["servicio", "Consultas"], ["examen", "Exámenes"], ["peluqueria", "Peluquería"]];

function pintarPrecios(servicios) {
  const conPrecio = servicios.filter((s) => s.precio > 0);
  const grupos = GRUPOS_PUBLICOS
    .map(([tipo, titulo]) => [titulo, conPrecio.filter((s) => s.tipo === tipo)])
    .filter(([, lista]) => lista.length);
  if (!grupos.length) return;
  document.getElementById("precios-grupos").innerHTML = grupos.map(([titulo, lista]) => `
    <div class="precios__grupo">
      <h4>${esc(titulo)}</h4>
      <ul>${lista.map((s) => `<li><span>${esc(s.nombre)}</span><strong>${peso(s.precio)}</strong></li>`).join("")}</ul>
    </div>`).join("");
  document.getElementById("precios").hidden = false;
}

// ---------- Productos ----------
let productos = [];
let categoriaActual = "";

function estadoStock(p) {
  if (p.stock <= 0) return ["agotado", "Agotado"];
  if (p.stock <= p.stock_minimo) return ["pocos", "Últimas unidades"];
  return ["disponible", "Disponible"];
}

function pintarFiltros() {
  const categorias = [...new Set(productos.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, "es"));
  const filtros = document.getElementById("filtros");
  if (categorias.length < 2) { filtros.innerHTML = ""; return; }
  filtros.innerHTML = [["", "Todos"], ...categorias.map((c) => [c, c])]
    .map(([valor, texto]) => `<button type="button" class="filtro ${valor === categoriaActual ? "filtro--activo" : ""}" data-categoria="${esc(valor)}" aria-pressed="${valor === categoriaActual}">${esc(texto)}</button>`)
    .join("");
}

function pintarProductos() {
  const lista = document.getElementById("productos-lista");
  const visibles = productos.filter((p) => !categoriaActual || p.categoria === categoriaActual);
  if (!visibles.length) {
    lista.innerHTML = `<p class="vacio">Pronto vas a ver aquí nuestros productos. Mientras tanto, pregúntanos por WhatsApp.</p>`;
    return;
  }
  lista.innerHTML = visibles.map((p) => {
    const [clase, texto] = estadoStock(p);
    const consulta = linkWhatsapp(`Hola, ¿tienen disponible ${p.nombre}?`);
    return `
      <article class="producto">
        <div class="producto__foto">
          ${p.foto ? `<img src="${esc(rutaFoto(p.foto))}" alt="${esc(p.nombre)}" loading="lazy">` : `<span class="producto__sin-foto">${icono("huella")}</span>`}
          <span class="disponible disponible--${clase}">${texto}</span>
        </div>
        <div class="producto__cuerpo">
          <small class="producto__categoria">${esc(p.categoria)}</small>
          <h3>${esc(p.nombre)}</h3>
          ${p.descripcion ? `<p>${esc(p.descripcion)}</p>` : ""}
          <div class="producto__pie">
            <strong>${peso(p.precio)}</strong>
            ${consulta ? `<a class="boton boton--mini boton--suave" href="${consulta}" target="_blank" rel="noopener">Consultar</a>` : ""}
          </div>
        </div>
      </article>`;
  }).join("");
}

document.getElementById("filtros").addEventListener("click", (e) => {
  const boton = e.target.closest("[data-categoria]");
  if (!boton) return;
  categoriaActual = boton.dataset.categoria;
  pintarFiltros();
  pintarProductos();
});

async function cargar() {
  rellenarNegocio();
  conectarMenu();
  const [listaProductos, servicios] = await Promise.all([
    Datos.listar("productos", { donde: { visible: true }, orden: [["categoria"], ["nombre"]] }).catch((e) => { console.error(e); return null; }),
    Datos.listar("servicios", { donde: { activo: true, mostrar_en_pagina: true }, orden: [["orden"], ["nombre"]] }).catch(() => []),
  ]);
  if (listaProductos === null) {
    document.getElementById("productos-lista").innerHTML = `<p class="vacio">No se pudieron cargar los productos. Intenta recargar la página.</p>`;
  } else {
    productos = listaProductos;
    pintarFiltros();
    pintarProductos();
  }
  pintarPrecios(servicios);
}

cargar();
