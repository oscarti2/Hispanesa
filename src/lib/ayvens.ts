// Un texto (cliente, tienda, observaciones...) se refiere a Ayvens/ALD solo si "ALD" o "Ayvens"
// aparecen como palabra completa. Así "ALD Automotive" o "Sistema ALD" cuentan, pero no un
// apellido como OLALDE ni palabras como "respaldo" o "Maldonado".
const LETRA = 'a-z0-9áéíóúüñç';
const PALABRA_AYVENS = new RegExp(`(^|[^${LETRA}])(ald|ayvens)($|[^${LETRA}])`, 'i');

export const mencionaAyvens = (texto: unknown): boolean =>
  typeof texto === 'string' && PALABRA_AYVENS.test(texto.toLowerCase());
