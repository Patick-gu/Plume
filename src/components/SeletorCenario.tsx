import { CENARIOS, LISTA_CENARIOS } from '../sim/campoVetorial';
import { CenarioId, ParametrosSimulacao } from '../sim/types';
import { FormulaMatematica } from './FormulaMatematica';

interface SeletorCenarioProps {
  parametros: ParametrosSimulacao;
  onMudarCenario: (cenario: CenarioId) => void;
  onAtualizarParametro: <K extends keyof ParametrosSimulacao>(
    chave: K,
    valor: ParametrosSimulacao[K]
  ) => void;
}

/**
 * Painel de seleção do campo vetorial F(x, y) e parâmetros físicos da simulação
 * (velocidade do escoamento, coeficiente de difusão D, taxa de vazamento e escala temporal).
 */
export function SeletorCenario({
  parametros,
  onMudarCenario,
  onAtualizarParametro,
}: SeletorCenarioProps) {
  const definicaoAtual = CENARIOS[parametros.cenario];

  return (
    <div className="space-y-4">
      {/* Seletor de cenários de campo vetorial */}
      <section aria-labelledby="titulo-cenario">
        <div className="flex items-baseline justify-between mb-2">
          <h2 id="titulo-cenario" className="text-sm font-semibold text-slate-100">
            Campo vetorial F(x, y)
          </h2>
          <span className="text-[11px] text-slate-400 truncate max-w-[155px]">
            {definicaoAtual.tipoPoluente}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-1" role="radiogroup" aria-label="Cenário do campo vetorial">
          {LISTA_CENARIOS.map((cen) => {
            const ativo = cen.id === parametros.cenario;
            return (
              <button
                key={cen.id}
                type="button"
                role="radio"
                aria-checked={ativo}
                onClick={() => onMudarCenario(cen.id)}
                className={`w-full text-left px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                  ativo
                    ? 'bg-sky-500/15 border-sky-500/60 text-sky-100 font-medium'
                    : 'bg-[#0D131F] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{cen.nome}</span>
                  {ativo && <span className="text-[11px] font-mono text-sky-400 shrink-0">Ativo</span>}
                </div>
              </button>
            );
          })}
        </div>

        {/* Fórmula do campo escolhido renderizada em KaTeX */}
        <div className="mt-2.5 p-2.5 rounded-md bg-[#0B1019] border border-slate-800/90">
          <div className="text-[11px] text-slate-400 mb-1">Equação do campo escolhido</div>
          <div className="py-0.5 text-center text-sm overflow-x-auto">
            <FormulaMatematica latex={definicaoAtual.formulaLatex} displayMode />
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            {definicaoAtual.descricaoSimples}
          </p>
        </div>
      </section>

      <hr className="border-slate-800/80" />

      {/* Sliders de parâmetros físicos */}
      <section aria-labelledby="titulo-parametros" className="space-y-3">
        <h3 id="titulo-parametros" className="text-sm font-semibold text-slate-100">
          Parâmetros físicos
        </h3>

        {/* Velocidade do campo v */}
        <div>
          <div className="flex items-baseline justify-between mb-1.5">
            <label htmlFor="slider-velocidade" className="text-xs text-slate-300">
              Velocidade do campo (v)
            </label>
            <span className="text-xs font-mono tabular-nums text-sky-300">
              {parametros.velocidadeCampo.toFixed(2)} m/s
            </span>
          </div>
          <input
            id="slider-velocidade"
            type="range"
            min={0.2}
            max={4.5}
            step={0.1}
            value={parametros.velocidadeCampo}
            onChange={(e) =>
              onAtualizarParametro('velocidadeCampo', parseFloat(e.target.value))
            }
            className="sim-slider w-full"
          />
        </div>

        {/* Coeficiente de difusão D */}
        <div>
          <div className="flex items-baseline justify-between mb-1.5">
            <label htmlFor="slider-difusao" className="text-xs text-slate-300">
              Coeficiente de difusão (D)
            </label>
            <span className="text-xs font-mono tabular-nums text-sky-300">
              {parametros.difusaoD.toFixed(3)} m²/s
            </span>
          </div>
          <input
            id="slider-difusao"
            type="range"
            min={0.005}
            max={0.25}
            step={0.005}
            value={parametros.difusaoD}
            onChange={(e) =>
              onAtualizarParametro('difusaoD', parseFloat(e.target.value))
            }
            className="sim-slider w-full"
          />
        </div>

        {/* Taxa de vazamento Q */}
        <div>
          <div className="flex items-baseline justify-between mb-1.5">
            <label htmlFor="slider-vazamento" className="text-xs text-slate-300">
              Taxa de vazamento (fonte)
            </label>
            <span className="text-xs font-mono tabular-nums text-sky-300">
              {parametros.taxaVazamento.toFixed(1)} u/s
            </span>
          </div>
          <input
            id="slider-vazamento"
            type="range"
            min={0.0}
            max={12.0}
            step={0.5}
            value={parametros.taxaVazamento}
            onChange={(e) =>
              onAtualizarParametro('taxaVazamento', parseFloat(e.target.value))
            }
            className="sim-slider w-full"
          />
        </div>

        {/* Velocidade da simulação */}
        <div>
          <div className="flex items-baseline justify-between mb-1.5">
            <label htmlFor="slider-vel-sim" className="text-xs text-slate-300">
              Velocidade da simulação
            </label>
            <span className="text-xs font-mono tabular-nums text-sky-300">
              {parametros.velocidadeSimulacao.toFixed(1)}x
            </span>
          </div>
          <input
            id="slider-vel-sim"
            type="range"
            min={0.2}
            max={3.0}
            step={0.1}
            value={parametros.velocidadeSimulacao}
            onChange={(e) =>
              onAtualizarParametro('velocidadeSimulacao', parseFloat(e.target.value))
            }
            className="sim-slider w-full"
          />
        </div>
      </section>

      <hr className="border-slate-800/80" />

      {/* Modo 3D simplificado (camadas em profundidade z) */}
      <section aria-labelledby="titulo-modo-3d" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 id="titulo-modo-3d" className="text-sm font-semibold text-slate-100">
              Modo 3D simplificado (camadas z)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Atenuação em profundidade e massa por integral tripla
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={parametros.modo3DAtivo}
            aria-label="Ativar modo 3D simplificado"
            onClick={() => onAtualizarParametro('modo3DAtivo', !parametros.modo3DAtivo)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              parametros.modo3DAtivo
                ? 'bg-sky-500 border-sky-400'
                : 'bg-slate-800 border-slate-700'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                parametros.modo3DAtivo ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {parametros.modo3DAtivo && (
          <div className="p-3 rounded-md bg-[#0B1019] border border-slate-800/90 space-y-2.5">
            <div className="flex items-baseline justify-between">
              <label htmlFor="slider-camada-z" className="text-xs text-slate-300">
                Profundidade / altura (camada z)
              </label>
              <span className="text-xs font-mono tabular-nums text-sky-300">
                z = {(parametros.camadaZ * parametros.espessuraDz).toFixed(1)} m (camada{' '}
                {parametros.camadaZ + 1}/{parametros.totalCamadasZ})
              </span>
            </div>
            <input
              id="slider-camada-z"
              type="range"
              min={0}
              max={parametros.totalCamadasZ - 1}
              step={1}
              value={parametros.camadaZ}
              onChange={(e) =>
                onAtualizarParametro('camadaZ', parseInt(e.target.value, 10))
              }
              className="sim-slider w-full"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-500">
              <span>Superfície (0 m)</span>
              <span>Fundo ({((parametros.totalCamadasZ - 1) * parametros.espessuraDz).toFixed(1)} m)</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
