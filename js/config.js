// Datos del negocio. Todo lo marcado con PENDIENTE hay que confirmarlo con el cliente.
const NEGOCIO = {
  nombre: "Veterinaria Toloza",
  ciudad: "Concepción",
  eslogan: "Cuidamos a tu mascota como parte de la familia",
  // Dirección, teléfono y WhatsApp sacados de su Instagram (@veterinaria_toloza). Confirmar con el dueño.
  direccion: "Lincoyán 855, Concepción",
  // Formato 569XXXXXXXX, sin + ni espacios. Vacío = los botones llevan a "Información"
  whatsapp: "56922061919",
  telefonoVisible: "+56 41 298 5419",
  correo: "",
  // PENDIENTE: nombre de la doctora, para la firma de la ficha clínica. Vacío = «Firma y timbre»
  doctora: "",
  // PENDIENTE: horario real
  horario: [
    { dias: "Lunes a viernes", horas: "Por confirmar" },
    { dias: "Sábado", horas: "Por confirmar" },
  ],
  // Usuario de Instagram sin @ y link completo de Facebook. Vacío = no se muestran
  instagram: "veterinaria_toloza",
  facebook: "",
  mapa: "https://www.google.com/maps?q=Lincoy%C3%A1n+855,+Concepci%C3%B3n,+Chile&output=embed",
  comoLlegar: "https://www.google.com/maps/dir/?api=1&destination=Lincoy%C3%A1n+855,+Concepci%C3%B3n,+Chile",
};

// Lo que le toca a la doctora. Si cambia el trato, cambiarlo también en
// fuera-del-codigo/base-de-datos/esquema.sql (función calcular_comision).
const COMISION = {
  servicio: 0.5, // servicios: 50 % del total
  examen: 10000, // exámenes: $10.000 fijos por examen, sin importar el precio
  recetado: 0.08, // productos que ella recetó y se vendieron: 8 %
  producto: 0, // productos vendidos sin receta de ella (por ejemplo, alguien que llega a comprar alimento)
};

// Base de datos (Supabase). La clave es la pública: puede ir en la página,
// lo que protege los datos son los permisos (RLS) de la base.
// Vacío = "modo demo": todo se guarda en el navegador, sirve para probar y mostrar.
const SUPABASE = {
  url: "",
  clave: "",
};
