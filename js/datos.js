// Capa de datos de toda la página.
// Con la base configurada en config.js trabaja con Supabase. Si está vacía funciona en
// "modo demo": todo se guarda en este navegador, para probar y mostrar sin crear la base.
const MODO_DEMO = !SUPABASE.url || !SUPABASE.clave;
const db = MODO_DEMO ? null : window.supabase.createClient(SUPABASE.url, SUPABASE.clave);

// Lo que le toca a la doctora por una línea de venta.
// Es la misma regla que calcular_comision en la base: si cambia, cambiar las dos.
function comisionItem(tipo, cantidad, subtotal, recetado = false) {
  if (tipo === "servicio") return Math.round(subtotal * COMISION.servicio);
  if (tipo === "examen") return COMISION.examen * cantidad;
  if (tipo === "producto") return Math.round(subtotal * (recetado ? COMISION.recetado : COMISION.producto));
  return 0;
}

// Cuánto debería haber en la caja: lo que había al abrir + efectivo vendido + ingresos − retiros.
// Es la misma cuenta que cerrar_caja en la base: si cambia, cambiar las dos.
function resumenCaja(caja, ventas, movimientos) {
  const validas = ventas.filter((v) => !v.anulada);
  const suma = (lista, campo) => lista.reduce((s, x) => s + x[campo], 0);
  const r = {
    ventas: validas.length,
    debito: suma(validas, "pago_debito"),
    transferencia: suma(validas, "pago_transferencia"),
    efectivo: suma(validas, "pago_efectivo"),
    ingresos: suma(movimientos.filter((m) => m.tipo === "ingreso"), "monto"),
    retiros: suma(movimientos.filter((m) => m.tipo === "retiro"), "monto"),
  };
  return { ...r, esperado: caja.monto_inicial + r.efectivo + r.ingresos - r.retiros };
}

function mensajeError(error) {
  const texto = error?.message || String(error || "");
  if (/Invalid login credentials/i.test(texto)) return "Correo o clave incorrectos.";
  if (/Email not confirmed/i.test(texto)) return "Este correo todavía no está confirmado en Supabase.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(texto)) return "No hay conexión a internet. Intenta de nuevo.";
  if (/JWT expired/i.test(texto)) return "La sesión expiró. Vuelve a entrar.";
  if (/QuotaExceeded|quota/i.test(texto)) return "No queda espacio en el modo demo. Prueba con una foto más chica.";
  return texto || "Ocurrió un error inesperado.";
}

function revisar({ data, error }) {
  if (error) throw error;
  return data;
}

// =====================================================================
// Modo demo: las mismas tablas que la base, guardadas en localStorage
// =====================================================================
const Demo = {
  clave: "veterinaria-toloza-demo",
  cache: null,
  leer() {
    if (!this.cache) {
      try { this.cache = JSON.parse(localStorage.getItem(this.clave)); } catch { this.cache = null; }
      if (!this.cache) { this.cache = datosDemo(); this.guardar(); }
      // Datos guardados antes de que existiera la caja
      for (const tabla of ["cajas", "caja_movimientos"]) this.cache[tabla] ??= [];
    }
    return this.cache;
  },
  guardar() { localStorage.setItem(this.clave, JSON.stringify(this.cache)); },
  reiniciar() { localStorage.removeItem(this.clave); this.cache = null; },
  nuevoId(lista) { return lista.reduce((m, f) => Math.max(m, f.id), 0) + 1; },
};

// Copia, para que nadie cambie los datos guardados sin pasar por Datos
const copia = (x) => JSON.parse(JSON.stringify(x));

// Valores por defecto de cada tabla (los mismos "default" de la base)
const DEFECTOS = {
  productos: { categoria: "Otros", descripcion: "", precio: 0, stock: 0, stock_minimo: 3, foto: null, visible: true },
  servicios: { precio: 0, mostrar_en_pagina: true, activo: true, orden: 0 },
  horas_doctora: { telefono: "", ficha: "", motivo: "", notas: "", receta: [], receta_estado: "", receta_venta_id: null, estado: "agendada", venta_id: null },
  horas_peluqueria: { telefono: "", mascota: "", raza: "", peso_kg: null, valor: 0, notas: "", estado: "agendada", venta_id: null },
  cajas: { cerrada: null, monto_inicial: 0, ventas: 0, debito: 0, transferencia: 0, efectivo: 0, ingresos: 0, retiros: 0, esperado: null, contado: null, nota: "" },
  caja_movimientos: { motivo: "" },
};

function compararDemo(x, y) {
  if (x === y) return 0;
  if (x == null) return -1;
  if (y == null) return 1;
  return typeof x === "string" ? x.localeCompare(y, "es") : x - y;
}

function filtrarDemo(filas, { donde = {}, rango, orden = [] } = {}) {
  let r = filas.filter((f) => Object.entries(donde).every(([c, v]) => f[c] === v));
  if (rango) {
    const [c, desde, hasta] = rango;
    r = r.filter((f) => (desde == null || f[c] >= desde) && (hasta == null || f[c] < hasta));
  }
  if (orden.length) {
    r.sort((a, b) => {
      for (const [c, asc = true] of orden) {
        const cmp = compararDemo(a[c], b[c]);
        if (cmp) return asc ? cmp : -cmp;
      }
      return 0;
    });
  }
  return copia(r);
}

// Lo mismo que hace registrar_venta en la base. Primero revisa todo y después guarda,
// así un error no deja la venta a medias.
function registrarVentaDemo(d, datos, fecha = new Date().toISOString()) {
  const items = datos.items || [];
  if (!items.length) throw new Error("La venta no tiene productos ni servicios.");
  const pedido = {};
  for (const it of items) {
    if (!["producto", "servicio", "examen", "peluqueria"].includes(it.tipo)) throw new Error(`Tipo de línea desconocido: ${it.tipo}`);
    if (!Number.isInteger(it.cantidad) || it.cantidad <= 0) throw new Error("Hay una cantidad inválida.");
    if (!Number.isInteger(it.precio_unitario) || it.precio_unitario < 0) throw new Error("Hay un precio inválido.");
    if (it.tipo === "producto") pedido[it.producto_id] = (pedido[it.producto_id] || 0) + it.cantidad;
  }
  for (const [id, cantidad] of Object.entries(pedido)) {
    const p = d.productos.find((x) => x.id === Number(id));
    if (!p) throw new Error("Un producto de la venta ya no existe.");
    if (p.stock < cantidad) throw new Error(`No hay stock suficiente de ${p.nombre} (quedan ${p.stock}).`);
  }
  const pagos = { debito: Number(datos.debito) || 0, transferencia: Number(datos.transferencia) || 0, efectivo: Number(datos.efectivo) || 0 };
  if (Object.values(pagos).some((m) => m < 0)) throw new Error("Los montos de pago no pueden ser negativos.");
  const total = items.reduce((s, it) => s + it.cantidad * it.precio_unitario, 0);
  const pagado = pagos.debito + pagos.transferencia + pagos.efectivo;
  if (pagado !== total) throw new Error(`Los pagos (${peso(pagado)}) no suman el total de la venta (${peso(total)}).`);

  const ventaId = Demo.nuevoId(d.ventas);
  let itemId = Demo.nuevoId(d.venta_items);
  let comisionTotal = 0;
  for (const it of items) {
    const subtotal = it.cantidad * it.precio_unitario;
    const recetado = it.tipo === "producto" && Boolean(it.recetado);
    const comision = comisionItem(it.tipo, it.cantidad, subtotal, recetado);
    comisionTotal += comision;
    if (it.tipo === "producto") d.productos.find((x) => x.id === it.producto_id).stock -= it.cantidad;
    d.venta_items.push({
      id: itemId++, venta_id: ventaId, tipo: it.tipo, producto_id: it.producto_id ?? null, servicio_id: it.servicio_id ?? null,
      descripcion: String(it.descripcion || "").trim() || "Sin descripción", cantidad: it.cantidad, precio_unitario: it.precio_unitario, subtotal, comision, recetado,
    });
  }
  d.ventas.push({
    id: ventaId, fecha, total, pago_debito: pagos.debito, pago_transferencia: pagos.transferencia, pago_efectivo: pagos.efectivo,
    comision_doctora: comisionTotal, nota: datos.nota || "", anulada: false,
  });
  const marcar = (tabla, id) => {
    const h = id && d[tabla].find((x) => x.id === id);
    if (h) Object.assign(h, { estado: "atendida", venta_id: ventaId });
  };
  marcar("horas_doctora", datos.hora_doctora_id);
  marcar("horas_peluqueria", datos.hora_peluqueria_id);
  const conReceta = datos.receta_hora_id && d.horas_doctora.find((x) => x.id === datos.receta_hora_id);
  if (conReceta) Object.assign(conReceta, { receta_estado: "cobrada", receta_venta_id: ventaId });
  return ventaId;
}

// Datos de ejemplo para el modo demo (productos genéricos y precios inventados)
function datosDemo() {
  const d = { productos: [], servicios: [], ventas: [], venta_items: [], horas_doctora: [], horas_peluqueria: [], cajas: [], caja_movimientos: [] };
  const productos = [
    ["Alimento perro adulto 15 kg", "Alimentos", 42990, 8, 3, "Alimento completo para perros adultos de raza mediana."],
    ["Alimento perro cachorro 3 kg", "Alimentos", 15990, 5, 3, "Para cachorros hasta los 12 meses."],
    ["Alimento gato adulto 7,5 kg", "Alimentos", 34990, 2, 3, "Con control de bolas de pelo."],
    ["Sobre húmedo gato 85 g", "Alimentos", 990, 40, 10, "Trozos en salsa, varios sabores."],
    ["Antiparasitario interno perro", "Antiparasitarios", 6990, 15, 5, "Comprimido según peso. Consulta la dosis."],
    ["Pipeta antipulgas gato", "Antiparasitarios", 8990, 0, 4, "Protección por un mes."],
    ["Collar antipulgas perro", "Antiparasitarios", 12990, 6, 2, "Hasta 8 meses de protección."],
    ["Shampoo dermatológico 250 ml", "Higiene", 11990, 4, 2, "Para pieles sensibles."],
    ["Arena sanitaria 10 kg", "Higiene", 9990, 12, 4, "Aglomerante y sin olor."],
    ["Snack dental perro", "Snacks y juguetes", 4990, 20, 5, "Ayuda a limpiar los dientes."],
    ["Juguete mordedor", "Snacks y juguetes", 5990, 7, 2, "Goma resistente."],
    ["Correa reforzada", "Accesorios", 8990, 3, 2, "1,5 m, con mango acolchado."],
  ];
  productos.forEach(([nombre, categoria, precio, stock, stock_minimo, descripcion], i) =>
    d.productos.push({ id: i + 1, nombre, categoria, descripcion, precio, stock, stock_minimo, foto: null, visible: true }));

  const servicios = [
    ["Consulta general", "servicio", 18000], ["Control", "servicio", 12000], ["Vacunación", "servicio", 15000],
    ["Hemograma", "examen", 22000], ["Perfil bioquímico", "examen", 35000],
    ["Baño", "peluqueria", 15000], ["Baño + peluquería", "peluqueria", 25000], ["Peluquería", "peluqueria", 18000],
  ];
  servicios.forEach(([nombre, tipo, precio], i) =>
    d.servicios.push({ id: i + 1, nombre, tipo, precio, mostrar_en_pagina: true, activo: true, orden: i }));

  const hoy = hoyISO();
  const doctora = [
    [0, "10:00", "Luna", "Camila Rojas", "+56 9 1234 5678", "1042", "Control de vacunas"],
    [0, "11:30", "Rocky", "Pedro Fuentes", "+56 9 2345 6789", "0877", "Cojea de la pata trasera"],
    [0, "16:00", "Michi", "Valentina Soto", "+56 9 3456 7890", "", "Vómitos desde ayer"],
    [1, "10:30", "Toby", "Jorge Muñoz", "+56 9 4567 8901", "0655", "Revisión de oídos"],
  ];
  doctora.forEach(([dias, hora, mascota, tutor, telefono, ficha, motivo], i) =>
    d.horas_doctora.push({ ...DEFECTOS.horas_doctora, id: i + 1, fecha: sumarDias(hoy, dias), hora, mascota, tutor, telefono, ficha, motivo }));
  // Consultas pasadas con notas, para que el historial de los pacientes no parta vacío
  const pasadas = [
    [-45, "10:30", "Luna", "Camila Rojas", "+56 9 1234 5678", "1042", "Primera vacuna", "Vacuna óctuple, 1.ª dosis. Peso 4,2 kg. Desparasitada. Próxima dosis en 1 mes."],
    [-90, "17:00", "Rocky", "Pedro Fuentes", "+56 9 2345 6789", "0877", "Control después de la esterilización", "Herida cerrada y limpia. Se retiran puntos. Alta."],
    [-21, "12:00", "Toby", "Jorge Muñoz", "+56 9 4567 8901", "0655", "Se rasca las orejas", "Otitis externa en oído derecho. Limpieza y gotas 2 veces al día por 7 días. Control en 3 semanas."],
  ];
  pasadas.forEach(([dias, hora, mascota, tutor, telefono, ficha, motivo, notas], i) =>
    d.horas_doctora.push({ ...DEFECTOS.horas_doctora, id: doctora.length + i + 1, fecha: sumarDias(hoy, dias), hora, mascota, tutor, telefono, ficha, motivo, notas, estado: "atendida" }));
  Object.assign(d.horas_doctora.find((h) => h.mascota === "Toby" && h.estado === "atendida"), {
    receta: [{ producto_id: 8, nombre: "Shampoo dermatológico 250 ml", cantidad: 1, indicaciones: "Bañarlo una vez por semana durante un mes." }],
    receta_estado: "cobrada",
  });

  const peluqueria = [
    [0, "09:30", "Fernanda Lagos", "+56 9 5678 9012", "Bruno", "Poodle", 6.5, "Baño + peluquería", 25000],
    [0, "12:00", "Ricardo Vera", "+56 9 6789 0123", "Kira", "", 22, "Baño", 15000],
    [1, "15:00", "Daniela Paz", "+56 9 7890 1234", "Copito", "Bichón frisé", 5, "Peluquería", 18000],
  ];
  peluqueria.forEach(([dias, hora, tutor, telefono, mascota, raza, peso_kg, servicio, valor], i) =>
    d.horas_peluqueria.push({ ...DEFECTOS.horas_peluqueria, id: i + 1, fecha: sumarDias(hoy, dias), hora, tutor, telefono, mascota, raza, peso_kg, servicio, valor }));
  // Visitas pasadas con notas, para que el historial de los clientes no parta vacío
  const pasadasPelu = [
    [-35, "10:00", "Fernanda Lagos", "+56 9 5678 9012", "Bruno", "Poodle", 6.2, "Baño + peluquería", 25000, "Corte cachorro con tijera, orejas largas. Se pone nervioso con el secador: secar con aire tibio y bajo."],
    [-28, "16:30", "Daniela Paz", "+56 9 7890 1234", "Copito", "Bichón frisé", 5, "Baño", 15000, "Tenía nudos detrás de las orejas. Se recomienda cepillar 2 veces por semana."],
  ];
  pasadasPelu.forEach(([dias, hora, tutor, telefono, mascota, raza, peso_kg, servicio, valor, notas], i) =>
    d.horas_peluqueria.push({ ...DEFECTOS.horas_peluqueria, id: peluqueria.length + i + 1, fecha: sumarDias(hoy, dias), hora, tutor, telefono, mascota, raza, peso_kg, servicio, valor, notas, estado: "atendida" }));

  // Algunas ventas de los últimos días para que los resúmenes no partan vacíos
  const momento = (diasAtras, hora) => {
    const [a, m, dia] = sumarDias(hoy, -diasAtras).split("-").map(Number);
    return fechaChile(a, m, dia, hora).toISOString();
  };
  const linea = (tipo, id, descripcion, precio, cantidad = 1) => ({
    tipo, cantidad, precio_unitario: precio, descripcion,
    producto_id: tipo === "producto" ? id : null, servicio_id: tipo === "producto" ? null : id,
  });
  const ventas = [
    [6, 11, [linea("servicio", 1, "Consulta general", 18000), linea("producto", 5, "Antiparasitario interno perro", 6990)], { debito: 24990 }],
    [5, 13, [linea("producto", 1, "Alimento perro adulto 15 kg", 42990)], { debito: 30000, efectivo: 12990 }],
    [4, 10, [linea("servicio", 1, "Consulta general", 18000), linea("examen", 4, "Hemograma", 22000)], { transferencia: 40000 }],
    [3, 17, [linea("peluqueria", 7, "Baño + peluquería", 25000)], { efectivo: 25000 }],
    [2, 12, [linea("producto", 4, "Sobre húmedo gato 85 g", 990, 6), linea("producto", 9, "Arena sanitaria 10 kg", 9990)], { debito: 10000, efectivo: 5930 }],
    [1, 16, [linea("servicio", 3, "Vacunación", 15000), linea("examen", 5, "Perfil bioquímico", 35000)], { debito: 25000, transferencia: 25000 }],
    [0, 9, [linea("producto", 10, "Snack dental perro", 4990, 2)], { efectivo: 9980 }],
  ];
  // (si todavía no son las 9, la venta de hoy queda con la hora actual)
  const ahora = new Date().toISOString();
  for (const [diasAtras, hora, items, pagos] of ventas) {
    const fecha = momento(diasAtras, hora);
    registrarVentaDemo(d, { items, ...pagos, nota: "" }, fecha > ahora ? ahora : fecha);
  }

  // La caja de la semana pasada, ya cerrada, y la de esta semana
  d.cajas.push(
    {
      ...DEFECTOS.cajas, id: 1, abierta: momento(13, 9), cerrada: momento(7, 19), monto_inicial: 50000, ventas: 18, debito: 214500, transferencia: 96000,
      efectivo: 132400, ingresos: 0, retiros: 30000, esperado: 152400, contado: 151900, nota: "Faltaron $500, seguramente un vuelto.",
    },
    { ...DEFECTOS.cajas, id: 2, abierta: momento(6, 9), monto_inicial: 50000 },
  );
  d.caja_movimientos.push(
    { id: 1, caja_id: 1, fecha: momento(9, 12), tipo: "retiro", monto: 30000, motivo: "Pago al proveedor de alimento" },
    { id: 2, caja_id: 2, fecha: momento(2, 15), tipo: "retiro", monto: 8000, motivo: "Artículos de aseo" },
  );
  return d;
}

// =====================================================================
// Lo que usan las páginas
// =====================================================================
const Datos = {
  // opciones: { donde: {campo: valor}, rango: [campo, desde, hastaSinIncluir], orden: [[campo, ascendente]] }
  async listar(tabla, opciones = {}) {
    if (MODO_DEMO) return filtrarDemo(Demo.leer()[tabla], opciones);
    const { donde = {}, rango, orden = [] } = opciones;
    let q = db.from(tabla).select("*");
    for (const [c, v] of Object.entries(donde)) q = q.eq(c, v);
    if (rango) {
      const [c, desde, hasta] = rango;
      if (desde != null) q = q.gte(c, desde);
      if (hasta != null) q = q.lt(c, hasta);
    }
    for (const [c, asc = true] of orden) q = q.order(c, { ascending: asc });
    return revisar(await q);
  },

  async insertar(tabla, fila) {
    if (MODO_DEMO) {
      const d = Demo.leer();
      const nueva = { ...DEFECTOS[tabla], ...fila, id: Demo.nuevoId(d[tabla]) };
      d[tabla].push(nueva);
      Demo.guardar();
      return copia(nueva);
    }
    return revisar(await db.from(tabla).insert(fila).select().single());
  },

  async actualizar(tabla, id, cambios) {
    if (MODO_DEMO) {
      const d = Demo.leer();
      const fila = d[tabla].find((f) => f.id === id);
      if (!fila) throw new Error("Ese registro ya no existe.");
      Object.assign(fila, cambios);
      Demo.guardar();
      return copia(fila);
    }
    return revisar(await db.from(tabla).update(cambios).eq("id", id).select().single());
  },

  async borrar(tabla, id) {
    if (MODO_DEMO) {
      const d = Demo.leer();
      d[tabla] = d[tabla].filter((f) => f.id !== id);
      // Igual que "on delete set null" en la base: las ventas guardan la descripción
      if (tabla === "productos") d.venta_items.forEach((i) => { if (i.producto_id === id) i.producto_id = null; });
      if (tabla === "servicios") d.venta_items.forEach((i) => { if (i.servicio_id === id) i.servicio_id = null; });
      Demo.guardar();
      return;
    }
    revisar(await db.from(tabla).delete().eq("id", id));
  },

  // Horas que tengan el texto en alguno de los campos (las más nuevas primero)
  async buscarHoras(tabla, campos, texto, limite = 150) {
    const buscado = normalizar(texto).trim();
    if (MODO_DEMO) {
      return filtrarDemo(Demo.leer()[tabla], { orden: [["fecha", false], ["hora", false]] })
        .filter((h) => campos.some((c) => normalizar(h[c]).includes(buscado))).slice(0, limite);
    }
    const limpio = String(texto).replace(/[,()%*\\"]/g, " ").trim();
    return revisar(await db.from(tabla).select("*")
      .or(campos.map((c) => `${c}.ilike.%${limpio}%`).join(","))
      .order("fecha", { ascending: false }).order("hora", { ascending: false }).limit(limite));
  },
  // Consultas de la doctora por mascota, tutor o n.º de ficha
  buscarConsultas(texto, limite) { return this.buscarHoras("horas_doctora", ["mascota", "tutor", "ficha"], texto, limite); },

  // Ventas entre dos momentos (ISO), con sus líneas, de la más nueva a la más antigua
  async ventas(desde, hasta) {
    let ventas;
    if (MODO_DEMO) {
      const d = Demo.leer();
      ventas = filtrarDemo(d.ventas, { rango: ["fecha", desde, hasta], orden: [["fecha", false]] });
      for (const v of ventas) v.venta_items = copia(d.venta_items.filter((i) => i.venta_id === v.id));
    } else {
      ventas = revisar(await db.from("ventas").select("*, venta_items(*)").gte("fecha", desde).lt("fecha", hasta).order("fecha", { ascending: false }));
    }
    for (const v of ventas) v.venta_items.sort((a, b) => a.id - b.id);
    return ventas;
  },

  // Una venta con sus líneas, la hora a la que corresponde (consulta o peluquería) y la receta
  // que se cobró en ella, para armar el comprobante
  async venta(id) {
    let venta;
    if (MODO_DEMO) {
      const d = Demo.leer();
      const v = d.ventas.find((x) => x.id === id);
      if (v) venta = { ...copia(v), venta_items: copia(d.venta_items.filter((i) => i.venta_id === id)) };
    } else {
      venta = revisar(await db.from("ventas").select("*, venta_items(*)").eq("id", id).maybeSingle());
    }
    if (!venta) throw new Error("La venta no existe.");
    venta.venta_items.sort((a, b) => a.id - b.id);
    const [consulta, receta, peluqueria] = await Promise.all([
      this.listar("horas_doctora", { donde: { venta_id: id } }),
      this.listar("horas_doctora", { donde: { receta_venta_id: id } }),
      this.listar("horas_peluqueria", { donde: { venta_id: id } }),
    ]);
    venta.hora = consulta[0] || receta[0] || peluqueria[0] || null;
    venta.receta = receta[0]?.receta || [];
    return venta;
  },

  async registrarVenta(datos) {
    if (MODO_DEMO) {
      const id = registrarVentaDemo(Demo.leer(), datos);
      Demo.guardar();
      return id;
    }
    return revisar(await db.rpc("registrar_venta", { datos }));
  },

  async anularVenta(id) {
    if (MODO_DEMO) {
      const d = Demo.leer();
      const v = d.ventas.find((x) => x.id === id);
      if (!v || v.anulada) throw new Error("La venta no existe o ya estaba anulada.");
      v.anulada = true;
      for (const i of d.venta_items.filter((x) => x.venta_id === id && x.tipo === "producto")) {
        const p = d.productos.find((x) => x.id === i.producto_id);
        if (p) p.stock += i.cantidad;
      }
      for (const tabla of ["horas_doctora", "horas_peluqueria"]) d[tabla].forEach((h) => { if (h.venta_id === id) h.venta_id = null; });
      d.horas_doctora.forEach((h) => { if (h.receta_venta_id === id) Object.assign(h, { receta_venta_id: null, receta_estado: "pendiente" }); });
      Demo.guardar();
      return;
    }
    revisar(await db.rpc("anular_venta", { p_venta: id }));
  },

  // ---------- Caja ----------
  // La caja abierta con sus ventas y movimientos, o null si está cerrada
  async cajaAbierta() {
    const caja = (await this.listar("cajas", { orden: [["abierta", false]] })).find((c) => !c.cerrada);
    if (!caja) return null;
    const [ventas, movimientos] = await Promise.all([
      this.ventas(caja.abierta, "9999-12-31T00:00:00.000Z"),
      this.listar("caja_movimientos", { donde: { caja_id: caja.id }, orden: [["fecha", false]] }),
    ]);
    return { ...caja, movimientos, resumen: resumenCaja(caja, ventas, movimientos) };
  },

  async abrirCaja(monto_inicial) {
    if (MODO_DEMO) {
      if (Demo.leer().cajas.some((c) => !c.cerrada)) throw new Error("Ya hay una caja abierta.");
      return this.insertar("cajas", { abierta: new Date().toISOString(), monto_inicial });
    }
    try {
      return await this.insertar("cajas", { monto_inicial });
    } catch (e) {
      throw e.code === "23505" ? new Error("Ya hay una caja abierta.") : e;
    }
  },

  async moverCaja(caja_id, { tipo, monto, motivo }) {
    const fila = { caja_id, tipo, monto, motivo };
    if (MODO_DEMO) fila.fecha = new Date().toISOString();
    return this.insertar("caja_movimientos", fila);
  },

  // Guarda el resumen tal como quedó: lo que se anule después no cambia un cierre ya hecho
  async cerrarCaja(id, contado, nota) {
    if (MODO_DEMO) {
      const caja = await this.cajaAbierta();
      if (caja?.id !== id) throw new Error("Esta caja ya estaba cerrada.");
      return this.actualizar("cajas", id, { ...caja.resumen, cerrada: new Date().toISOString(), contado, nota });
    }
    return revisar(await db.rpc("cerrar_caja", { p_caja: id, p_contado: contado, p_nota: nota }));
  },

  // Lo que le corresponde a la doctora: una fila por línea vendida con comisión
  async comisiones(desde, hasta) {
    if (MODO_DEMO) {
      const d = Demo.leer();
      const filas = [];
      for (const v of d.ventas) {
        if (v.anulada || v.fecha < desde || v.fecha >= hasta) continue;
        for (const i of d.venta_items) {
          if (i.venta_id === v.id && i.comision > 0) {
            filas.push({ venta_id: v.id, fecha: v.fecha, tipo: i.tipo, descripcion: i.descripcion, cantidad: i.cantidad, subtotal: i.subtotal, comision: i.comision });
          }
        }
      }
      return filas.sort((a, b) => compararDemo(b.fecha, a.fecha));
    }
    return revisar(await db.rpc("comisiones_doctora", { desde, hasta }));
  },

  // Sube una foto ya achicada y devuelve su link
  async subirFoto(blob) {
    if (MODO_DEMO) {
      return new Promise((resolver, rechazar) => {
        const lector = new FileReader();
        lector.onload = () => resolver(lector.result);
        lector.onerror = () => rechazar(new Error("No se pudo leer la foto."));
        lector.readAsDataURL(blob);
      });
    }
    const nombre = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`;
    revisar(await db.storage.from("productos").upload(nombre, blob, { contentType: "image/webp", cacheControl: "31536000" }));
    return db.storage.from("productos").getPublicUrl(nombre).data.publicUrl;
  },

  // ---------- Sesión ----------
  async sesion() {
    if (MODO_DEMO) {
      try { return JSON.parse(sessionStorage.getItem("veterinaria-toloza-sesion")); } catch { return null; }
    }
    const { data: { session } } = await db.auth.getSession();
    if (!session) return null;
    const perfil = revisar(await db.from("perfiles").select("rol, nombre").eq("id", session.user.id).maybeSingle());
    return { correo: session.user.email, rol: perfil?.rol ?? null, nombre: perfil?.nombre || session.user.email };
  },

  async entrar(correo, clave) {
    if (MODO_DEMO) {
      const usuarios = {
        "admin@demo.cl": { rol: "admin", nombre: "Administración" },
        "doctora@demo.cl": { rol: "doctora", nombre: "Doctora" },
        "peluqueria@demo.cl": { rol: "peluqueria", nombre: "Peluquería" },
      };
      const u = usuarios[correo.toLowerCase()];
      if (!u) throw new Error("En el modo demo entra con admin@demo.cl, doctora@demo.cl o peluqueria@demo.cl.");
      const sesion = { correo: correo.toLowerCase(), ...u };
      sessionStorage.setItem("veterinaria-toloza-sesion", JSON.stringify(sesion));
      return sesion;
    }
    revisar(await db.auth.signInWithPassword({ email: correo, password: clave }));
    return this.sesion();
  },

  async salir() {
    if (MODO_DEMO) { sessionStorage.removeItem("veterinaria-toloza-sesion"); return; }
    await db.auth.signOut();
  },
};
