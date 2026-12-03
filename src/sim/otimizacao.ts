/**
 * Otimizador automático de posicionamento de barreira linear de contenção.
 *
 * Testa uma malha de posições candidatas (cx, cy) e múltiplos ângulos θ para uma
 * barreira de comprimento fixo L, maximizando o módulo do fluxo interceptado:
 *
 *   max_{(cx, cy, θ)} |∫_C c(x, y) · (F(x, y) · n(θ)) ds|
 *
 * Também gera um mapa de calor espacial com o melhor fluxo previsto em cada região
 * e uma explicação didática em português justificando a escolha.
 */

import { interpolarBilinear } from './campoVetorial';
import {
  DOMAIN_HALF_H,
  DOMAIN_LX,
  GradeCampoVetorial,
  Ponto2D,
  RecomendacaoBarreira,
} from './types';

/**
 * Avalia o módulo do fluxo previsto e o alinhamento perpendicular médio
 * para uma barreira linear candidata centrada em (cx, cy), ângulo `angulo` e comprimento `comprimento`.
 */
function avaliarCandidata(
  cx: number,
  cy: number,
  angulo: number,
  comprimento: number,
  concentracao: Float32Array,
  campo: GradeCampoVetorial,
  amostrasSegmento: number
): { fluxoAbs: number; alinhamentoMedio: number } {
  const { nx, ny, vx, vy } = campo;
  const cos = Math.cos(angulo);
  const sin = Math.sin(angulo);
  const nxVec = sin;
  const nyVec = -cos;
  const ds = comprimento / amostrasSegmento;
  const startX = cx - 0.5 * comprimento * cos;
  const startY = cy - 0.5 * comprimento * sin;

  let fluxo = 0;
  let pesoAlinhamento = 0;
  let somaAlinhamento = 0;

  for (let k = 0; k < amostrasSegmento; k++) {
    const s = (k + 0.5) * ds;
    const x = startX + s * cos;
    const y = startY + s * sin;

    if (
      x <= 0.15 ||
      x >= DOMAIN_LX - 0.15 ||
      y <= -DOMAIN_HALF_H + 0.15 ||
      y >= DOMAIN_HALF_H - 0.15
    ) {
      continue;
    }

    const cVal = interpolarBilinear(concentracao, x, y, nx, ny);
    const P = interpolarBilinear(vx, x, y, nx, ny);
    const Q = interpolarBilinear(vy, x, y, nx, ny);
    const fn = P * nxVec + Q * nyVec;

    fluxo += cVal * fn * ds;

    const magF = Math.hypot(P, Q);
    if (cVal > 1e-4 && magF > 1e-4) {
      const cosAlinh = Math.abs(fn) / magF;
      somaAlinhamento += cosAlinh * cVal * magF;
      pesoAlinhamento += cVal * magF;
    }
  }

  return {
    fluxoAbs: Math.abs(fluxo),
    alinhamentoMedio: pesoAlinhamento > 1e-8 ? somaAlinhamento / pesoAlinhamento : 0,
  };
}

/** Calcula a distância mínima entre um ponto P e o segmento linear centrado em (cx, cy) */
function distanciaPontoSegmento(
  px: number,
  py: number,
  cx: number,
  cy: number,
  angulo: number,
  comprimento: number
): number {
  const half = comprimento * 0.5;
  const cos = Math.cos(angulo);
  const sin = Math.sin(angulo);
  const ax = cx - half * cos;
  const ay = cy - half * sin;
  const bx = cx + half * cos;
  const by = cy + half * sin;
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  if (len2 < 1e-8) return Math.hypot(px - cx, py - cy);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / len2));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

/**
 * Executa busca espacial e angular para encontrar a melhor posição de uma barreira linear.
 * Evita sobrepor diretamente o ponto de emissão da fonte e prioriza cortes perpendiculares
 * à correnteza onde o produto escalar F·n e a concentração são máximos.
 */
export function sugerirMelhorBarreira(
  concentracao: Float32Array,
  campo: GradeCampoVetorial,
  comprimento: number,
  fonte?: Ponto2D
): RecomendacaoBarreira {
  const mapaNx = 26;
  const mapaNy = 16;
  const numAngulos = 12; // 0° até 165° em passos de 15°
  const amostrasSegmento = 16;

  const mapaCalor = new Float32Array(mapaNx * mapaNy);

  let melhorScore = -1;
  let melhorFluxo = 0;
  let melhorCx = DOMAIN_LX * 0.5;
  let melhorCy = 0;
  let melhorAngulo = Math.PI / 2;
  let maxFluxoMapa = 0;

  const stepX = DOMAIN_LX / mapaNx;
  const stepY = (2 * DOMAIN_HALF_H) / mapaNy;
  const distanciaMinFonte = 1.15;

  for (let j = 0; j < mapaNy; j++) {
    const cy = DOMAIN_HALF_H - (j + 0.5) * stepY;
    for (let i = 0; i < mapaNx; i++) {
      const cx = (i + 0.5) * stepX;

      let melhorFluxoLocal = 0;

      for (let a = 0; a < numAngulos; a++) {
        const angulo = (a * Math.PI) / numAngulos;
        const { fluxoAbs, alinhamentoMedio } = avaliarCandidata(
          cx,
          cy,
          angulo,
          comprimento,
          concentracao,
          campo,
          amostrasSegmento
        );

        if (fluxoAbs > melhorFluxoLocal) {
          melhorFluxoLocal = fluxoAbs;
        }

        // Exclui candidatas coladas no bocal da fonte para posicionar a barreira a jusante
        if (
          fonte &&
          distanciaPontoSegmento(fonte.x, fonte.y, cx, cy, angulo, comprimento) < distanciaMinFonte
        ) {
          continue;
        }

        // Critério físico: maximiza o fluxo interceptado e desempata pela perpendicularidade (F·n máximo)
        const score = fluxoAbs * (0.78 + 0.22 * alinhamentoMedio);
        if (score > melhorScore) {
          melhorScore = score;
          melhorFluxo = fluxoAbs;
          melhorCx = cx;
          melhorCy = cy;
          melhorAngulo = angulo;
        }
      }

      mapaCalor[j * mapaNx + i] = melhorFluxoLocal;
      if (melhorFluxoLocal > maxFluxoMapa) {
        maxFluxoMapa = melhorFluxoLocal;
      }
    }
  }

  // Refinamento fino em torno da melhor posição encontrada
  const refineDx = stepX * 0.35;
  const refineDy = stepY * 0.35;
  const refineDa = Math.PI / 36;
  const baseCx = melhorCx;
  const baseCy = melhorCy;
  const baseAng = melhorAngulo;

  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let da = -2; da <= 2; da++) {
        const cx = Math.max(0.5, Math.min(DOMAIN_LX - 0.5, baseCx + dx * refineDx));
        const cy = Math.max(
          -DOMAIN_HALF_H + 0.5,
          Math.min(DOMAIN_HALF_H - 0.5, baseCy + dy * refineDy)
        );
        const ang = baseAng + da * refineDa;

        if (
          fonte &&
          distanciaPontoSegmento(fonte.x, fonte.y, cx, cy, ang, comprimento) < distanciaMinFonte
        ) {
          continue;
        }

        const { fluxoAbs, alinhamentoMedio } = avaliarCandidata(
          cx,
          cy,
          ang,
          comprimento,
          concentracao,
          campo,
          20
        );
        const score = fluxoAbs * (0.78 + 0.22 * alinhamentoMedio);
        if (score > melhorScore) {
          melhorScore = score;
          melhorFluxo = fluxoAbs;
          melhorCx = cx;
          melhorCy = cy;
          melhorAngulo = ang;
        }
      }
    }
  }

  // Gera explicação física e matemática baseada no alinhamento entre normal n e campo local F
  const P = interpolarBilinear(campo.vx, melhorCx, melhorCy, campo.nx, campo.ny);
  const Q = interpolarBilinear(campo.vy, melhorCx, melhorCy, campo.nx, campo.ny);
  const magF = Math.hypot(P, Q);
  const normalX = Math.sin(melhorAngulo);
  const normalY = -Math.cos(melhorAngulo);

  let explicacao: string;
  if (melhorFluxo < 1e-4) {
    explicacao =
      'Ainda há pouco poluente disperso no domínio. Deixe a simulação avançar alguns segundos para localizar a faixa de maior fluxo.';
  } else {
    const cosAlinhamento =
      magF > 1e-6 ? Math.min(1, Math.abs(P * normalX + Q * normalY) / magF) : 1;
    const anguloComCorrenteGraus = Math.round((Math.asin(cosAlinhamento) * 180) / Math.PI);

    if (anguloComCorrenteGraus >= 75) {
      explicacao = `Posicionada quase perpendicular à correnteza (${anguloComCorrenteGraus}°), onde a mancha está mais concentrada e o produto escalar F·n é máximo.`;
    } else {
      explicacao = `Orientada a ${anguloComCorrenteGraus}° da correnteza local para capturar simultaneamente a faixa de alta concentração e alta velocidade do escoamento.`;
    }
  }

  return {
    cx: melhorCx,
    cy: melhorCy,
    angulo: melhorAngulo,
    comprimento,
    fluxoPrevisto: Math.max(0, melhorFluxo),
    explicacao,
    mapaCalor,
    mapaNx,
    mapaNy,
    maxFluxoMapa,
  };
}
