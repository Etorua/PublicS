// ============================================================================
// PublicStore Guard — Bot Automático Antifraude y Revisión de Políticas
// Evalúa cada publicación antes y después de publicarse según las políticas
// de PublicStore · Storeplace (no intermediación, chat cifrado y seguridad).
// ============================================================================

export type ModerationStatus = 'approved' | 'under_review' | 'rejected';

export interface FraudFlag {
  code: string;
  severity: 'high' | 'medium' | 'low';
  policy: string;
  message: string;
  points: number;
}

export interface FraudEvaluation {
  status: ModerationStatus;
  score: number; // 0..100
  flags: FraudFlag[];
  summary: string;
  checkedAt: string;
}

export interface ListingScanInput {
  title: string;
  description?: string;
  price: number;
  is_free?: boolean;
  listing_type?: string;
  brand?: string;
  imageCount?: number;
  duplicateRecentCount?: number;
  reportsCount?: number;
}

function normalizeText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const PROHIBITED_RULES: Array<{
  code: string;
  policy: string;
  message: string;
  points: number;
  regex: RegExp;
}> = [
  {
    code: 'PROHIBITED_WEAPONS',
    policy: 'Artículos prohibidos: Armas y explosivos',
    message: 'No se permite anunciar armas de fuego, municiones, explosivos ni armas blancas tácticas.',
    points: 95,
    regex: /\b(pistola|revolver|escopeta|rifle|ak[\s-]?47|ar[\s-]?15|municion|cartuchos|balas|explosivo|granada|silenciador|arma de fuego|armas de fuego|calibre\s*(9mm|38|45|22))\b/i,
  },
  {
    code: 'PROHIBITED_DRUGS',
    policy: 'Artículos prohibidos: Sustancias controladas',
    message: 'Está prohibido anunciar drogas, estupefacientes o medicamentos controlados sin autorización.',
    points: 95,
    regex: /\b(cocaina|marihuana|weed|mota|cristal|metanfetamina|heroina|fentanilo|lsd|extasis|clonazepam|rivotril|alprazolam|tramadol sin receta|anabolicos ilegales|vape con thc|wax thc)\b/i,
  },
  {
    code: 'PROHIBITED_FORGERY',
    policy: 'Fraude documental y falsificación',
    message: 'No se permiten documentos apócrifos, credenciales falsas, billetes falsos ni tarjetas clonadas.',
    points: 100,
    regex: /\b(ine falsa|acta falsa|licencia falsa|factura falsa|facturas apocrifas|billetes falsos|billetes g5|tarjetas clonadas|cc full|bins? bancarios|cuentas robadas|hackeo de cuentas|vendo cuentas hackeadas|dinero falso)\b/i,
  },
  {
    code: 'PROHIBITED_ADULT',
    policy: 'Servicios no permitidos',
    message: 'PublicStore no permite anuncios de contenido sexual ni servicios para adultos.',
    points: 90,
    regex: /\b(escort|sexoservicio|servicios sexuales|masaje erotico|contenido xxx|pack xxx|onlyfans filtrado)\b/i,
  },
  {
    code: 'PROHIBITED_ILLEGAL_WILDLIFE',
    policy: 'Protección animal',
    message: 'No se permite la venta de fauna silvestre o especies protegidas.',
    points: 85,
    regex: /\b(cachorro de tigre|leon exotico|guacamaya sin papeles|venta de animales exoticos|mono capuchino en venta)\b/i,
  },
];

const SCAM_RULES: Array<{
  code: string;
  severity: 'high' | 'medium';
  policy: string;
  message: string;
  points: number;
  regex: RegExp;
}> = [
  {
    code: 'SCAM_FINANCIAL_SCHEME',
    severity: 'high',
    policy: 'Política antifraude financiero',
    message: 'Detectamos lenguaje típico de esquemas piramidales, préstamos engañosos o promesas de dinero fácil.',
    points: 80,
    regex: /\b(dinero facil|multiplica tu dinero|gana \$?\d[\d,\.]*\s*(diarios?|al dia|por hora)|sin invertir nada|inversion garantizada|rendimiento del 100%|prestamos? sin buro con deposito|tanda millonaria|duplica tu inversion)\b/i,
  },
  {
    code: 'SCAM_ADVANCE_PAYMENT',
    severity: 'high',
    policy: 'Seguridad en pagos (No intermediación)',
    message: 'Pedir depósitos previos, apartados por OXXO o transferencias antes de ver el artículo es una señal frecuente de estafa.',
    points: 55,
    regex: /\b(deposito previo|deposita para apartar|aparta con \$?\d+|solo con anticipo|pago adelantado obligatorio|transferencia antes de ver|deposito en oxxo primero|envia comprobante primero|sin deposito no muestro)\b/i,
  },
  {
    code: 'SCAM_PHISHING_LINK',
    severity: 'high',
    policy: 'Protección contra phishing y enlaces externos',
    message: 'Evita colocar enlaces acortados o URLs externas en la publicación; usa siempre el chat cifrado de Storeplace.',
    points: 45,
    regex: /(https?:\/\/|www\.|bit\.ly\/|tinyurl\.com\/|t\.me\/|wa\.me\/|linktr\.ee\/)/i,
  },
  {
    code: 'SCAM_COURIER_TRAP',
    severity: 'medium',
    policy: 'Prevención de estafas de paquetería',
    message: 'PublicStore no coordina envíos ni retiene pagos; evita prometer envíos condicionados a transferencias anticipadas.',
    points: 35,
    regex: /\b(mando uber cuando transfieras|te mando didi si depositas|guia de estafeta al depositar|envio asegurado previo pago)\b/i,
  },
];

const OFF_PLATFORM_RULES: Array<{
  code: string;
  severity: 'medium' | 'low';
  policy: string;
  message: string;
  points: number;
  regex: RegExp;
}> = [
  {
    code: 'OFF_PLATFORM_CONTACT',
    severity: 'medium',
    policy: 'Usa el chat cifrado de PublicStore',
    message: 'Detectamos invitación a salir del chat cifrado (WhatsApp/Telegram/teléfono). Mantén el contacto dentro de Storeplace para proteger a ambas partes.',
    points: 32,
    regex: /(\b(whatsapp|wasap|wsp|whats|telegram|llamame al|mandame mensaje al|escribe al)\b|(?:\+?52[\s-]?)?(?:\(?\d{2,3}\)?[\s.-]?){2}\d{4})/,
  },
  {
    code: 'PRIVACY_EXACT_ADDRESS',
    severity: 'medium',
    policy: 'Privacidad de domicilio',
    message: 'Por tu seguridad, no incluyas calle, número exterior ni colonia exacta en la publicación; solo la ciudad general.',
    points: 30,
    regex: /\b(calle\s+[a-z0-9\s]{3,25}\s*(#|no\.?|num\.?|numero)\s*\d+|col\.?\s+[a-z\s]{4,25},?\s*(#|num\.?)\s*\d+|avenida\s+[a-z0-9\s]{3,25}\s*#\s*\d+)\b/i,
  },
];

const PREMIUM_TECH_REGEX = /\b(iphone\s*(13|14|15|16|17)|macbook\s*(pro|air)|playstation\s*5|ps5|xbox\s*series\s*x|ipad\s*pro|rtx\s*(4070|4080|4090|5080|5090)|samsung\s*s2[345]\s*ultra)\b/i;
const ACCESSORY_OR_BROKEN_REGEX = /\b(funda|case|carcasa|mica|cable|cargador|caja vacia|solo caja|refaccion|para piezas|descompuesto|estrellado|roto|pantalla rota|control|juego|disco|renta|reparacion)\b/i;

export function evaluateListingForFraud(input: ListingScanInput): FraudEvaluation {
  const flags: FraudFlag[] = [];
  const rawCombined = `${input.title || ''} ${input.description || ''} ${input.brand || ''}`.trim();
  const normalized = normalizeText(rawCombined);
  const price = Number(input.price) || 0;
  const type = input.listing_type || 'item';

  // 1. Artículos o servicios estrictamente prohibidos
  for (const rule of PROHIBITED_RULES) {
    if (rule.regex.test(normalized)) {
      flags.push({
        code: rule.code,
        severity: 'high',
        policy: rule.policy,
        message: rule.message,
        points: rule.points,
      });
    }
  }

  // 2. Señales de fraude financiero, anticipos o phishing
  for (const rule of SCAM_RULES) {
    if (rule.regex.test(normalized)) {
      flags.push({
        code: rule.code,
        severity: rule.severity,
        policy: rule.policy,
        message: rule.message,
        points: rule.points,
      });
    }
  }

  // 3. Evasión del chat cifrado o exposición de domicilio exacto
  for (const rule of OFF_PLATFORM_RULES) {
    if (rule.regex.test(normalized)) {
      flags.push({
        code: rule.code,
        severity: rule.severity,
        policy: rule.policy,
        message: rule.message,
        points: rule.points,
      });
    }
  }

  // 4. Precios irreales / gancho ("demasiado bueno para ser verdad")
  if (!input.is_free) {
    if (type === 'vehicle' && price > 0 && price < 12000 && !ACCESSORY_OR_BROKEN_REGEX.test(normalized)) {
      flags.push({
        code: 'UNREALISTIC_VEHICLE_PRICE',
        severity: 'medium',
        policy: 'Precios transparentes',
        message: `El precio de $${price.toLocaleString('es-MX')} MXN es inusualmente bajo para un vehículo. Verifica que sea el precio real y no un enganche o precio gancho.`,
        points: 45,
      });
    } else if (type === 'property' && price > 0 && price < 800) {
      flags.push({
        code: 'UNREALISTIC_PROPERTY_PRICE',
        severity: 'medium',
        policy: 'Precios transparentes',
        message: `El precio de $${price.toLocaleString('es-MX')} MXN es inusualmente bajo para una propiedad. Ingresa el monto real de venta o renta.`,
        points: 45,
      });
    } else if (
      type === 'item' &&
      price > 0 &&
      price < 1800 &&
      PREMIUM_TECH_REGEX.test(normalized) &&
      !ACCESSORY_OR_BROKEN_REGEX.test(normalized)
    ) {
      flags.push({
        code: 'UNREALISTIC_PREMIUM_PRICE',
        severity: 'medium',
        policy: 'Precios transparentes (posible artículo gancho)',
        message: `El precio de $${price.toLocaleString('es-MX')} MXN es sospechosamente bajo para este equipo de gama alta. Si es un accesorio o equipo para piezas, indícalo en el título.`,
        points: 40,
      });
    } else if (price === 1 || price === 123 || price === 1234 || price === 9999999) {
      flags.push({
        code: 'PLACEHOLDER_PRICE',
        severity: 'medium',
        policy: 'Precios transparentes',
        message: 'Evita usar precios de relleno ($1, $123, $1,234). Indica el precio real del artículo o servicio.',
        points: 35,
      });
    }
  }

  // 5. Calidad anti-spam: exceso de mayúsculas o signos repetidos
  const letters = (input.title || '').replace(/[^a-zA-ZÁÉÍÓÚÑáéíóúñ]/g, '');
  const upper = (input.title || '').replace(/[^A-ZÁÉÍÓÚÑ]/g, '');
  if (letters.length >= 10 && upper.length / letters.length > 0.85) {
    flags.push({
      code: 'SPAM_CAPS',
      severity: 'low',
      policy: 'Calidad del anuncio',
      message: 'Evita escribir todo el título en MAYÚSCULAS; dificulta la lectura y suele marcarse como spam.',
      points: 12,
    });
  }

  if (/[!$?]{4,}/.test(rawCombined)) {
    flags.push({
      code: 'SPAM_PUNCTUATION',
      severity: 'low',
      policy: 'Calidad del anuncio',
      message: 'Evita signos repetitivos excesivos (ej. "!!!!", "$$$$") en el anuncio.',
      points: 10,
    });
  }

  // 6. Sin fotos en productos físicos (artículos, vehículos o propiedades)
  if (input.imageCount === 0 && type !== 'service' && type !== 'job') {
    flags.push({
      code: 'NO_PHOTOS',
      severity: 'low',
      policy: 'Transparencia visual',
      message: 'Agregar fotos reales del artículo aumenta la confianza y reduce alertas de posible fraude.',
      points: 15,
    });
  }

  // 7. Publicación duplicada reciente del mismo vendedor
  if ((input.duplicateRecentCount || 0) >= 2) {
    flags.push({
      code: 'DUPLICATE_SPAM',
      severity: 'medium',
      policy: 'Política anti-spam',
      message: 'Detectamos varias publicaciones idénticas recientes en tu cuenta. Evita duplicar el mismo anuncio.',
      points: 35,
    });
  }

  // 8. Reportes acumulados de la comunidad
  if ((input.reportsCount || 0) >= 2) {
    flags.push({
      code: 'COMMUNITY_REPORTS',
      severity: 'high',
      policy: 'Reportes de la comunidad',
      message: `Esta publicación recibió ${input.reportsCount} reportes de usuarios por posible fraude y requiere revisión.`,
      points: 50,
    });
  }

  const score = Math.min(
    100,
    flags.reduce((acc, f) => acc + f.points, 0)
  );

  let status: ModerationStatus = 'approved';
  let summary = 'Aprobada por PublicStore Guard. Cumple con nuestras políticas de seguridad y transparencia.';

  if (score >= 70 || flags.some((f) => f.code.startsWith('PROHIBITED_'))) {
    status = 'rejected';
    summary =
      'PublicStore Guard bloqueó esta publicación por infringir nuestras políticas antifraude o artículos prohibidos. No es visible para compradores.';
  } else if (score >= 30) {
    status = 'under_review';
    summary =
      'PublicStore Guard pausó esta publicación para revisión por posibles señales de fraude. Corrige los puntos señalados para volver a publicarla automáticamente.';
  } else if (flags.length > 0) {
    status = 'approved';
    summary = 'Aprobada por PublicStore Guard con recomendaciones menores para generar más confianza.';
  }

  return {
    status,
    score,
    flags,
    summary,
    checkedAt: new Date().toISOString(),
  };
}
