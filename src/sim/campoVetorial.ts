/**
 * Módulo de campos vetoriais F(x, y) = P(x, y) i + Q(x, y) j.
 * Implementa os 5 cenários físicos, avaliação analítica pontual,
 * cálculo do divergente por diferenças finitas centradas e interpolação bilinear.
 */

import {
  CELL_DX,
  CELL_DY,
  CenarioId,
  DOMAIN_HALF_H,
  DOMAIN_LX,
  GradeCampoVetorial,
  GRID_NX,
  GRID_NY,
  Ponto2D,
} from './types';

export interface DefinicaoCenario {
  id: CenarioId;
  nome: string;
  nomeCurto: string;
  tipoPoluente: string;
  formulaLatex: string;
  descricaoSimples: string;
  fontePadrao: Ponto2D;
  /** Posição sugerida para a barreira inicial ao selecionar este cenário */
  barreiraPadrao: {
    cx: number;
    cy: number;
    comprimento: number;
    angulo: number;
  };
}

export const CENARIOS: Record<CenarioId, DefinicaoCenario> = {
  rio_parabolico: {
    id: 'rio_parabolico',
    nome: 'Rio com perfil parabólico',
    nomeCurto: 'Rio parabólico',
    tipoPoluente: 'Vazamento de óleo em rio',
    formulaLatex:
      '\\mathbf{F}(x,y) = \\left(v\\left(1 - \\left(\\frac{y}{h}\\right)^2\\right),\\; 0\\right)',
    descricaoSimples:
      'Escoamento laminar de Poiseuille: a correnteza é máxima no centro do canal (y = 0) e se anula nas margens (y = ±h) pelo atrito.',
    fontePadrao: { x: 2.8, y: 0.3 },
    barreiraPadrao: { cx: 8.6, cy: 0.2, comprimento: 4.0, angulo: Math.PI / 2 },
  },
  rio_reto: {
    id: 'rio_reto',
    nome: 'Rio reto (velocidade constante)',
    nomeCurto: 'Rio reto',
    tipoPoluente: 'Vazamento de óleo em canal uniforme',
    formulaLatex: '\\mathbf{F}(x,y) = (v,\\; 0)',
    descricaoSimples:
      'Correnteza uniforme da esquerda para a direita. Divergente identicamente nulo: a mancha só se espalha por difusão.',
    fontePadrao: { x: 2.8, y: 0.0 },
    barreiraPadrao: { cx: 8.5, cy: 0.0, comprimento: 3.8, angulo: Math.PI / 2 },
  },
  rio_meandro: {
    id: 'rio_meandro',
    nome: 'Rio com curva (meandro)',
    nomeCurto: 'Meandro',
    tipoPoluente: 'Vazamento de óleo em rio sinuoso',
    formulaLatex:
      '\\mathbf{F}(x,y) = v\\,p(\\eta)\\,\\frac{(1,\\; A k\\cos(kx))}{\\sqrt{1 + (A k\\cos(kx))^2}},\\; \\eta = y - A\\sin(kx)',
    descricaoSimples:
      'Leito sinuoso suave: o vetor velocidade acompanha a curva do canal, criando zonas locais de compressão (div < 0) e expansão (div > 0).',
    fontePadrao: { x: 2.4, y: 1.5 },
    barreiraPadrao: { cx: 8.2, cy: -1.4, comprimento: 3.6, angulo: Math.PI / 2 + 0.35 },
  },
  vortice: {
    id: 'vortice',
    nome: 'Vento girando (vórtice)',
    nomeCurto: 'Vórtice',
    tipoPoluente: 'Fumaça de queimada em ciclone',
    formulaLatex:
      '\\mathbf{F}(x,y) = v\\,\\frac{(-(y-y_0),\\; x-x_0)}{\\sqrt{(x-x_0)^2 + (y-y_0)^2 + r_0^2}}',
    descricaoSimples:
      'Campo rotacional normalizado em torno do centro. A fumaça gira em espiral com divergente nulo, mas rotacional elevado.',
    fontePadrao: { x: 5.0, y: 0.0 },
    barreiraPadrao: { cx: 8.0, cy: 2.8, comprimento: 3.2, angulo: Math.PI / 2 },
  },
  fonte_radial: {
    id: 'fonte_radial',
    nome: 'Fonte radial (expansão)',
    nomeCurto: 'Fonte radial',
    tipoPoluente: 'Pluma de fumaça em dispersão radial',
    formulaLatex:
      '\\mathbf{F}(x,y) = v\\,\\frac{(x-x_0,\\; y-y_0)}{\\sqrt{(x-x_0)^2 + (y-y_0)^2 + r_0^2}}',
    descricaoSimples:
      'Vento divergindo do centro em todas as direções. Possui divergente fortemente positivo (div F > 0), espalhando rapidamente o poluente.',
    fontePadrao: { x: 8.0, y: 0.0 },
    barreiraPadrao: { cx: 11.2, cy: 0.0, comprimento: 3.6, angulo: Math.PI / 2 },
  },
};

export const LISTA_CENARIOS: DefinicaoCenario[] = [
  CENARIOS.rio_parabolico,
  CENARIOS.rio_reto,
  CENARIOS.rio_meandro,
  CENARIOS.vortice,
  CENARIOS.fonte_radial,
];

/**
 * Avalia analiticamente o vetor velocidade F(x, y) = (P, Q) em qualquer ponto físico (x, y).
 * Usa o sistema de coordenadas: x em [0, 16], y em [-5, 5], centro em (8, 0).
 */
export function avaliarCampoVetorial(
  cenario: CenarioId,
  x: number,
  y: number,
  velocidade: number
): { P: number; Q: number } {
  const xc = DOMAIN_LX / 2; // 8.0
  const yc = 0.0;
  const h = DOMAIN_HALF_H; // 5.0

  switch (cenario) {
    case 'rio_reto': {
      return { P: velocidade, Q: 0 };
    }

    case 'rio_parabolico': {
      const razao = y / h;
      const perfil = Math.max(0, 1 - razao * razao);
      return { P: velocidade * perfil, Q: 0 };
    }

    case 'rio_meandro': {
      // Linha central senoidal y0(x) = A * sin(k * x)
      const A = 2.0;
      const k = (2 * Math.PI) / 11.5;
      const y0 = A * Math.sin(k * x);
      const dy0dx = A * k * Math.cos(k * x);
      const eta = y - y0;
      // Perfil suave concentrado no canal de meia-largura w = 3.2
      const w = 3.2;
      const perfil = 0.15 + 0.85 * Math.exp(-(eta * eta) / (2 * (w * 0.65) * (w * 0.65)));
      const norma = Math.hypot(1, dy0dx);
      const mag = velocidade * perfil;
      return {
        P: (mag * 1) / norma,
        Q: (mag * dy0dx) / norma,
      };
    }

    case 'vortice': {
      const xr = x - xc;
      const yr = y - yc;
      // Núcleo regularizado r0 evita singularidade na origem
      const r0 = 0.65;
      const denom = Math.sqrt(xr * xr + yr * yr + r0 * r0);
      return {
        P: (velocidade * -yr) / denom,
        Q: (velocidade * xr) / denom,
      };
    }

    case 'fonte_radial': {
      const xr = x - xc;
      const yr = y - yc;
      const r0 = 0.7;
      const denom = Math.sqrt(xr * xr + yr * yr + r0 * r0);
      return {
        P: (velocidade * xr) / denom,
        Q: (velocidade * yr) / denom,
      };
    }
  }
}

/**
 * Calcula e preenche toda a grade do campo vetorial (vx, vy) e seu divergente numérico:
 * div(F) = ∂P/∂x + ∂Q/∂y via diferenças finitas centradas.
 * Nota: na grade, índice j cresce para baixo (y decresce), logo ∂Q/∂y = (Q_{j-1} - Q_{j+1}) / (2*dy).
 */
export function construirGradeCampoVetorial(
  cenario: CenarioId,
  velocidade: number,
  nx: number = GRID_NX,
  ny: number = GRID_NY
): GradeCampoVetorial {
  const total = nx * ny;
  const vx = new Float32Array(total);
  const vy = new Float32Array(total);
  const divF = new Float32Array(total);

  let velocidadeMaxima = 0;

  for (let j = 0; j < ny; j++) {
    const y = DOMAIN_HALF_H - (j + 0.5) * CELL_DY;
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * CELL_DX;
      const idx = j * nx + i;
      const { P, Q } = avaliarCampoVetorial(cenario, x, y, velocidade);
      vx[idx] = P;
      vy[idx] = Q;
      const speed = Math.hypot(P, Q);
      if (speed > velocidadeMaxima) {
        velocidadeMaxima = speed;
      }
    }
  }

  let maxAbsDiv = 0;
  for (let j = 0; j < ny; j++) {
    const jUp = Math.max(0, j - 1); // y maior
    const jDn = Math.min(ny - 1, j + 1); // y menor
    const dySpan = (jDn - jUp) * CELL_DY;

    for (let i = 0; i < nx; i++) {
      const iL = Math.max(0, i - 1);
      const iR = Math.min(nx - 1, i + 1);
      const dxSpan = (iR - iL) * CELL_DX;

      const dPdx = (vx[j * nx + iR] - vx[j * nx + iL]) / dxSpan;
      // jUp corresponde a y + dy e jDn corresponde a y - dy
      const dQdy = (vy[jUp * nx + i] - vy[jDn * nx + i]) / dySpan;

      const div = dPdx + dQdy;
      divF[j * nx + i] = div;
      const absDiv = Math.abs(div);
      if (absDiv > maxAbsDiv) {
        maxAbsDiv = absDiv;
      }
    }
  }

  return {
    nx,
    ny,
    vx,
    vy,
    divF,
    velocidadeMaxima,
    maxAbsDiv,
  };
}

/**
 * Interpolação bilinear de qualquer grandeza escalar na grade 2D
 * dada a coordenada física contínua (x, y).
 */
export function interpolarBilinear(
  grade: Float32Array,
  x: number,
  y: number,
  nx: number = GRID_NX,
  ny: number = GRID_NY
): number {
  const gx = x / CELL_DX - 0.5;
  const gy = (DOMAIN_HALF_H - y) / CELL_DY - 0.5;

  const gxClamped = Math.max(0, Math.min(nx - 1.0001, gx));
  const gyClamped = Math.max(0, Math.min(ny - 1.0001, gy));

  const i0 = Math.floor(gxClamped);
  const j0 = Math.floor(gyClamped);
  const i1 = Math.min(nx - 1, i0 + 1);
  const j1 = Math.min(ny - 1, j0 + 1);

  const tx = gxClamped - i0;
  const ty = gyClamped - j0;

  const v00 = grade[j0 * nx + i0];
  const v10 = grade[j0 * nx + i1];
  const v01 = grade[j1 * nx + i0];
  const v11 = grade[j1 * nx + i1];

  const top = v00 * (1 - tx) + v10 * tx;
  const bot = v01 * (1 - tx) + v11 * tx;
  return top * (1 - ty) + bot * ty;
}
