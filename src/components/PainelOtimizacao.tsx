import { Compass, Layers, Plus, Sparkles, X } from 'lucide-react';
import { RecomendacaoBarreira } from '../sim/types';

interface PainelOtimizacaoProps {
  comprimentoOtimizacao: number;
  onMudarComprimento: (valor: number) => void;
  recomendacao: RecomendacaoBarreira | null;
  mostrarMapaCalorOtim: boolean;
  onAlternarMapaCalorOtim: () => void;
  onSugerirMelhorBarreira: () => void;
  onAplicarRecomendacao: () => void;
  onLimparRecomendacao: () => void;
}

/**
 * Painel de recomendação automática de barreira de contenção.
 * Avalia posições e ângulos candidatos para maximizar |∫ c·F·n ds|.
 */
export function PainelOtimizacao({
  comprimentoOtimizacao,
  onMudarComprimento,
  recomendacao,
  mostrarMapaCalorOtim,
  onAlternarMapaCalorOtim,
  onSugerirMelhorBarreira,
  onAplicarRecomendacao,
  onLimparRecomendacao,
}: PainelOtimizacaoProps) {
  const anguloGraus = recomendacao
    ? Math.round((((recomendacao.angulo * 180) / Math.PI) % 180 + 180) % 180)
    : 0;

  return (
    <div className="space-y-4">
      <section aria-labelledby="titulo-otimizador" className="space-y-3">
        <div>
          <h2 id="titulo-otimizador" className="text-sm font-semibold text-slate-100">
            Recomendação automática de barreira
          </h2>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            Testa centenas de posições e orientações sobre o estado atual da mancha para encontrar
            onde uma barreira linear intercepta o maior fluxo de poluente.
          </p>
        </div>

        {/* Comprimento configurável */}
        <div>
          <div className="flex items-baseline justify-between mb-1.5">
            <label htmlFor="slider-comp-otim" className="text-xs text-slate-300">
              Comprimento fixo da barreira
            </label>
            <span className="text-xs font-mono tabular-nums text-sky-300">
              {comprimentoOtimizacao.toFixed(1)} m
            </span>
          </div>
          <input
            id="slider-comp-otim"
            type="range"
            min={1.5}
            max={6.5}
            step={0.1}
            value={comprimentoOtimizacao}
            onChange={(e) => onMudarComprimento(parseFloat(e.target.value))}
            className="sim-slider w-full"
          />
        </div>

        <button
          type="button"
          onClick={onSugerirMelhorBarreira}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
          Sugerir melhor barreira
        </button>

        {/* Mapa de calor das posições testadas */}
        <label className="flex items-center justify-between gap-2 p-2.5 rounded-md bg-[#0D131F] border border-slate-800 cursor-pointer">
          <span className="inline-flex items-center gap-2 text-xs text-slate-300">
            <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            Mapa de calor do fluxo testado
          </span>
          <input
            type="checkbox"
            checked={mostrarMapaCalorOtim}
            onChange={onAlternarMapaCalorOtim}
            disabled={!recomendacao}
            className="accent-amber-500 h-4 w-4 cursor-pointer disabled:opacity-40"
          />
        </label>
      </section>

      {recomendacao ? (
        <section
          aria-label="Resultado da recomendação"
          className="p-3.5 rounded-md bg-[#0B1019] border border-amber-500/40 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Posição ótima encontrada
            </span>
            <button
              type="button"
              onClick={onLimparRecomendacao}
              aria-label="Limpar sugestão de barreira"
              className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center bg-[#111824] rounded p-2 border border-slate-800/80">
            <div>
              <div className="text-[11px] text-slate-400">Fluxo previsto</div>
              <div className="text-xs font-mono font-semibold tabular-nums text-amber-300 mt-0.5">
                {recomendacao.fluxoPrevisto.toFixed(3)} u/s
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Centro (x, y)</div>
              <div className="text-xs font-mono tabular-nums text-slate-200 mt-0.5">
                {recomendacao.cx.toFixed(1)}, {recomendacao.cy.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Ângulo</div>
              <div className="text-xs font-mono tabular-nums text-slate-200 mt-0.5">
                {anguloGraus}°
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-300">{recomendacao.explicacao}</p>

          <button
            type="button"
            onClick={onAplicarRecomendacao}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-200 text-xs font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Instalar barreira sugerida (bloqueante)
          </button>
        </section>
      ) : (
        <div className="p-3 rounded-md bg-[#0B1019] border border-slate-800/80 text-xs text-slate-400 leading-relaxed">
          Clique em <strong className="text-slate-200">Sugerir melhor barreira</strong> para
          destacar no mapa a posição e inclinação de maior captura de poluente.
        </div>
      )}
    </div>
  );
}
