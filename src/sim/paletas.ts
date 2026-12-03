/**
 * Tabelas de consulta (LUTs) pré-calculadas para renderização rápida via ImageData.
 * Evita cálculos de cor por pixel dentro do loop requestAnimationFrame.
 */

import { PaletaCores } from './types';

interface StopCor {
  t: number;
  r: number;
  g: number;
  b: number;
}

const STOPS_TERMICA: StopCor[] = [
  { t: 0.0, r: 9, g: 13, b: 20 },      // Fundo oceano/rio escuro (#090D14)
  { t: 0.12, r: 13, g: 46, b: 68 },    // Azul petróleo profundo
  { t: 0.30, r: 14, g: 116, b: 144 },  // Ciano denso
  { t: 0.52, r: 217, g: 119, b: 6 },   // Âmbar saturado
  { t: 0.76, r: 239, g: 68, b: 68 },   // Vermelho alerta
  { t: 1.0, r: 254, g: 240, b: 138 },  // Pico incandescente
];

const STOPS_VERDE_VERMELHO: StopCor[] = [
  { t: 0.0, r: 9, g: 13, b: 20 },      // Fundo escuro (#090D14)
  { t: 0.14, r: 16, g: 85, b: 68 },    // Verde escuro
  { t: 0.35, r: 34, g: 197, b: 94 },   // Verde vivo
  { t: 0.58, r: 234, g: 179, b: 8 },   // Amarelo
  { t: 0.80, r: 249, g: 115, b: 22 },  // Laranja
  { t: 1.0, r: 220, g: 38, b: 38 },    // Vermelho intenso
];

function construirLut(stops: StopCor[]): Uint8Array {
  const lut = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (t >= stops[k].t && t <= stops[k + 1].t) {
        s0 = stops[k];
        s1 = stops[k + 1];
        break;
      }
    }
    const span = Math.max(1e-6, s1.t - s0.t);
    const local = (t - s0.t) / span;
    lut[i * 3] = Math.round(s0.r + (s1.r - s0.r) * local);
    lut[i * 3 + 1] = Math.round(s0.g + (s1.g - s0.g) * local);
    lut[i * 3 + 2] = Math.round(s0.b + (s1.b - s0.b) * local);
  }
  return lut;
}

export const LUT_PALETAS: Record<PaletaCores, Uint8Array> = {
  termica: construirLut(STOPS_TERMICA),
  verde_vermelho: construirLut(STOPS_VERDE_VERMELHO),
};

/** Gradiente CSS equivalente para exibir a legenda da paleta de cores */
export function obterGradienteCssPaleta(paleta: PaletaCores): string {
  if (paleta === 'verde_vermelho') {
    return 'linear-gradient(to right, #090D14 0%, #105544 15%, #22C55E 35%, #EAB308 58%, #F97316 80%, #DC2626 100%)';
  }
  return 'linear-gradient(to right, #090D14 0%, #0D2E44 14%, #0E7490 32%, #D97706 54%, #EF4444 78%, #FEF08A 100%)';
}

/**
 * Converte a intensidade normalizada do fluxo em uma barreira (0..1)
 * em uma cor de alta legibilidade (ciano frio -> âmbar -> vermelho intenso).
 */
export function corFluxoBarreira(intensidade01: number): string {
  const t = Math.max(0, Math.min(1, intensidade01));
  if (t < 0.5) {
    const k = t * 2;
    const r = Math.round(56 + (245 - 56) * k);
    const g = Math.round(189 + (158 - 189) * k);
    const b = Math.round(248 + (11 - 248) * k);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const k = (t - 0.5) * 2;
  const r = Math.round(245 + (239 - 245) * k);
  const g = Math.round(158 + (68 - 158) * k);
  const b = Math.round(11 + (68 - 11) * k);
  return `rgb(${r}, ${g}, ${b})`;
}
