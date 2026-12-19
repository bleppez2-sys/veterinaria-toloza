// Stock: productos con precio, cantidad, foto y aviso cuando quedan pocos.
// Las ventas descuentan el stock solas; aquí se registra lo que llega ("+ Ingreso") o se corrige.
const estadoStock = { buscar: "", categoria: "", soloBajo: false };

const CAMPOS_PRODUCTO = [
  { nombre: "nombre", etiqueta: "Nombre", requerido: true, ancho: "completo" },
  { nombre: "categoria", etiqueta: "Categoría", requerido: true, lista: "lista-categorias", ayuda: "Ej.: Alimentos, Antiparasitarios, Higiene, Accesorios" },
  { nombre: "precio", etiqueta: "Precio de venta", tipo: "dinero", requerido: true },
  { nombre: "stock", etiqueta: "Stock actual", tipo: "entero", requerido: true, defecto: 0 },
  { nombre: "stock_minimo", etiqueta: "Avisar cuando queden", tipo: "entero", requerido: true, defecto: 3, ayuda: "Se marca como «stock bajo» al llegar a esta cantidad." },
  { nombre: "descripcion", etiqueta: "Descripción", tipo: "textarea", ancho: "completo" },
  { nombre: "visible", etiqueta: "Mostrar en la página pública", tipo: "casilla", defecto: true },
];

registrarPestana({
  id: "stock", titulo: "Stock", icono: "caja", roles: ["admin"], orden: 3,
  async mostrar(cont) {
    const productos = await Datos.listar("productos", { orden: [["nombre"]] });
    pintarStock(cont, productos);
  },
});

const stockBajo = (p) => p.stock <= p.stock_minimo;

function pintarStock(cont, productos) {
  const categorias = [...new Set(productos.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, "es"));
  if (estadoStock.categoria && !categorias.includes(estadoStock.categoria)) estadoStock.categoria = "";
  const bajos = productos.filter(stockBajo).length;
  cont.innerHTML = `
    <div class="cabecera">
      <div><h1>Stock</h1><p>${productos.length} productos${bajos ? ` · <b class="texto-aviso">${bajos} con stock bajo</b>` : ""}</p></div>
      <button type="button" class="boton" data-nuevo>${icono("mas")} Nuevo producto</button>
    </div>
    <div class="filtros-barra">
      <label class="buscador">${icono("buscar")}<input type="search" data-filtro="buscar" placeholder="Buscar producto…" value="${esc(estadoStock.buscar)}"></label>
      <select data-filtro="categoria" aria-label="Categoría">
        <option value="">Todas las categorías</option>
        ${categorias.map((c) => `<option value="${esc(c)}" ${c === estadoStock.categoria ? "selected" : ""}>${esc(c)}</option>`).join("")}
      </select>
      <label class="casilla"><input type="checkbox" data-filtro="soloBajo" ${estadoStock.soloBajo ? "checked" : ""}><span>Solo stock bajo</span></label>
    </div>
    <div class="tarjeta" data-lista></div>
    <datalist id="lista-categorias">${categorias.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`;

  const lista = cont.querySelector("[data-lista]");
  const pintarLista = () => {
    const q = normalizar(estadoStock.buscar);
    const filtrados = productos.filter((p) =>
      (!q || normalizar(`${p.nombre} ${p.categoria}`).includes(q))
      && (!estadoStock.categoria || p.categoria === estadoStock.categoria)
      && (!estadoStock.soloBajo || stockBajo(p)));
    lista.innerHTML = filtrados.length
      ? `<table class="tabla tabla--stock">
          <thead><tr><th>Producto</th><th class="num">Precio</th><th class="num">Stock</th><th>En la página</th><th><span class="oculto">Acciones</span></th></tr></thead>
          <tbody>${filtrados.map(filaProducto).join("")}</tbody></table>`
      : `<p class="vacio">${productos.length ? "Ningún producto coincide con el filtro." : "Todavía no hay productos. Agrega el primero."}</p>`;
  };
  pintarLista();

  cont.querySelector('[data-filtro="buscar"]').addEventListener("input", (e) => { estadoStock.buscar = e.target.value; pintarLista(); });
  cont.querySelector('[data-filtro="categoria"]').addEventListener("change", (e) => { estadoStock.categoria = e.target.value; pintarLista(); });
  cont.querySelector('[data-filtro="soloBajo"]').addEventListener("change", (e) => { estadoStock.soloBajo = e.target.checked; pintarLista(); });
  cont.querySelector("[data-nuevo]").addEventListener("click", () => abrirProducto());

  lista.addEventListener("click", async (e) => {
    const boton = e.target.closest("button[data-accion]");
    if (!boton) return;
    const p = productos.find((x) => x.id === Number(boton.closest("[data-id]").dataset.id));
    if (boton.dataset.accion === "editar") abrirProducto(p);
    if (boton.dataset.accion === "ingreso") abrirIngreso(p);
    if (boton.dataset.accion === "borrar") {
      const ok = await confirmar(`¿Borrar «${p.nombre}»?`, { boton: "Borrar", peligro: true, detalle: "Las ventas anteriores se mantienen. Si solo quieres esconderlo de la página, desmarca «En la página»." });
      if (!ok) return;
      try { await Datos.borrar("productos", p.id); aviso("Producto borrado"); recargarVista(); } catch (err) { mostrarError(err); }
    }
  });
  lista.addEventListener("change", async (e) => {
    if (e.target.dataset.accion !== "visible") return;
    const p = productos.find((x) => x.id === Number(e.target.closest("[data-id]").dataset.id));
    try {
      await Datos.actualizar("productos", p.id, { visible: e.target.checked });
      p.visible = e.target.checked;
      aviso(p.visible ? "Ahora se ve en la página" : "Escondido de la página");
    } catch (err) { e.target.checked = !e.target.checked; mostrarError(err); }
  });
}

function filaProducto(p) {
  const [clase, nota] = p.stock <= 0 ? ["agotado", "Agotado"] : stockBajo(p) ? ["bajo", "Stock bajo"] : ["ok", ""];
  return `<tr data-id="${p.id}">
    <td><div class="producto-celda">
      ${p.foto ? `<img src="${esc(rutaFoto(p.foto, "../"))}" alt="">` : `<span class="producto-celda__sin">${icono("huella")}</span>`}
      <div><strong>${esc(p.nombre)}</strong><small>${esc(p.categoria)}</small></div></div></td>
    <td class="num" data-titulo="Precio">${peso(p.precio)}</td>
    <td class="num" data-titulo="Stock"><span class="stock stock--${clase}">${formatoNumero.format(p.stock)}</span>${nota ? `<small class="stock__nota">${nota}</small>` : ""}</td>
    <td data-titulo="En la página"><label class="interruptor"><input type="checkbox" data-accion="visible" ${p.visible ? "checked" : ""} aria-label="Mostrar en la página"><span></span></label></td>
    <td class="acciones">
      <button type="button" class="boton boton--claro boton--mini" data-accion="ingreso">${icono("mas")} Ingreso</button>
      <button type="button" class="boton-icono" data-accion="editar" aria-label="Editar">${icono("lapiz")}</button>
      <button type="button" class="boton-icono boton-icono--peligro" data-accion="borrar" aria-label="Borrar">${icono("basura")}</button>
    </td></tr>`;
}

// Llegó mercadería: se suma al stock
function abrirIngreso(p) {
  const dlg = abrirDialogo({
    titulo: "Registrar ingreso", ancho: "chico",
    cuerpo: `<form class="formulario">
      <p class="dialogo__texto"><b>${esc(p.nombre)}</b> · hoy hay ${formatoNumero.format(p.stock)}</p>
      <label class="campo"><span>¿Cuántas unidades llegaron?</span><input name="cantidad" inputmode="numeric" required autocomplete="off"></label>
      <div class="dialogo__pie"><button type="button" class="boton boton--claro" data-cerrar>Cancelar</button><button class="boton" type="submit">Sumar al stock</button></div>
    </form>`,
  });
  const form = dlg.querySelector("form");
  form.cantidad.focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const n = leerEntero(form.cantidad.value);
    if (!Number.isInteger(n) || n <= 0) { aviso("Escribe una cantidad mayor que cero.", "error"); return; }
    try {
      await conBoton(form.querySelector("[type=submit]"), () => Datos.actualizar("productos", p.id, { stock: p.stock + n }));
      dlg.close();
      aviso(`Stock de ${p.nombre}: ${p.stock + n}`);
      recargarVista();
    } catch (err) { mostrarError(err); }
  });
}

// Achica la foto antes de subirla (máximo 900 px por lado, formato webp)
async function achicarFoto(archivo, maximo = MODO_DEMO ? 500 : 900) {
  const imagen = await createImageBitmap(archivo);
  const escala = Math.min(1, maximo / Math.max(imagen.width, imagen.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(imagen.width * escala);
  lienzo.height = Math.round(imagen.height * escala);
  lienzo.getContext("2d").drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  return new Promise((resolver, rechazar) => lienzo.toBlob((b) => (b ? resolver(b) : rechazar(new Error("No se pudo procesar la foto."))), "image/webp", 0.82));
}

function abrirProducto(producto = null) {
  let foto = producto?.foto ?? null;
  let archivo = null;
  const dlg = abrirDialogo({
    titulo: producto ? "Editar producto" : "Nuevo producto",
    cuerpo: `<form class="formulario">
      <div class="foto-campo">
        <div class="foto-campo__vista" data-vista></div>
        <div class="foto-campo__acciones">
          <label class="boton boton--claro boton--mini">${icono("imagen")} Elegir foto<input type="file" accept="image/*" data-archivo hidden></label>
          <button type="button" class="boton-texto" data-quitar-foto>Quitar foto</button>
          <small>Se achica sola antes de guardarla.</small>
        </div>
      </div>
      <div class="campos">${htmlCampos(CAMPOS_PRODUCTO, producto || {})}</div>
      <div class="dialogo__pie"><button type="button" class="boton boton--claro" data-cerrar>Cancelar</button><button class="boton" type="submit">Guardar</button></div>
    </form>`,
  });
  const form = dlg.querySelector("form");
  const vista = dlg.querySelector("[data-vista]");
  const pintarFoto = (src) => { vista.innerHTML = src ? `<img src="${esc(src)}" alt="">` : icono("imagen"); };
  pintarFoto(foto ? rutaFoto(foto, "../") : null);

  dlg.querySelector("[data-archivo]").addEventListener("change", (e) => {
    archivo = e.target.files[0] || null;
    if (archivo) pintarFoto(URL.createObjectURL(archivo));
  });
  dlg.querySelector("[data-quitar-foto]").addEventListener("click", () => { archivo = null; foto = null; pintarFoto(null); });
  form.nombre.focus();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const valores = leerCampos(form, CAMPOS_PRODUCTO);
      await conBoton(form.querySelector("[type=submit]"), async () => {
        valores.foto = archivo ? await Datos.subirFoto(await achicarFoto(archivo)) : foto;
        if (producto) await Datos.actualizar("productos", producto.id, valores);
        else await Datos.insertar("productos", valores);
      });
      dlg.close();
      aviso(producto ? "Producto actualizado" : "Producto agregado");
      recargarVista();
    } catch (err) { mostrarError(err); }
  });
}
