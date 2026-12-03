/**
 * Solver numérico 2D para a Equação de Advecção-Difusão:
 *
 *   ∂c/∂t + div(c · F) = D · ∇²c + S(x, y)
 *
 * Método numérico:
 * - Advecção conservativa em volumes finitos com esquema Upwind (estável, sem oscilações espúrias).
 * - Difusão por diferenças finitas explícitas (estêncil de 5 pontos).
 * - Escolha automática do passo de tempo dt respeitando a condição CFL (advecção + difusão).
 * - Condições de contorno: saída livre (outflow) nas 4 bordas com contabilização exata de massa.
 * - Suporte a barreiras físicas impermeáveis (fluxo nulo através de células bloqueadas).
 * - Modo 3D simplificado com perfil vertical em camadas z e integral tripla da massa.
 */

import {
  CELL_DX,
  CELL_DY,
  DOMAIN_HALF_H,
  GradeCampoVetorial,
  GRID_NX,
  GRID_NY,
  Ponto2D,
} from './types';

export interface EstadoSolver {
  nx: number;
  ny: number;
  /** Grade principal de concentração c(x, y, t) */
  concentracao: Float32Array;
  /** Buffer auxiliar para atualização explícita sem alocações por frame */
  bufferProximo: Float32Array;
  /** Tempo físico total simulado (s) */
  tempo: number;
  /** Último passo dt utilizado (s) */
  dtAtual: number;
  /** Massa acumulada injetada pela fonte */
  massaInjetada: number;
  /** Massa acumulada que saiu pelas 4 bordas do domínio (outflow) */
  massaSaidaBordas: number;
  /** Massa interceptada/retida por barreiras impermeáveis */
  massaRetidaBarreiras: number;
}

/** Cria um novo estado limpo do solver na grade 160x100 */
export function criarEstadoSolver(nx: number = GRID_NX, ny: number = GRID_NY): EstadoSolver {
  const total = nx * ny;
  return {
    nx,
    ny,
    concentracao: new Float32Array(total),
    bufferProximo: new Float32Array(total),
    tempo: 0,
    dtAtual: 0.01,
    massaInjetada: 0,
    massaSaidaBordas: 0,
    massaRetidaBarreiras: 0,
  };
}

/** Reinicia os campos e acumuladores de massa sem realocar buffers */
export function reiniciarEstadoSolver(estado: EstadoSolver): void {
  estado.concentracao.fill(0);
  estado.bufferProximo.fill(0);
  estado.tempo = 0;
  estado.massaInjetada = 0;
  estado.massaSaidaBordas = 0;
  estado.massaRetidaBarreiras = 0;
}

/**
 * Calcula automaticamente o passo de tempo dt máximo estável pela condição de Courant-Friedrichs-Lewy (CFL):
 *
 *   (|P|_max / dx + |Q|_max / dy + 4·D / dx²) · dt <= C_segurança
 *
 * Garantimos C_segurança = 0,72 (< 1) para estabilidade rigorosa tanto na advecção
 * upwind 2D quanto na difusão explícita de 5 pontos.
 */
export function calcularDtEstavel(
  velocidadeMaxima: number,
  difusaoD: number,
  dx: number = CELL_DX,
  dy: number = CELL_DY
): number {
  const taxaAdveccao = velocidadeMaxima / dx + velocidadeMaxima / dy;
  const taxaDifusao = 2 * difusaoD * (1 / (dx * dx) + 1 / (dy * dy));
  const taxaTotal = taxaAdveccao + taxaDifusao;

  if (taxaTotal < 1e-8) {
    return 0.05;
  }

  const dtCfl = 0.72 / taxaTotal;
  return Math.max(0.0002, Math.min(0.05, dtCfl));
}

export interface OpcoesPassoSolver {
  campo: GradeCampoVetorial;
  difusaoD: number;
  fonte: Ponto2D;
  taxaVazamento: number;
  mascaraBloqueio: Uint8Array;
  /** Passo dt opcional; se omitido, calcula automaticamente via CFL */
  dtForcado?: number;
}

/**
 * Executa um único passo explícito da EDP de advecção-difusão:
 *   c^{n+1}_{i,j} = c^n_{i,j} - dt · [div_upwind(c·F)] + dt · D · [∇²c] + dt · S_{i,j}
 *
 * Retorna o dt efetivamente avançado.
 */
export function executarPassoSolver(
  estado: EstadoSolver,
  opcoes: OpcoesPassoSolver
): number {
  const { nx, ny, concentracao: c, bufferProximo: cNext } = estado;
  const { campo, difusaoD, fonte, taxaVazamento, mascaraBloqueio } = opcoes;
  const { vx, vy, velocidadeMaxima } = campo;

  const dt =
    opcoes.dtForcado !== undefined
      ? opcoes.dtForcado
      : calcularDtEstavel(velocidadeMaxima, difusaoD, CELL_DX, CELL_DY);

  const invDx = 1 / CELL_DX;
  const invDy = 1 / CELL_DY;
  const cellArea = CELL_DX * CELL_DY;
  const dtSobreDx = dt * invDx;
  const dtSobreDy = dt * invDy;
  const difCoefX = (difusaoD * dt) / (CELL_DX * CELL_DX);
  const difCoefY = (difusaoD * dt) / (CELL_DY * CELL_DY);

  let saidaPasso = 0;
  let retidaPasso = 0;

  // Copia estado atual como base antes de acumular fluxos nas faces
  cNext.set(c);

  // ---------------------------------------------------------------------------
  // 1. Fluxos horizontais nas faces internas (entre (i, j) e (i+1, j))
  // ---------------------------------------------------------------------------
  for (let j = 0; j < ny; j++) {
    const row = j * nx;
    for (let i = 0; i < nx - 1; i++) {
      const idxL = row + i;
      const idxR = idxL + 1;

      const uFace = 0.5 * (vx[idxL] + vx[idxR]);
      const cL = c[idxL];
      const cR = c[idxR];

      // Fluxo upwind: escolhe a concentração da célula a montante
      const fluxoAdv = uFace >= 0 ? uFace * cL : uFace * cR;

      if (mascaraBloqueio[idxL] || mascaraBloqueio[idxR]) {
        // Barreira bloqueia passagem: fluxo físico nulo na face, registra massa retida
        if (mascaraBloqueio[idxL] !== mascaraBloqueio[idxR]) {
          // Fluxo tentando entrar na célula bloqueada vindo da célula livre
          const tentandoEntrar =
            (mascaraBloqueio[idxR] && uFace > 0) || (mascaraBloqueio[idxL] && uFace < 0);
          if (tentandoEntrar) {
            retidaPasso += Math.abs(fluxoAdv) * CELL_DY * dt;
          }
        }
        continue;
      }

      // Fluxo difusivo: -D * (cR - cL) / dx
      const deltaAdv = fluxoAdv * dtSobreDx;
      const deltaDif = difCoefX * (cR - cL);

      cNext[idxL] += -deltaAdv + deltaDif;
      cNext[idxR] += deltaAdv - deltaDif;
    }

    // Condições de contorno (outflow) nas bordas esquerda (i = 0) e direita (i = nx - 1)
    const idxEsq = row;
    if (!mascaraBloqueio[idxEsq] && vx[idxEsq] < 0) {
      const fluxoOut = -vx[idxEsq] * c[idxEsq];
      const perda = Math.min(cNext[idxEsq], fluxoOut * dtSobreDx);
      cNext[idxEsq] -= perda;
      saidaPasso += perda * cellArea;
    }

    const idxDir = row + nx - 1;
    if (!mascaraBloqueio[idxDir] && vx[idxDir] > 0) {
      const fluxoOut = vx[idxDir] * c[idxDir];
      const perda = Math.min(cNext[idxDir], fluxoOut * dtSobreDx);
      cNext[idxDir] -= perda;
      saidaPasso += perda * cellArea;
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Fluxos verticais nas faces internas (entre (i, j) [acima, y maior] e (i, j+1) [abaixo, y menor])
  //    Como vy > 0 aponta para cima (y crescente, j decrescente), o fluxo de baixo para cima é vy.
  // ---------------------------------------------------------------------------
  for (let j = 0; j < ny - 1; j++) {
    const rowTop = j * nx;
    const rowBot = (j + 1) * nx;

    for (let i = 0; i < nx; i++) {
      const idxTop = rowTop + i; // y maior
      const idxBot = rowBot + i; // y menor

      const vFace = 0.5 * (vy[idxTop] + vy[idxBot]);
      const cTop = c[idxTop];
      const cBot = c[idxBot];

      // Fluxo para cima (+y): se vFace >= 0 vem de idxBot para idxTop; se vFace < 0 vem de idxTop para idxBot
      const fluxoAdv = vFace >= 0 ? vFace * cBot : vFace * cTop;

      if (mascaraBloqueio[idxTop] || mascaraBloqueio[idxBot]) {
        if (mascaraBloqueio[idxTop] !== mascaraBloqueio[idxBot]) {
          const tentandoEntrar =
            (mascaraBloqueio[idxTop] && vFace > 0) || (mascaraBloqueio[idxBot] && vFace < 0);
          if (tentandoEntrar) {
            retidaPasso += Math.abs(fluxoAdv) * CELL_DX * dt;
          }
        }
        continue;
      }

      const deltaAdv = fluxoAdv * dtSobreDy;
      const deltaDif = difCoefY * (cTop - cBot);

      cNext[idxBot] += -deltaAdv + deltaDif;
      cNext[idxTop] += deltaAdv - deltaDif;
    }
  }

  // Condições de contorno (outflow) nas bordas superior (j = 0, +y) e inferior (j = ny - 1, -y)
  const rowUltima = (ny - 1) * nx;
  for (let i = 0; i < nx; i++) {
    const idxTopo = i;
    if (!mascaraBloqueio[idxTopo] && vy[idxTopo] > 0) {
      const fluxoOut = vy[idxTopo] * c[idxTopo];
      const perda = Math.min(cNext[idxTopo], fluxoOut * dtSobreDy);
      cNext[idxTopo] -= perda;
      saidaPasso += perda * cellArea;
    }

    const idxBase = rowUltima + i;
    if (!mascaraBloqueio[idxBase] && vy[idxBase] < 0) {
      const fluxoOut = -vy[idxBase] * c[idxBase];
      const perda = Math.min(cNext[idxBase], fluxoOut * dtSobreDy);
      cNext[idxBase] -= perda;
      saidaPasso += perda * cellArea;
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Injeção da fonte pontual suavizada (kernel Gaussiano normalizado)
  //    Garante ∬ S(x,y) dA = taxaVazamento exata e derivadas suaves.
  // ---------------------------------------------------------------------------
  if (taxaVazamento > 0) {
    const giCentro = Math.floor(fonte.x / CELL_DX);
    const gjCentro = Math.floor((DOMAIN_HALF_H - fonte.y) / CELL_DY);
    const raioCelulas = 3;
    const sigma = CELL_DX * 1.45;
    const doisSigma2 = 2 * sigma * sigma;

    let somaPesos = 0;
    const indices: number[] = [];
    const pesos: number[] = [];

    for (let dj = -raioCelulas; dj <= raioCelulas; dj++) {
      const j = gjCentro + dj;
      if (j < 0 || j >= ny) continue;
      const cy = DOMAIN_HALF_H - (j + 0.5) * CELL_DY;

      for (let di = -raioCelulas; di <= raioCelulas; di++) {
        const i = giCentro + di;
        if (i < 0 || i >= nx) continue;
        const idx = j * nx + i;
        if (mascaraBloqueio[idx]) continue;

        const cx = (i + 0.5) * CELL_DX;
        const dist2 = (cx - fonte.x) * (cx - fonte.x) + (cy - fonte.y) * (cy - fonte.y);
        const w = Math.exp(-dist2 / doisSigma2);
        indices.push(idx);
        pesos.push(w);
        somaPesos += w;
      }
    }

    if (somaPesos > 0) {
      const massaPasso = taxaVazamento * dt;
      const fator = massaPasso / (somaPesos * cellArea);
      for (let k = 0; k < indices.length; k++) {
        cNext[indices[k]] += pesos[k] * fator;
      }
      estado.massaInjetada += massaPasso;
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Garante concentração não-negativa e zera células bloqueadas
  // ---------------------------------------------------------------------------
  for (let idx = 0; idx < cNext.length; idx++) {
    if (mascaraBloqueio[idx] || cNext[idx] < 0) {
      cNext[idx] = 0;
    }
  }

  // Troca de ponteiros (zero alocações de memória)
  estado.concentracao = cNext;
  estado.bufferProximo = c;
  estado.tempo += dt;
  estado.dtAtual = dt;
  estado.massaSaidaBordas += saidaPasso;
  estado.massaRetidaBarreiras += retidaPasso;

  return dt;
}

/**
 * Calcula a massa total 2D na grade via integral dupla numérica:
 *   M_2D = ∬_D c(x, y) dA ≈ ∑_{i,j} c_{i,j} · dx · dy
 */
export function calcularMassaTotal2D(
  concentracao: Float32Array
): { massaTotal: number; concentracaoMaxima: number } {
  let soma = 0;
  let maxC = 0;
  for (let i = 0; i < concentracao.length; i++) {
    const v = concentracao[i];
    soma += v;
    if (v > maxC) maxC = v;
  }
  return {
    massaTotal: soma * CELL_DX * CELL_DY,
    concentracaoMaxima: maxC,
  };
}

/**
 * Perfil vertical simplificado φ(z) para o Modo 3D:
 * Modela a atenuação da mancha com a profundidade/altura z (z = 0 na superfície)
 * em função da difusão vertical D_z e do tempo decorrido t.
 */
export function fatorPerfilVertical3D(
  camadaZ: number,
  espessuraDz: number,
  difusaoD: number,
  tempo: number
): number {
  if (camadaZ <= 0) return 1.0;
  const z = camadaZ * espessuraDz;
  // Comprimento característico de penetração vertical cresce com sqrt(2·D·t)
  const sigmaZ = Math.max(0.85, Math.sqrt(0.75 + 2.5 * Math.max(0.02, difusaoD) * Math.min(tempo, 40)));
  return Math.exp(-(z * z) / (2 * sigmaZ * sigmaZ));
}

/**
 * Calcula a massa total no volume 3D via integral tripla somando as camadas z:
 *   M_3D = ∭_V c(x, y, z) dx dy dz ≈ ∑_{k=0}^{Nz-1} [∬ c(x, y, z_k) dA] · Δz
 */
export function calcularMassaIntegralTripla3D(
  massaSuperficie2D: number,
  totalCamadasZ: number,
  camadaSelecionada: number,
  espessuraDz: number,
  difusaoD: number,
  tempo: number
): {
  massaTotal3D: number;
  massaCamadaAtual: number;
  fatorCamadaAtual: number;
} {
  let massaTotal3D = 0;
  let fatorCamadaAtual = 1;

  for (let k = 0; k < totalCamadasZ; k++) {
    const fator = fatorPerfilVertical3D(k, espessuraDz, difusaoD, tempo);
    massaTotal3D += massaSuperficie2D * fator * espessuraDz;
    if (k === camadaSelecionada) {
      fatorCamadaAtual = fator;
    }
  }

  return {
    massaTotal3D,
    massaCamadaAtual: massaSuperficie2D * fatorCamadaAtual,
    fatorCamadaAtual,
  };
}
