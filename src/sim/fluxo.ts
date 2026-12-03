/**
 * Módulo de cálculo de fluxo em barreiras e verificação ao vivo do Teorema de Green.
 *
 * - Fluxo sobre curva/segmento C:
 *     Φ = ∫_C (c · F) · n ds
 * - Teorema de Green (forma divergente no plano) para curva fechada simples ∂Ω:
 *     ∮_{∂Ω} (c · F) · n ds = ∬_Ω div(c · F) dA
 */

import { interpolarBilinear } from './campoVetorial';
import {
  Barreira,
  CELL_DX,
  CELL_DY,
  DOMAIN_HALF_H,
  DOMAIN_LX,
  GradeCampoVetorial,
  GRID_NX,
  GRID_NY,
  Ponto2D,
  ResultadoTeoremaGreen,
} from './types';

export interface PontoAmostraBarreira {
  x: number;
  y: number;
  /** Vetor normal unitário n = (nx, ny) */
  nx: number;
  ny: number;
  /** Elemento de comprimento ds associado a este ponto */
  ds: number;
}

/** Retorna os dois pontos extremos (p1, p2) de uma barreira linear */
export function obterExtremosLinha(b: Barreira): { p1: Ponto2D; p2: Ponto2D } {
  const half = b.comprimento * 0.5;
  const cos = Math.cos(b.angulo);
  const sin = Math.sin(b.angulo);
  return {
    p1: { x: b.cx - half * cos, y: b.cy - half * sin },
    p2: { x: b.cx + half * cos, y: b.cy + half * sin },
  };
}

/** Retorna os 4 vértices no sentido anti-horário de uma barreira retangular */
export function obterVerticesRetangulo(b: Barreira): [Ponto2D, Ponto2D, Ponto2D, Ponto2D] {
  const hw = b.largura * 0.5;
  const hh = b.altura * 0.5;
  const cos = Math.cos(b.angulo);
  const sin = Math.sin(b.angulo);

  const transformar = (lx: number, ly: number): Ponto2D => ({
    x: b.cx + lx * cos - ly * sin,
    y: b.cy + lx * sin + ly * cos,
  });

  // Ordem anti-horária (CCW) no plano cartesiano (x direita, y cima)
  return [
    transformar(-hw, -hh), // inferior esquerdo
    transformar(hw, -hh),  // inferior direito
    transformar(hw, hh),   // superior direito
    transformar(-hw, hh),  // superior esquerdo
  ];
}

/**
 * Amostra pontos médios (regra do ponto médio) ao longo de uma barreira,
 * retornando posição (x, y), normal unitária n = (nx, ny) e passo ds.
 *
 * Para curvas fechadas (círculo e retângulo), a normal n aponta SEMPRE para FORA
 * da região Ω, conforme a convenção padrão do Teorema de Green / Divergência.
 */
export function amostrarPontosBarreira(
  b: Barreira,
  passoAlvo: number = CELL_DX * 0.3
): PontoAmostraBarreira[] {
  const amostras: PontoAmostraBarreira[] = [];

  if (b.tipo === 'linha') {
    const nPontos = Math.max(24, Math.ceil(b.comprimento / passoAlvo));
    const ds = b.comprimento / nPontos;
    const cos = Math.cos(b.angulo);
    const sin = Math.sin(b.angulo);
    // Normal unitária perpendicular à tangente t = (cos, sin)
    // Rotação de -90°: n = (sin, -cos) -> para linha vertical (θ = π/2), n = (1, 0) aponta para +x
    const nx = sin;
    const ny = -cos;
    const startX = b.cx - 0.5 * b.comprimento * cos;
    const startY = b.cy - 0.5 * b.comprimento * sin;

    for (let k = 0; k < nPontos; k++) {
      const s = (k + 0.5) * ds;
      amostras.push({
        x: startX + s * cos,
        y: startY + s * sin,
        nx,
        ny,
        ds,
      });
    }
    return amostras;
  }

  if (b.tipo === 'circulo') {
    const perimetro = 2 * Math.PI * b.raio;
    const nPontos = Math.max(64, Math.ceil(perimetro / passoAlvo));
    const dTheta = (2 * Math.PI) / nPontos;
    const ds = b.raio * dTheta;

    for (let k = 0; k < nPontos; k++) {
      const theta = (k + 0.5) * dTheta;
      const nx = Math.cos(theta);
      const ny = Math.sin(theta);
      amostras.push({
        x: b.cx + b.raio * nx,
        y: b.cy + b.raio * ny,
        nx,
        ny,
        ds,
      });
    }
    return amostras;
  }

  // Retângulo (curva fechada orientada no sentido anti-horário)
  const verts = obterVerticesRetangulo(b);
  for (let e = 0; e < 4; e++) {
    const a = verts[e];
    const p = verts[(e + 1) % 4];
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const comp = Math.hypot(dx, dy);
    if (comp < 1e-6) continue;
    const nPontos = Math.max(16, Math.ceil(comp / passoAlvo));
    const ds = comp / nPontos;
    // Para percurso anti-horário, a normal externa é (ty, -tx)
    const tx = dx / comp;
    const ty = dy / comp;
    const nx = ty;
    const ny = -tx;

    for (let k = 0; k < nPontos; k++) {
      const frac = (k + 0.5) / nPontos;
      amostras.push({
        x: a.x + frac * dx,
        y: a.y + frac * dy,
        nx,
        ny,
        ds,
      });
    }
  }
  return amostras;
}

/**
 * Calcula o fluxo instantâneo de poluente através de uma barreira:
 *   Φ = ∫_C c(x,y) · (F(x,y) · n) ds
 *
 * Quando a barreira está configurada como bloqueante (`bloqueia = true`), as células
 * exatamente sobre a barreira ficam vedadas; nesse caso amostramos o lado a montante
 * (deslocamento de ~1 célula contra a corrente) para estimar o fluxo interceptado pela barreira.
 */
export function calcularFluxoBarreira(
  b: Barreira,
  concentracao: Float32Array,
  campo: GradeCampoVetorial
): number {
  const amostras = amostrarPontosBarreira(b);
  let fluxo = 0;
  const { nx, ny, vx, vy } = campo;

  for (let k = 0; k < amostras.length; k++) {
    const pt = amostras[k];
    if (pt.x < 0 || pt.x > DOMAIN_LX || pt.y < -DOMAIN_HALF_H || pt.y > DOMAIN_HALF_H) {
      continue;
    }

    const P = interpolarBilinear(vx, pt.x, pt.y, nx, ny);
    const Q = interpolarBilinear(vy, pt.x, pt.y, nx, ny);
    const fn = P * pt.nx + Q * pt.ny;

    let cVal: number;
    if (b.bloqueia) {
      // Para barreira sólida bloqueante, lê a concentração imediatamente a montante da face
      const sinal = fn >= 0 ? -1 : 1;
      const offset = CELL_DX * 1.15;
      const sx = Math.max(0.01, Math.min(DOMAIN_LX - 0.01, pt.x + sinal * pt.nx * offset));
      const sy = Math.max(
        -DOMAIN_HALF_H + 0.01,
        Math.min(DOMAIN_HALF_H - 0.01, pt.y + sinal * pt.ny * offset)
      );
      cVal = interpolarBilinear(concentracao, sx, sy, nx, ny);
    } else {
      cVal = interpolarBilinear(concentracao, pt.x, pt.y, nx, ny);
    }

    fluxo += cVal * fn * pt.ds;
  }

  return fluxo;
}

/** Verifica se o ponto físico (x, y) pertence ao interior da curva fechada */
export function pontoDentroCurvaFechada(b: Barreira, x: number, y: number): boolean {
  if (b.tipo === 'circulo') {
    const dx = x - b.cx;
    const dy = y - b.cy;
    return dx * dx + dy * dy <= b.raio * b.raio;
  }

  if (b.tipo === 'retangulo') {
    const dx = x - b.cx;
    const dy = y - b.cy;
    const cos = Math.cos(-b.angulo);
    const sin = Math.sin(-b.angulo);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    return Math.abs(lx) <= b.largura * 0.5 && Math.abs(ly) <= b.altura * 0.5;
  }

  return false;
}

/**
 * Calcula e compara os dois lados do Teorema de Green (forma divergente) para uma curva fechada:
 *
 *   Lado esquerdo (Integral de Linha):   Φ_linha = ∮_{∂Ω} (c·F)·n ds
 *   Lado direito  (Integral Dupla):      Φ_dupla = ∬_Ω div(c·F) dA
 *
 * Usa subdivisão adaptativa de sub-células (4x4) nas células que cruzam a fronteira ∂Ω
 * para minimizar o erro de serrilhamento geométrico e validar o teorema com alta precisão.
 */
export function calcularTeoremaDeGreen(
  b: Barreira,
  concentracao: Float32Array,
  campo: GradeCampoVetorial
): ResultadoTeoremaGreen | null {
  if (b.tipo === 'linha') {
    return null;
  }

  const { nx, ny, vx, vy } = campo;
  const total = nx * ny;

  // 1. Constrói o campo de fluxo vetorial G = (Gx, Gy) = (c·P, c·Q) na grade
  const gx = new Float32Array(total);
  const gy = new Float32Array(total);
  for (let idx = 0; idx < total; idx++) {
    const c = concentracao[idx];
    gx[idx] = c * vx[idx];
    gy[idx] = c * vy[idx];
  }

  // 2. Integral de linha ∮ (c·F)·n ds usando interpolação bilinear direta de G = c·F
  const amostras = amostrarPontosBarreira(b, CELL_DX * 0.25);
  let integralLinha = 0;
  for (let k = 0; k < amostras.length; k++) {
    const pt = amostras[k];
    if (pt.x < 0 || pt.x > DOMAIN_LX || pt.y < -DOMAIN_HALF_H || pt.y > DOMAIN_HALF_H) {
      continue;
    }
    const gxv = interpolarBilinear(gx, pt.x, pt.y, nx, ny);
    const gyv = interpolarBilinear(gy, pt.x, pt.y, nx, ny);
    integralLinha += (gxv * pt.nx + gyv * pt.ny) * pt.ds;
  }

  // 3. Calcula div(c·F) = ∂(cP)/∂x + ∂(cQ)/∂y em cada célula (diferenças centradas)
  const divG = new Float32Array(total);
  for (let j = 0; j < ny; j++) {
    const jUp = Math.max(0, j - 1);
    const jDn = Math.min(ny - 1, j + 1);
    const dySpan = (jDn - jUp) * CELL_DY;
    for (let i = 0; i < nx; i++) {
      const iL = Math.max(0, i - 1);
      const iR = Math.min(nx - 1, i + 1);
      const dxSpan = (iR - iL) * CELL_DX;

      const dGxdx = (gx[j * nx + iR] - gx[j * nx + iL]) / dxSpan;
      const dGydy = (gy[jUp * nx + i] - gy[jDn * nx + i]) / dySpan;
      divG[j * nx + i] = dGxdx + dGydy;
    }
  }

  // 4. Integral dupla ∬_Ω div(c·F) dA com caixa delimitadora e sub-amostragem nas bordas
  const margem =
    b.tipo === 'circulo'
      ? b.raio + CELL_DX * 2
      : Math.hypot(b.largura, b.altura) * 0.5 + CELL_DX * 2;

  const minI = Math.max(0, Math.floor((b.cx - margem) / CELL_DX));
  const maxI = Math.min(nx - 1, Math.ceil((b.cx + margem) / CELL_DX));
  const minJ = Math.max(0, Math.floor((DOMAIN_HALF_H - (b.cy + margem)) / CELL_DY));
  const maxJ = Math.min(ny - 1, Math.ceil((DOMAIN_HALF_H - (b.cy - margem)) / CELL_DY));

  const cellArea = CELL_DX * CELL_DY;
  const subN = 4;
  const subArea = cellArea / (subN * subN);
  const halfDx = CELL_DX * 0.5;
  const halfDy = CELL_DY * 0.5;

  let integralDupla = 0;

  for (let j = minJ; j <= maxJ; j++) {
    const yc = DOMAIN_HALF_H - (j + 0.5) * CELL_DY;
    for (let i = minI; i <= maxI; i++) {
      const xc = (i + 0.5) * CELL_DX;

      // Testa os 4 cantos da célula para saber se está totalmente dentro, fora ou na borda
      const inTL = pontoDentroCurvaFechada(b, xc - halfDx, yc + halfDy);
      const inTR = pontoDentroCurvaFechada(b, xc + halfDx, yc + halfDy);
      const inBL = pontoDentroCurvaFechada(b, xc - halfDx, yc - halfDy);
      const inBR = pontoDentroCurvaFechada(b, xc + halfDx, yc - halfDy);

      if (inTL && inTR && inBL && inBR) {
        integralDupla += divG[j * nx + i] * cellArea;
      } else if (inTL || inTR || inBL || inBR || pontoDentroCurvaFechada(b, xc, yc)) {
        // Célula na fronteira: integra em sub-células 4x4 com interpolação bilinear de divG
        for (let sj = 0; sj < subN; sj++) {
          const sy = yc + halfDy - ((sj + 0.5) / subN) * CELL_DY;
          for (let si = 0; si < subN; si++) {
            const sx = xc - halfDx + ((si + 0.5) / subN) * CELL_DX;
            if (pontoDentroCurvaFechada(b, sx, sy)) {
              integralDupla += interpolarBilinear(divG, sx, sy, nx, ny) * subArea;
            }
          }
        }
      }
    }
  }

  const escala = Math.max(Math.abs(integralLinha), Math.abs(integralDupla));
  const diferencaPercentual =
    escala < 1e-6 ? 0 : (Math.abs(integralLinha - integralDupla) / escala) * 100;

  return {
    barreiraId: b.id,
    barreiraNome: b.nome,
    integralLinha,
    integralDupla,
    diferencaPercentual,
    barreiraBloqueia: b.bloqueia,
  };
}

/**
 * Rasteriza todas as barreiras com `bloqueia = true` em uma máscara booleana (Uint8Array)
 * da grade 2D (1 = célula impermeável bloqueada pela barreira, 0 = fluida).
 */
export function construirMascaraBarreiras(
  barreiras: Barreira[],
  nx: number = GRID_NX,
  ny: number = GRID_NY
): Uint8Array {
  const mascara = new Uint8Array(nx * ny);

  for (let bIdx = 0; bIdx < barreiras.length; bIdx++) {
    const b = barreiras[bIdx];
    if (!b.bloqueia) continue;

    // Passo fino garante barreira contínua sem vazamento diagonal entre células
    const amostras = amostrarPontosBarreira(b, CELL_DX * 0.25);
    for (let k = 0; k < amostras.length; k++) {
      const pt = amostras[k];
      const i = Math.floor(pt.x / CELL_DX);
      const j = Math.floor((DOMAIN_HALF_H - pt.y) / CELL_DY);
      if (i >= 0 && i < nx && j >= 0 && j < ny) {
        mascara[j * nx + i] = 1;
      }
    }
  }

  return mascara;
}
