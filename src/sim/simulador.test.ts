import test from 'node:test';
import assert from 'node:assert/strict';
import {
  avaliarCampoVetorial,
  construirGradeCampoVetorial,
  interpolarBilinear,
} from './campoVetorial';
import {
  calcularDtEstavel,
  calcularMassaIntegralTripla3D,
  calcularMassaTotal2D,
  criarEstadoSolver,
  executarPassoSolver,
} from './solver';
import {
  calcularFluxoBarreira,
  calcularTeoremaDeGreen,
  construirMascaraBarreiras,
} from './fluxo';
import { sugerirMelhorBarreira } from './otimizacao';
import {
  Barreira,
  CELL_DX,
  CELL_DY,
  DOMAIN_HALF_H,
  GRID_NX,
  GRID_NY,
} from './types';

test('campos vetoriais respeitam perfis físicos e divergente esperado', () => {
  // 1. Rio parabólico: máximo no centro (y=0), zero nas margens (y=±5)
  const centro = avaliarCampoVetorial('rio_parabolico', 5, 0, 2.0);
  const margem = avaliarCampoVetorial('rio_parabolico', 5, DOMAIN_HALF_H, 2.0);
  assert.equal(centro.P, 2.0);
  assert.equal(centro.Q, 0);
  assert.equal(margem.P, 0);

  // Divergente do rio parabólico deve ser identicamente nulo
  const gradeParab = construirGradeCampoVetorial('rio_parabolico', 2.0);
  assert.ok(gradeParab.maxAbsDiv < 1e-4, `div esperado ~0, obtido ${gradeParab.maxAbsDiv}`);

  // 2. Fonte radial: divergente positivo em todo o domínio
  const gradeRadial = construirGradeCampoVetorial('fonte_radial', 2.0);
  let minDiv = Infinity;
  let maxDiv = -Infinity;
  for (let i = 0; i < gradeRadial.divF.length; i++) {
    if (gradeRadial.divF[i] < minDiv) minDiv = gradeRadial.divF[i];
    if (gradeRadial.divF[i] > maxDiv) maxDiv = gradeRadial.divF[i];
  }
  assert.ok(minDiv > 0, `fonte radial deve ter div > 0, mínimo = ${minDiv}`);
  assert.ok(maxDiv > 1.0, `fonte radial deve ter div forte no centro, máximo = ${maxDiv}`);

  // 3. Rio meandro apresenta zonas tanto de divergente positivo quanto negativo
  const gradeMeandro = construirGradeCampoVetorial('rio_meandro', 2.0);
  let temPos = false;
  let temNeg = false;
  for (let i = 0; i < gradeMeandro.divF.length; i++) {
    if (gradeMeandro.divF[i] > 0.05) temPos = true;
    if (gradeMeandro.divF[i] < -0.05) temNeg = true;
  }
  assert.ok(temPos && temNeg, 'meandro deve ter regiões de div > 0 e div < 0');
});

test('condição CFL garante estabilidade numérica e conservação exata de massa', () => {
  const campo = construirGradeCampoVetorial('rio_parabolico', 2.5);
  const difusaoD = 0.08;
  const dt = calcularDtEstavel(campo.velocidadeMaxima, difusaoD);

  // Número de Courant + difusão < 1
  const cfl =
    (campo.velocidadeMaxima / CELL_DX +
      campo.velocidadeMaxima / CELL_DY +
      2 * difusaoD * (1 / (CELL_DX * CELL_DX) + 1 / (CELL_DY * CELL_DY))) *
    dt;
  assert.ok(cfl < 0.85, `CFL deve ser < 0.85, obtido ${cfl}`);

  const estado = criarEstadoSolver();
  const mascaraVazia = new Uint8Array(GRID_NX * GRID_NY);
  const fonte = { x: 2.5, y: 0.0 };

  for (let passo = 0; passo < 120; passo++) {
    executarPassoSolver(estado, {
      campo,
      difusaoD,
      fonte,
      taxaVazamento: 4.0,
      mascaraBloqueio: mascaraVazia,
    });
  }

  const { massaTotal, concentracaoMaxima } = calcularMassaTotal2D(estado.concentracao);
  assert.ok(Number.isFinite(massaTotal) && massaTotal > 0);
  assert.ok(Number.isFinite(concentracaoMaxima) && concentracaoMaxima > 0);

  // Balanço global: massaInjetada = massaTotal + massaSaidaBordas
  const erroRelativo =
    Math.abs(estado.massaInjetada - (massaTotal + estado.massaSaidaBordas)) /
    estado.massaInjetada;
  assert.ok(
    erroRelativo < 0.005,
    `Conservação de massa violada: erro=${(erroRelativo * 100).toFixed(3)}%`
  );
});

test('barreira bloqueante contém o poluente e acumula massa retida', () => {
  const campo = construirGradeCampoVetorial('rio_reto', 2.0);
  const barreira: Barreira = {
    id: 'b1',
    nome: 'Barreira 1',
    tipo: 'linha',
    cx: 5.0,
    cy: 0.0,
    comprimento: 5.0,
    angulo: Math.PI / 2, // vertical
    raio: 1.5,
    largura: 2,
    altura: 2,
    bloqueia: true,
    fluxoAcumulado: 0,
    fluxoInstantaneo: 0,
  };

  const mascara = construirMascaraBarreiras([barreira]);
  const estado = criarEstadoSolver();
  const fonte = { x: 3.5, y: 0.0 };

  for (let passo = 0; passo < 120; passo++) {
    executarPassoSolver(estado, {
      campo,
      difusaoD: 0.02,
      fonte,
      taxaVazamento: 5.0,
      mascaraBloqueio: mascara,
    });
  }

  // Concentração logo antes da barreira (x=4.6) deve ser bem maior do que logo atrás (x=5.4)
  const cAntes = interpolarBilinear(estado.concentracao, 4.6, 0.0);
  const cDepois = interpolarBilinear(estado.concentracao, 5.4, 0.0);
  assert.ok(cAntes > 0.1, `Esperado acúmulo antes da barreira, obtido cAntes=${cAntes}`);
  assert.ok(
    cAntes > cDepois * 5,
    `Barreira deve conter o poluente: cAntes=${cAntes}, cDepois=${cDepois}`
  );
  assert.ok(estado.massaRetidaBarreiras > 0, 'Deve contabilizar massa retida pela barreira');
});

test('Teorema de Green valida ∮ c·F·n ds ≈ ∬ div(c·F) dA em círculo e retângulo', () => {
  const campo = construirGradeCampoVetorial('rio_parabolico', 2.0);
  // Distribuição suave Gaussiana de concentração c(x, y)
  const c = new Float32Array(GRID_NX * GRID_NY);
  for (let j = 0; j < GRID_NY; j++) {
    const y = DOMAIN_HALF_H - (j + 0.5) * CELL_DY;
    for (let i = 0; i < GRID_NX; i++) {
      const x = (i + 0.5) * CELL_DX;
      const d2 = (x - 6.2) * (x - 6.2) + (y - 0.3) * (y - 0.3);
      c[j * GRID_NX + i] = 3.0 * Math.exp(-d2 / 3.2);
    }
  }

  // Teste 1: Círculo descentrado (fluxo líquido não-nulo entrando/saindo)
  const circulo: Barreira = {
    id: 'c1',
    nome: 'Círculo de controle',
    tipo: 'circulo',
    cx: 5.2,
    cy: 0.2,
    comprimento: 3,
    angulo: 0,
    raio: 1.8,
    largura: 3,
    altura: 2.5,
    bloqueia: false,
    fluxoAcumulado: 0,
    fluxoInstantaneo: 0,
  };

  const resCirc = calcularTeoremaDeGreen(circulo, c, campo);
  assert.ok(resCirc !== null);
  assert.ok(Math.abs(resCirc.integralLinha) > 0.5, 'Integral de linha deve ser não trivial');
  assert.ok(
    resCirc.diferencaPercentual < 3.0,
    `Erro do Teorema de Green no círculo muito alto: ${resCirc.diferencaPercentual.toFixed(2)}% (linha=${resCirc.integralLinha.toFixed(4)}, dupla=${resCirc.integralDupla.toFixed(4)})`
  );

  // Teste 2: Retângulo rotacionado
  const retangulo: Barreira = {
    id: 'r1',
    nome: 'Retângulo de controle',
    tipo: 'retangulo',
    cx: 5.4,
    cy: 0.1,
    comprimento: 3,
    angulo: 0.25,
    raio: 1.5,
    largura: 3.0,
    altura: 2.4,
    bloqueia: false,
    fluxoAcumulado: 0,
    fluxoInstantaneo: 0,
  };

  const resRet = calcularTeoremaDeGreen(retangulo, c, campo);
  assert.ok(resRet !== null);
  assert.ok(
    resRet.diferencaPercentual < 3.5,
    `Erro do Teorema de Green no retângulo muito alto: ${resRet.diferencaPercentual.toFixed(2)}%`
  );

  // Teste 3: Fluxo em barreira linear perpendicular à correnteza deve ser positivo
  const linha: Barreira = {
    id: 'l1',
    nome: 'Barreira Linear',
    tipo: 'linha',
    cx: 6.2,
    cy: 0.3,
    comprimento: 4.0,
    angulo: Math.PI / 2,
    raio: 1,
    largura: 2,
    altura: 2,
    bloqueia: false,
    fluxoAcumulado: 0,
    fluxoInstantaneo: 0,
  };
  const fluxoLinha = calcularFluxoBarreira(linha, c, campo);
  assert.ok(fluxoLinha > 1.0, `Fluxo linear esperado > 1, obtido ${fluxoLinha}`);
});

test('otimizador sugere barreira perpendicular na zona de maior fluxo e modo 3D integra camadas', () => {
  const campo = construirGradeCampoVetorial('rio_reto', 2.0);
  const estado = criarEstadoSolver();
  const mascaraVazia = new Uint8Array(GRID_NX * GRID_NY);
  const fonte = { x: 4.0, y: 0.0 };

  for (let p = 0; p < 80; p++) {
    executarPassoSolver(estado, {
      campo,
      difusaoD: 0.06,
      fonte,
      taxaVazamento: 5.0,
      mascaraBloqueio: mascaraVazia,
    });
  }

  const rec = sugerirMelhorBarreira(estado.concentracao, campo, 3.2, fonte);
  assert.ok(rec.fluxoPrevisto > 0.5, `Fluxo previsto deve ser > 0.5, obtido ${rec.fluxoPrevisto}`);
  assert.ok(rec.explicacao.length > 20, 'Deve gerar explicação em português');
  // Em rio horizontal (v, 0), a melhor barreira é aproximadamente vertical (|sin(theta)| próximo de 1)
  assert.ok(
    Math.abs(Math.sin(rec.angulo)) > 0.9,
    `Barreira ótima deve ser quase perpendicular à correnteza, sin(theta)=${Math.sin(rec.angulo)}`
  );
  // Barreira não deve colar diretamente sobre o ponto de emissão da fonte
  assert.ok(
    Math.hypot(rec.cx - fonte.x, rec.cy - fonte.y) >= 1.0,
    'Barreira ótima deve ficar posicionada a jusante, sem sobrepor a fonte'
  );

  // Integral tripla 3D
  const { massaTotal } = calcularMassaTotal2D(estado.concentracao);
  const res3D = calcularMassaIntegralTripla3D(massaTotal, 7, 2, 0.5, 0.06, estado.tempo);
  assert.ok(res3D.massaTotal3D > 0);
  assert.ok(res3D.fatorCamadaAtual > 0 && res3D.fatorCamadaAtual < 1);
  assert.ok(res3D.massaCamadaAtual < massaTotal);
});
