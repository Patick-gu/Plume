import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Circle,
  Compass,
  Crosshair,
  Eye,
  Minus,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Wind,
} from 'lucide-react';
import {
  CanvasSimulacao,
  CanvasSimulacaoHandle,
  EstadoRenderizacaoRef,
} from './components/CanvasSimulacao';
import { CartaoTeoremaGreen } from './components/CartaoTeoremaGreen';
import { GraficoFluxo } from './components/GraficoFluxo';
import { PainelBarreiras } from './components/PainelBarreiras';
import { PainelCalculos } from './components/PainelCalculos';
import { PainelOtimizacao } from './components/PainelOtimizacao';
import { SeletorCenario } from './components/SeletorCenario';
import { CENARIOS, construirGradeCampoVetorial } from './sim/campoVetorial';
import {
  calcularFluxoBarreira,
  calcularTeoremaDeGreen,
  construirMascaraBarreiras,
} from './sim/fluxo';
import { sugerirMelhorBarreira } from './sim/otimizacao';
import {
  calcularDtEstavel,
  calcularMassaIntegralTripla3D,
  calcularMassaTotal2D,
  criarEstadoSolver,
  executarPassoSolver,
  reiniciarEstadoSolver,
} from './sim/solver';
import {
  Barreira,
  CenarioId,
  DOMAIN_HALF_H,
  DOMAIN_LX,
  FerramentaCanvas,
  GRID_NX,
  GRID_NY,
  MetricasPainel,
  PaletaCores,
  ParametrosSimulacao,
  Ponto2D,
  PontoHistoricoFluxo,
  RecomendacaoBarreira,
} from './sim/types';

type AbaControles = 'cenario' | 'barreiras' | 'otimizar';

const PARAMETROS_INICIAIS: ParametrosSimulacao = {
  cenario: 'rio_parabolico',
  velocidadeCampo: 2.2,
  difusaoD: 0.055,
  taxaVazamento: 5.5,
  velocidadeSimulacao: 1.0,
  fonte: { ...CENARIOS.rio_parabolico.fontePadrao },
  modo3DAtivo: false,
  camadaZ: 0,
  totalCamadasZ: 7,
  espessuraDz: 0.5,
};

function criarBarreiraInicialParaCenario(cenario: CenarioId, contador: number): Barreira {
  const pad = CENARIOS[cenario].barreiraPadrao;
  return {
    id: `barreira-${contador}`,
    nome: `Barreira ${contador}`,
    tipo: 'linha',
    cx: pad.cx,
    cy: pad.cy,
    comprimento: pad.comprimento,
    angulo: pad.angulo,
    raio: 1.6,
    largura: 2.8,
    altura: 2.2,
    bloqueia: false,
    fluxoAcumulado: 0,
    fluxoInstantaneo: 0,
  };
}

export default function App() {
  // Estados de UI (atualizados apenas em ações do usuário ou com throttling de ~7 Hz)
  const [rodando, setRodando] = useState(true);
  const [abaAtiva, setAbaAtiva] = useState<AbaControles>('cenario');
  const [painelCalculosAberto, setPainelCalculosAberto] = useState(true);
  const [ferramenta, setFerramenta] = useState<FerramentaCanvas>('selecionar');
  const [mostrarVetores, setMostrarVetores] = useState(true);
  const [mostrarDivergente, setMostrarDivergente] = useState(false);
  const [mostrarMapaCalorOtim, setMostrarMapaCalorOtim] = useState(true);
  const [paleta, setPaleta] = useState<PaletaCores>('termica');
  const [parametros, setParametros] = useState<ParametrosSimulacao>(PARAMETROS_INICIAIS);
  const [comprimentoOtimizacao, setComprimentoOtimizacao] = useState(3.4);
  const [recomendacao, setRecomendacao] = useState<RecomendacaoBarreira | null>(null);
  const [barreiraSelecionadaId, setBarreiraSelecionadaId] = useState<string | null>('barreira-1');
  const [barreirasUi, setBarreirasUi] = useState<Barreira[]>(() => [
    criarBarreiraInicialParaCenario('rio_parabolico', 1),
  ]);
  const [historicoFluxo, setHistoricoFluxo] = useState<PontoHistoricoFluxo[]>([]);
  const [metricas, setMetricas] = useState<MetricasPainel>({
    tempoSimulado: 0,
    dtAtual: 0.01,
    massaTotal2D: 0,
    massaTotal3D: 0,
    massaCamadaAtual: 0,
    fatorAtenuacaoZ: 1,
    massaSaidaBordas: 0,
    massaRetidaBarreiras: 0,
    massaInjetada: 0,
    concentracaoMaxima: 0,
    fluxoInstantaneoTotal: 0,
    fluxoAcumuladoTotal: 0,
    barreirasResumo: [],
    teoremaGreen: null,
  });

  const canvasHandleRef = useRef<CanvasSimulacaoHandle | null>(null);
  const rodandoRef = useRef<boolean>(true);
  const contadorBarreiraRef = useRef<number>(1);
  const mascaraBloqueioRef = useRef<Uint8Array>(new Uint8Array(GRID_NX * GRID_NY));
  const historicoRef = useRef<PontoHistoricoFluxo[]>([]);

  // Estado principal da simulação mantido fora do React state (useRef) para alto desempenho
  const simRef = useRef<EstadoRenderizacaoRef | null>(null);
  if (!simRef.current) {
    const campoInicial = construirGradeCampoVetorial(
      PARAMETROS_INICIAIS.cenario,
      PARAMETROS_INICIAIS.velocidadeCampo
    );
    const solverInicial = criarEstadoSolver();
    const barreiraInicial = criarBarreiraInicialParaCenario('rio_parabolico', 1);

    // Pré-aquece 35 passos leves para que a mancha já apareça em movimento no primeiro quadro
    const mascaraVazia = new Uint8Array(GRID_NX * GRID_NY);
    for (let k = 0; k < 35; k++) {
      const dt = executarPassoSolver(solverInicial, {
        campo: campoInicial,
        difusaoD: PARAMETROS_INICIAIS.difusaoD,
        fonte: PARAMETROS_INICIAIS.fonte,
        taxaVazamento: PARAMETROS_INICIAIS.taxaVazamento,
        mascaraBloqueio: mascaraVazia,
      });
      const f = calcularFluxoBarreira(barreiraInicial, solverInicial.concentracao, campoInicial);
      barreiraInicial.fluxoInstantaneo = f;
      barreiraInicial.fluxoAcumulado += Math.abs(f) * dt;
    }

    simRef.current = {
      solver: solverInicial,
      campo: campoInicial,
      barreiras: [barreiraInicial],
      parametros: PARAMETROS_INICIAIS,
      recomendacao: null,
      mostrarVetores: true,
      mostrarDivergente: false,
      mostrarMapaCalorOtim: true,
      paleta: 'termica',
      barreiraSelecionadaId: barreiraInicial.id,
    };
  }

  /** Reconstrói a máscara booleana de células bloqueadas pelas barreiras sólidas */
  const atualizarMascaraBloqueio = useCallback(() => {
    const estado = simRef.current;
    if (!estado) return;
    mascaraBloqueioRef.current = construirMascaraBarreiras(estado.barreiras);
  }, []);

  /** Calcula todas as grandezas resumidas e envia um snapshot leve ao React */
  const sincronizarMetricasPainel = useCallback((adicionarAoHistorico: boolean) => {
    const estado = simRef.current;
    if (!estado) return;
    const { solver, campo, barreiras, parametros: p } = estado;

    let fluxoTotal = 0;
    let acumuladoTotal = 0;
    let fluxoSel = 0;

    for (let i = 0; i < barreiras.length; i++) {
      const b = barreiras[i];
      const f = calcularFluxoBarreira(b, solver.concentracao, campo);
      b.fluxoInstantaneo = f;
      fluxoTotal += Math.abs(f);
      acumuladoTotal += b.fluxoAcumulado;
      if (b.id === estado.barreiraSelecionadaId) {
        fluxoSel = Math.abs(f);
      }
    }

    const { massaTotal, concentracaoMaxima } = calcularMassaTotal2D(solver.concentracao);
    const res3D = calcularMassaIntegralTripla3D(
      massaTotal,
      p.totalCamadasZ,
      p.camadaZ,
      p.espessuraDz,
      p.difusaoD,
      solver.tempo
    );

    // Escolhe a curva fechada selecionada (ou a última curva fechada criada) para o Teorema de Green
    const fechadaSelecionada = barreiras.find(
      (b) => b.id === estado.barreiraSelecionadaId && b.tipo !== 'linha'
    );
    const ultimaFechada = [...barreiras].reverse().find((b) => b.tipo !== 'linha');
    const alvoGreen = fechadaSelecionada ?? ultimaFechada ?? null;
    const teoremaGreen = alvoGreen
      ? calcularTeoremaDeGreen(alvoGreen, solver.concentracao, campo)
      : null;

    if (adicionarAoHistorico) {
      const novoPonto: PontoHistoricoFluxo = {
        tempo: Number(solver.tempo.toFixed(2)),
        fluxoTotal: Number(fluxoTotal.toFixed(4)),
        fluxoSelecionada: Number(fluxoSel.toFixed(4)),
      };
      const hist = historicoRef.current;
      if (hist.length === 0 || novoPonto.tempo > hist[hist.length - 1].tempo) {
        hist.push(novoPonto);
        if (hist.length > 90) {
          hist.shift();
        }
        setHistoricoFluxo([...hist]);
      }
    }

    setBarreirasUi(barreiras.map((b) => ({ ...b })));
    setMetricas({
      tempoSimulado: solver.tempo,
      dtAtual: solver.dtAtual,
      massaTotal2D: massaTotal,
      massaTotal3D: res3D.massaTotal3D,
      massaCamadaAtual: res3D.massaCamadaAtual,
      fatorAtenuacaoZ: res3D.fatorCamadaAtual,
      massaSaidaBordas: solver.massaSaidaBordas,
      massaRetidaBarreiras: solver.massaRetidaBarreiras,
      massaInjetada: solver.massaInjetada,
      concentracaoMaxima,
      fluxoInstantaneoTotal: fluxoTotal,
      fluxoAcumuladoTotal: acumuladoTotal,
      barreirasResumo: barreiras.map((b) => ({
        id: b.id,
        nome: b.nome,
        tipo: b.tipo,
        bloqueia: b.bloqueia,
        fluxoInstantaneo: b.fluxoInstantaneo,
        fluxoAcumulado: b.fluxoAcumulado,
      })),
      teoremaGreen,
    });
  }, []);

  /** Avança a simulação por `dtAlvo` segundos respeitando a estabilidade CFL */
  const avancarSimulacao = useCallback((dtAlvo: number) => {
    const estado = simRef.current;
    if (!estado) return;
    const { solver, campo, barreiras, parametros: p } = estado;

    const dtEstavel = calcularDtEstavel(campo.velocidadeMaxima, p.difusaoD);
    let restante = dtAlvo;
    let subpassos = 0;
    const maxSubpassos = 10;

    while (restante > 1e-6 && subpassos < maxSubpassos) {
      const dtPasso = Math.min(dtEstavel, restante);
      const dtUsado = executarPassoSolver(solver, {
        campo,
        difusaoD: p.difusaoD,
        fonte: p.fonte,
        taxaVazamento: p.taxaVazamento,
        mascaraBloqueio: mascaraBloqueioRef.current,
        dtForcado: dtPasso,
      });

      // Acumula integral temporal do fluxo em cada barreira
      for (let i = 0; i < barreiras.length; i++) {
        const b = barreiras[i];
        const f = calcularFluxoBarreira(b, solver.concentracao, campo);
        b.fluxoInstantaneo = f;
        b.fluxoAcumulado += Math.abs(f) * dtUsado;
      }

      restante -= dtUsado;
      subpassos++;
    }
  }, []);

  // Loop principal requestAnimationFrame (montado uma única vez)
  useEffect(() => {
    let rafId = 0;
    let ultimoTimestamp = performance.now();
    let ultimoSyncUi = 0;

    // Renderização e sincronização inicial imediata
    canvasHandleRef.current?.renderizar();
    sincronizarMetricasPainel(true);

    const loop = (agora: number) => {
      const deltaReal = Math.min(0.05, Math.max(0.001, (agora - ultimoTimestamp) / 1000));
      ultimoTimestamp = agora;

      const estado = simRef.current;
      if (estado && rodandoRef.current) {
        const dtSim = deltaReal * estado.parametros.velocidadeSimulacao * 1.4;
        avancarSimulacao(dtSim);
      }

      canvasHandleRef.current?.renderizar();

      // Throttling de atualização do React (~7 vezes por segundo = a cada 140 ms)
      if (agora - ultimoSyncUi >= 140) {
        ultimoSyncUi = agora;
        sincronizarMetricasPainel(rodandoRef.current);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [avancarSimulacao, sincronizarMetricasPainel]);

  // Sincroniza flags visuais com o ref de renderização
  useEffect(() => {
    if (!simRef.current) return;
    simRef.current.mostrarVetores = mostrarVetores;
    simRef.current.mostrarDivergente = mostrarDivergente;
    simRef.current.mostrarMapaCalorOtim = mostrarMapaCalorOtim;
    simRef.current.paleta = paleta;
    simRef.current.barreiraSelecionadaId = barreiraSelecionadaId;
    canvasHandleRef.current?.renderizar();
  }, [mostrarVetores, mostrarDivergente, mostrarMapaCalorOtim, paleta, barreiraSelecionadaId]);

  const handleAlternarRodando = () => {
    const proximo = !rodando;
    rodandoRef.current = proximo;
    setRodando(proximo);
  };

  const handlePassoUnico = () => {
    rodandoRef.current = false;
    setRodando(false);
    avancarSimulacao(0.18);
    canvasHandleRef.current?.renderizar();
    sincronizarMetricasPainel(true);
  };

  const handleReiniciar = () => {
    const estado = simRef.current;
    if (!estado) return;
    reiniciarEstadoSolver(estado.solver);
    for (const b of estado.barreiras) {
      b.fluxoAcumulado = 0;
      b.fluxoInstantaneo = 0;
    }
    historicoRef.current = [];
    setHistoricoFluxo([]);
    setRecomendacao(null);
    estado.recomendacao = null;
    canvasHandleRef.current?.renderizar();
    sincronizarMetricasPainel(true);
  };

  const handleMudarCenario = (novoCenario: CenarioId) => {
    const estado = simRef.current;
    if (!estado) return;
    const def = CENARIOS[novoCenario];
    const novosParams: ParametrosSimulacao = {
      ...estado.parametros,
      cenario: novoCenario,
      fonte: { ...def.fontePadrao },
    };

    estado.parametros = novosParams;
    estado.campo = construirGradeCampoVetorial(novoCenario, novosParams.velocidadeCampo);
    reiniciarEstadoSolver(estado.solver);

    // Atualiza ou cria barreira padrão alinhada ao novo cenário para facilitar exploração imediata
    contadorBarreiraRef.current += 1;
    const novaBarreira = criarBarreiraInicialParaCenario(novoCenario, contadorBarreiraRef.current);
    estado.barreiras = [novaBarreira];
    estado.barreiraSelecionadaId = novaBarreira.id;
    estado.recomendacao = null;
    atualizarMascaraBloqueio();

    // Pré-aquece levemente o novo cenário para feedback visual imediato
    for (let k = 0; k < 24; k++) {
      executarPassoSolver(estado.solver, {
        campo: estado.campo,
        difusaoD: novosParams.difusaoD,
        fonte: novosParams.fonte,
        taxaVazamento: novosParams.taxaVazamento,
        mascaraBloqueio: mascaraBloqueioRef.current,
      });
    }

    historicoRef.current = [];
    setHistoricoFluxo([]);
    setParametros(novosParams);
    setBarreiraSelecionadaId(novaBarreira.id);
    setRecomendacao(null);
    canvasHandleRef.current?.renderizar();
    sincronizarMetricasPainel(true);
  };

  const handleAtualizarParametro = <K extends keyof ParametrosSimulacao>(
    chave: K,
    valor: ParametrosSimulacao[K]
  ) => {
    const estado = simRef.current;
    if (!estado) return;

    const novosParams = { ...estado.parametros, [chave]: valor };
    estado.parametros = novosParams;
    setParametros(novosParams);

    if (chave === 'velocidadeCampo') {
      estado.campo = construirGradeCampoVetorial(
        novosParams.cenario,
        novosParams.velocidadeCampo
      );
    }
    canvasHandleRef.current?.renderizar();
    sincronizarMetricasPainel(false);
  };

  const handleMoverFonte = useCallback(
    (ponto: Ponto2D) => {
      const estado = simRef.current;
      if (!estado) return;
      const fonteLimitada = {
        x: Math.max(0.3, Math.min(DOMAIN_LX - 0.3, ponto.x)),
        y: Math.max(-DOMAIN_HALF_H + 0.3, Math.min(DOMAIN_HALF_H - 0.3, ponto.y)),
      };
      const novosParams = { ...estado.parametros, fonte: fonteLimitada };
      estado.parametros = novosParams;
      setParametros(novosParams);
      canvasHandleRef.current?.renderizar();
    },
    []
  );

  const handleCriarBarreira = useCallback(
    (nova: Omit<Barreira, 'id' | 'nome' | 'fluxoAcumulado' | 'fluxoInstantaneo'>) => {
      const estado = simRef.current;
      if (!estado) return;
      contadorBarreiraRef.current += 1;
      const n = contadorBarreiraRef.current;
      const prefixo =
        nova.tipo === 'linha' ? 'Barreira' : nova.tipo === 'circulo' ? 'Círculo' : 'Retângulo';
      const criada: Barreira = {
        ...nova,
        id: `barreira-${n}`,
        nome: `${prefixo} ${n}`,
        fluxoAcumulado: 0,
        fluxoInstantaneo: 0,
      };
      estado.barreiras = [...estado.barreiras, criada];
      estado.barreiraSelecionadaId = criada.id;
      atualizarMascaraBloqueio();
      setBarreiraSelecionadaId(criada.id);
      setFerramenta('selecionar');
      canvasHandleRef.current?.renderizar();
      sincronizarMetricasPainel(false);
    },
    [atualizarMascaraBloqueio, sincronizarMetricasPainel]
  );

  const handleAtualizarBarreira = useCallback(
    (id: string, parcial: Partial<Barreira>) => {
      const estado = simRef.current;
      if (!estado) return;
      estado.barreiras = estado.barreiras.map((b) => (b.id === id ? { ...b, ...parcial } : b));
      atualizarMascaraBloqueio();
      canvasHandleRef.current?.renderizar();
      sincronizarMetricasPainel(false);
    },
    [atualizarMascaraBloqueio, sincronizarMetricasPainel]
  );

  const handleRemoverBarreira = useCallback(
    (id: string) => {
      const estado = simRef.current;
      if (!estado) return;
      estado.barreiras = estado.barreiras.filter((b) => b.id !== id);
      if (estado.barreiraSelecionadaId === id) {
        const proxima = estado.barreiras[0]?.id ?? null;
        estado.barreiraSelecionadaId = proxima;
        setBarreiraSelecionadaId(proxima);
      }
      atualizarMascaraBloqueio();
      canvasHandleRef.current?.renderizar();
      sincronizarMetricasPainel(false);
    },
    [atualizarMascaraBloqueio, sincronizarMetricasPainel]
  );

  const handleCriarCirculoAoRedorFonte = useCallback(() => {
    const estado = simRef.current;
    if (!estado) return;
    const { fonte } = estado.parametros;
    const cx = Math.max(2.1, Math.min(DOMAIN_LX - 2.1, fonte.x + 1.1));
    const cy = Math.max(-DOMAIN_HALF_H + 2.1, Math.min(DOMAIN_HALF_H - 2.1, fonte.y));
    handleCriarBarreira({
      tipo: 'circulo',
      cx,
      cy,
      comprimento: 3.0,
      angulo: 0,
      raio: 1.9,
      largura: 3.0,
      altura: 2.5,
      bloqueia: false,
    });
  }, [handleCriarBarreira]);

  const handleSugerirMelhorBarreira = () => {
    const estado = simRef.current;
    if (!estado) return;
    const rec = sugerirMelhorBarreira(
      estado.solver.concentracao,
      estado.campo,
      comprimentoOtimizacao,
      estado.parametros.fonte
    );
    estado.recomendacao = rec;
    setRecomendacao(rec);
    canvasHandleRef.current?.renderizar();
  };

  const handleAplicarRecomendacao = () => {
    if (!recomendacao) return;
    handleCriarBarreira({
      tipo: 'linha',
      cx: recomendacao.cx,
      cy: recomendacao.cy,
      comprimento: recomendacao.comprimento,
      angulo: recomendacao.angulo,
      raio: 1.5,
      largura: 2.5,
      altura: 2.0,
      bloqueia: true,
    });
    if (simRef.current) {
      simRef.current.recomendacao = null;
    }
    setRecomendacao(null);
    setAbaAtiva('barreiras');
  };

  const handleLimparRecomendacao = () => {
    if (simRef.current) {
      simRef.current.recomendacao = null;
    }
    setRecomendacao(null);
    canvasHandleRef.current?.renderizar();
  };

  const barreiraSelecionadaObj =
    barreirasUi.find((b) => b.id === barreiraSelecionadaId) ?? null;

  return (
    <div
      className="min-h-screen bg-[#090D14] text-slate-100 flex flex-col"
      data-sim-running={rodando ? 'true' : 'false'}
      data-scenario={parametros.cenario}
    >
      {/* Barra superior limpa: Título | Controles de execução | Painel de cálculos */}
      <header className="border-b border-slate-800/90 bg-[#0D131F]/95 px-4 lg:px-5 py-2.5">
        <div className="max-w-[1640px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Zona 1: Título único sem poluição visual */}
          <h1 className="text-base sm:text-lg font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
            Simulador de Dispersão de Poluentes
          </h1>

          {/* Zona 2: Controles de simulação */}
          <div className="flex items-center gap-2" role="toolbar" aria-label="Controles de tempo da simulação">
            <button
              type="button"
              onClick={handleAlternarRodando}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                rodando
                  ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {rodando ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  Pausar
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Iniciar
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePassoUnico}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#111824] hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <SkipForward className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              Passo a passo
            </button>

            <button
              type="button"
              onClick={handleReiniciar}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#111824] hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              Reiniciar
            </button>
          </div>

          {/* Zona 3: Ação do painel recolhível de cálculos */}
          <button
            type="button"
            aria-expanded={painelCalculosAberto}
            onClick={() => setPainelCalculosAberto((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              painelCalculosAberto
                ? 'bg-sky-500/15 border-sky-500/50 text-sky-200'
                : 'bg-[#111824] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            {painelCalculosAberto ? 'Ocultar cálculos' : 'Painel de cálculos'}
          </button>
        </div>
      </header>

      {/* Área principal responsiva */}
      <main className="flex-1 max-w-[1640px] w-full mx-auto p-3.5 lg:p-4">
        <div className="flex flex-col lg:flex-row items-start gap-3.5">
          {/* Coluna principal esquerda: Barra de ferramentas + Canvas + Gráfico + Teorema de Green */}
          <div className="flex-1 min-w-0 w-full space-y-3">
            {/* Barra de ferramentas do mapa e camadas visuais */}
            <div className="bg-[#111824] border border-slate-800/90 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5">
              {/* Ferramentas interativas no canvas */}
              <div
                className="flex flex-wrap items-center gap-1"
                role="toolbar"
                aria-label="Ferramentas de desenho no mapa"
              >
                {(
                  [
                    { id: 'selecionar', rotulo: 'Mover', icone: MousePointer2 },
                    { id: 'fonte', rotulo: 'Fonte', icone: Crosshair },
                    { id: 'barreira_linha', rotulo: 'Linha', icone: Minus },
                    { id: 'barreira_circulo', rotulo: 'Círculo', icone: Circle },
                    { id: 'barreira_retangulo', rotulo: 'Retângulo', icone: Square },
                  ] as const
                ).map((item) => {
                  const Icone = item.icone;
                  const ativo = ferramenta === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFerramenta(item.id)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        ativo
                          ? 'bg-sky-500/20 text-sky-200 border border-sky-500/50 font-medium'
                          : 'text-slate-300 hover:bg-slate-800/80 border border-transparent'
                      }`}
                    >
                      <Icone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {item.rotulo}
                    </button>
                  );
                })}
              </div>

              {/* Camadas visuais (vetores, divergente e paleta) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={mostrarVetores}
                  onClick={() => setMostrarVetores((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mostrarVetores
                      ? 'bg-slate-800 border-slate-600 text-slate-100'
                      : 'bg-transparent border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Wind className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  Setas
                </button>

                <button
                  type="button"
                  aria-pressed={mostrarDivergente}
                  onClick={() => setMostrarDivergente((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mostrarDivergente
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-200'
                      : 'bg-transparent border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                  Divergente
                </button>

                <label className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <span className="sr-only">Paleta de cores</span>
                  <select
                    aria-label="Paleta de cores da concentração"
                    value={paleta}
                    onChange={(e) => setPaleta(e.target.value as PaletaCores)}
                    className="bg-[#0B1019] border border-slate-800 rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-sky-500 cursor-pointer"
                  >
                    <option value="termica">Térmica</option>
                    <option value="verde_vermelho">Verde → Vermelho</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setAbaAtiva('otimizar');
                    handleSugerirMelhorBarreira();
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                  Sugerir barreira
                </button>
              </div>
            </div>

            {/* Canvas interativo de simulação */}
            <CanvasSimulacao
              ref={canvasHandleRef}
              simRef={simRef as React.MutableRefObject<EstadoRenderizacaoRef>}
              ferramenta={ferramenta}
              mostrarDivergente={mostrarDivergente}
              paleta={paleta}
              modo3DAtivo={parametros.modo3DAtivo}
              camadaZ={parametros.camadaZ}
              espessuraDz={parametros.espessuraDz}
              concentracaoMaxima={metricas.concentracaoMaxima}
              onMoverFonte={handleMoverFonte}
              onSelecionarBarreira={setBarreiraSelecionadaId}
              onCriarBarreira={handleCriarBarreira}
              onAtualizarBarreiraDireto={handleAtualizarBarreira}
            />

            {/* Faixa inferior de análise em tempo real: Gráfico de Fluxo + Teorema de Green */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <GraficoFluxo
                historico={historicoFluxo}
                fluxoInstantaneo={
                  barreiraSelecionadaObj
                    ? Math.abs(barreiraSelecionadaObj.fluxoInstantaneo)
                    : metricas.fluxoInstantaneoTotal
                }
                fluxoAcumulado={
                  barreiraSelecionadaObj
                    ? barreiraSelecionadaObj.fluxoAcumulado
                    : metricas.fluxoAcumuladoTotal
                }
                nomeBarreiraSelecionada={barreiraSelecionadaObj?.nome}
              />

              <CartaoTeoremaGreen
                teoremaGreen={metricas.teoremaGreen}
                onCriarCirculoAoRedorFonte={handleCriarCirculoAoRedorFonte}
              />
            </div>
          </div>

          {/* Coluna direita de controles (Cenário / Barreiras / Otimizar) */}
          <section
            aria-label="Painel de controles da simulação"
            className="w-full lg:w-[330px] shrink-0 bg-[#111824] border border-slate-800/90 rounded-lg overflow-hidden"
          >
            {/* Abas segmentadas */}
            <div
              className="grid grid-cols-3 p-1.5 gap-1 bg-[#0D131F] border-b border-slate-800/90"
              role="tablist"
              aria-label="Seções de controle"
            >
              {(
                [
                  { id: 'cenario', rotulo: 'Cenário' },
                  { id: 'barreiras', rotulo: `Barreiras (${barreirasUi.length})` },
                  { id: 'otimizar', rotulo: 'Otimizar' },
                ] as const
              ).map((aba) => {
                const ativa = abaAtiva === aba.id;
                return (
                  <button
                    key={aba.id}
                    type="button"
                    role="tab"
                    aria-selected={ativa}
                    onClick={() => setAbaAtiva(aba.id)}
                    className={`py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                      ativa
                        ? 'bg-[#192334] text-sky-200 border border-slate-700/80'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {aba.rotulo}
                  </button>
                );
              })}
            </div>

            <div className="p-4 max-h-[calc(100vh-140px)] lg:overflow-y-auto">
              {abaAtiva === 'cenario' && (
                <SeletorCenario
                  parametros={parametros}
                  onMudarCenario={handleMudarCenario}
                  onAtualizarParametro={handleAtualizarParametro}
                />
              )}

              {abaAtiva === 'barreiras' && (
                <PainelBarreiras
                  ferramenta={ferramenta}
                  onMudarFerramenta={setFerramenta}
                  barreiras={barreirasUi}
                  barreiraSelecionadaId={barreiraSelecionadaId}
                  onSelecionarBarreira={setBarreiraSelecionadaId}
                  onAtualizarBarreira={handleAtualizarBarreira}
                  onRemoverBarreira={handleRemoverBarreira}
                  onCriarCirculoAoRedorFonte={handleCriarCirculoAoRedorFonte}
                />
              )}

              {abaAtiva === 'otimizar' && (
                <PainelOtimizacao
                  comprimentoOtimizacao={comprimentoOtimizacao}
                  onMudarComprimento={setComprimentoOtimizacao}
                  recomendacao={recomendacao}
                  mostrarMapaCalorOtim={mostrarMapaCalorOtim}
                  onAlternarMapaCalorOtim={() => setMostrarMapaCalorOtim((v) => !v)}
                  onSugerirMelhorBarreira={handleSugerirMelhorBarreira}
                  onAplicarRecomendacao={handleAplicarRecomendacao}
                  onLimparRecomendacao={handleLimparRecomendacao}
                />
              )}
            </div>
          </section>

          {/* Painel lateral recolhível de cálculos e explicação matemática */}
          {painelCalculosAberto && (
            <div className="w-full lg:w-[292px] shrink-0">
              <PainelCalculos
                metricas={metricas}
                parametros={parametros}
                onFechar={() => setPainelCalculosAberto(false)}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
