/**
 * Tipos e constantes fundamentais do Simulador de Dispersão de Poluentes.
 * Domínio físico: x em [0, LX] (16 m) e y em [-LY/2, LY/2] (-5 m a +5 m),
 * discretizado em uma grade uniforme de 160x100 células quadradas (dx = dy = 0,1 m).
 */

export const GRID_NX = 160;
export const GRID_NY = 100;
export const DOMAIN_LX = 16.0;
export const DOMAIN_LY = 10.0;
export const CELL_DX = DOMAIN_LX / GRID_NX; // 0.1 m
export const CELL_DY = DOMAIN_LY / GRID_NY; // 0.1 m
export const DOMAIN_HALF_H = DOMAIN_LY / 2; // h = 5.0 m

/** Identificadores dos 5 cenários de campo vetorial F(x, y) = P i + Q j */
export type CenarioId =
  | 'rio_reto'
  | 'rio_parabolico'
  | 'rio_meandro'
  | 'vortice'
  | 'fonte_radial';

/** Ferramenta de interação ativa no canvas */
export type FerramentaCanvas =
  | 'selecionar'
  | 'fonte'
  | 'barreira_linha'
  | 'barreira_circulo'
  | 'barreira_retangulo';

/** Escala de cores para o mapa de calor da concentração */
export type PaletaCores = 'termica' | 'verde_vermelho';

/** Definição geométrica de uma barreira desenhada no domínio físico */
export type TipoBarreira = 'linha' | 'circulo' | 'retangulo';

export interface Barreira {
  id: string;
  nome: string;
  tipo: TipoBarreira;
  /** Centro no sistema de coordenadas físicas: x em [0, 16], y em [-5, 5] */
  cx: number;
  cy: number;
  /** Comprimento da barreira linear (em metros) */
  comprimento: number;
  /** Ângulo de rotação em radianos (usado por linha e retângulo) */
  angulo: number;
  /** Raio da curva fechada circular (em metros) */
  raio: number;
  /** Dimensões da curva fechada retangular (em metros) */
  largura: number;
  altura: number;
  /** Se verdadeiro, a barreira bloqueia fisicamente a passagem do poluente na grade */
  bloqueia: boolean;
  /** Massa acumulada (integral no tempo do fluxo) desde a criação ou reinício */
  fluxoAcumulado: number;
  /** Último fluxo instantâneo calculado (unidades de massa / s) */
  fluxoInstantaneo: number;
}

/** Ponto físico 2D */
export interface Ponto2D {
  x: number;
  y: number;
}

/** Parâmetros físicos ajustáveis pelo usuário */
export interface ParametrosSimulacao {
  cenario: CenarioId;
  /** Escala de velocidade característica v do campo vetorial (m/s) */
  velocidadeCampo: number;
  /** Coeficiente de difusão turbulenta/molecular D (m²/s) */
  difusaoD: number;
  /** Taxa de vazamento da fonte pontual Q_fonte (massa/s) */
  taxaVazamento: number;
  /** Multiplicador da velocidade temporal da simulação */
  velocidadeSimulacao: number;
  /** Posição física da fonte de poluente */
  fonte: Ponto2D;
  /** Modo 3D simplificado (camadas em profundidade/altura z) */
  modo3DAtivo: boolean;
  /** Índice da camada z selecionada (0 = superfície até Nz-1 = fundo) */
  camadaZ: number;
  /** Total de camadas verticais no modo 3D simplificado */
  totalCamadasZ: number;
  /** Espessura física dz de cada camada (em metros) */
  espessuraDz: number;
}

/** Dados do campo vetorial pré-calculados na grade */
export interface GradeCampoVetorial {
  nx: number;
  ny: number;
  /** Componente horizontal P(x, y) */
  vx: Float32Array;
  /** Componente vertical Q(x, y) */
  vy: Float32Array;
  /** Divergente numérico div(F) = dP/dx + dQ/dy */
  divF: Float32Array;
  /** Velocidade escalar máxima |F| na grade (usada na condição CFL) */
  velocidadeMaxima: number;
  /** Maior valor absoluto de |div(F)| para normalização visual */
  maxAbsDiv: number;
}

/** Resultado da validação numérica do Teorema de Green em uma barreira fechada */
export interface ResultadoTeoremaGreen {
  barreiraId: string;
  barreiraNome: string;
  /** Lado esquerdo: integral de linha ∮ c·F·n ds */
  integralLinha: number;
  /** Lado direito: integral dupla ∬ div(c·F) dA */
  integralDupla: number;
  /** Diferença percentual relativa entre os dois lados */
  diferencaPercentual: number;
  /** Indica se a barreira está bloqueando (caso em que há descontinuidade no campo c) */
  barreiraBloqueia: boolean;
}

/** Resultado do otimizador de recomendação automática de barreira */
export interface RecomendacaoBarreira {
  cx: number;
  cy: number;
  angulo: number;
  comprimento: number;
  fluxoPrevisto: number;
  explicacao: string;
  /** Grade grosseira com o fluxo máximo previsto em cada posição (nxOtim x nyOtim) */
  mapaCalor: Float32Array;
  mapaNx: number;
  mapaNy: number;
  maxFluxoMapa: number;
}

/** Ponto temporal para o gráfico de fluxo (Recharts) */
export interface PontoHistoricoFluxo {
  tempo: number;
  fluxoTotal: number;
  fluxoSelecionada: number;
}

/** Instantâneo de métricas enviado ao React com throttling (5–10 Hz) */
export interface MetricasPainel {
  tempoSimulado: number;
  dtAtual: number;
  massaTotal2D: number;
  massaTotal3D: number;
  massaCamadaAtual: number;
  fatorAtenuacaoZ: number;
  massaSaidaBordas: number;
  massaRetidaBarreiras: number;
  massaInjetada: number;
  concentracaoMaxima: number;
  fluxoInstantaneoTotal: number;
  fluxoAcumuladoTotal: number;
  barreirasResumo: Array<{
    id: string;
    nome: string;
    tipo: TipoBarreira;
    bloqueia: boolean;
    fluxoInstantaneo: number;
    fluxoAcumulado: number;
  }>;
  teoremaGreen: ResultadoTeoremaGreen | null;
}

/** Converte coordenada física (x em [0, LX], y em [-LY/2, LY/2]) para índice contínuo da grade */
export function mundoParaGrade(x: number, y: number): { gx: number; gy: number } {
  const gx = x / CELL_DX - 0.5;
  // y = +DOMAIN_HALF_H no topo (j = 0) e y = -DOMAIN_HALF_H embaixo (j = ny - 1)
  const gy = (DOMAIN_HALF_H - y) / CELL_DY - 0.5;
  return { gx, gy };
}

/** Converte índice da grade (i, j) para centro físico da célula (x, y) */
export function gradeParaMundo(i: number, j: number): Ponto2D {
  return {
    x: (i + 0.5) * CELL_DX,
    y: DOMAIN_HALF_H - (j + 0.5) * CELL_DY,
  };
}
