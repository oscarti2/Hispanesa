// Plantillas del argumento comercial (Toyota, Lexus u Otros). Estos son los textos de fábrica;
// los vigentes se editan en Configuración y se guardan en settings/ai_prompts.
export const MARCAS_ARGUMENTO = ['Toyota', 'Lexus', 'Otros'] as const;

export const PLANTILLAS_ARGUMENTO: Record<string, string> = {
  Toyota: "Vehículo nacional acogido al programa Toyota Ocasión que incluye:\n- Revisión de 150 puntos\n- Certificado de kilometraje\n- Certificado de no siniestralidad\n- Historial libre de cargas\n- Certificado de higienización y desinfección\n- Garantía oficial hasta 48 meses\n- Asistencia en carretera\n- Vehículo de sustitución\nDisfrute de hasta 15 años o 250.000 km de garantía en su vehículo con TOYOTA RELAX (consultar condiciones).\nGastos de cambio de titularidad no incluidos en el precio 300€.\nPosibilidad de FINANCIACIÓN al 100%\nConsulte condiciones de financiación y cotización de su seguro Toyota a nuestro equipo comercial.\nAceptamos su vehículo como parte de pago con TASACIÓN GRATUITA\nEntregamos su vehículo en cualquier punto de la península (consultar presupuesto).",
  Lexus: "¡Últimas unidades de entrega inmediata!\nLlévate este coche financiando, con 24 meses de garantía adicional, sujeto a condiciones de financiación con PRIVILEGE VO LFS.\nPuedes llevarte este coche con seguro a todo riesgo del primer año y con los mantenimientos contratados, además de un pack de accesorios. Consulta a nuestros comerciales.\nGarantizado a través del programa LEXUS SELECT, revisado en 150 puntos.\nGarantizado en caso de disconformidad puedes cambiar o devolver el vehículo (15 días o 1.000Kms)\nRecogemos su vehículo como parte de pago, tasación on-line.\nConsultar ubicación del vehículo. El anuncio puede contener errores, no tiene carácter contractual. El precio no incluye gastos de gestión y transferencia: 300€ a incluir.",
  Otros: "GRUPOBAFER, ESPECIALISTAS EN VEHICULOS DE OCASION!\nVEHICULO NACIONAL, REVISADO EN 150 PUNTOS.\nFINANCIACION 100%\nGARANTIA DE 12 MESES\nGASTOS DE GESTION 300€ NO INCLUIDOS EN EL PRECIO\nTASACION DE SU VEHICULO USADO SIN COMPROMISO\nVENTA 100% ON LINE SI LO DESEA\nENVIAMOS A TODA ESPAÑA, PIDA SU PRESUPUESTO\nESTE MES, 2000€ DE DESCUENTO POR FINANCIACION, MINIMO 15000€."
};

// Plantillas guardadas en Configuración, o las de fábrica si no hay
export const plantillasDesdeAjustes = (ajustes: any): Record<string, string> => ({
  Toyota: ajustes?.toyotaBrandArg || PLANTILLAS_ARGUMENTO.Toyota,
  Lexus: ajustes?.lexusBrandArg || PLANTILLAS_ARGUMENTO.Lexus,
  Otros: ajustes?.otrosBrandArg || PLANTILLAS_ARGUMENTO.Otros,
});
