import { CircleDot } from 'lucide-react';
import { ResultadoTeoremaGreen } from '../sim/types';
import { FormulaMatematica } from './FormulaMatematica';

interface CartaoTeoremaGreenProps {
  teoremaGreen: ResultadoTeoremaGreen | null;
  onCriarCirculoAoRedorFonte: () => void;
}

/**
 * Exibe a validação numérica ao vivo do Teorema de Green (forma divergente no plano)
 * quando existe ao menos uma barreira em curva fechada (círculo ou retângulo).
 */
export function CartaoTeoremaGreen({
  teoremaGreen,
  onCriarCirculoAoRedorFonte,
}: CartaoTeoremaGreenProps) {
  if (!teoremaGreen) {
    return (
      <section
        aria-labelledby="titulo-green-vazio"
        className="bg-[#111824] border border-slate-800/90 rounded-lg p-3.5 flex flex-col justify-between"
      >
        <div>
          <h2 id="titulo-green-vazio" className="text-xs font-semibold text-slate-100">
            Teorema de Green ao vivo
          </h2>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
            Desenhe uma <strong className="text-slate-200">curva fechada</strong> (círculo ou
            retângulo) no mapa para comparar em tempo real a integral de linha na borda com a
            integral dupla do divergente no interior:
          </p>
          <div className="mt-2 py-1.5 px-2.5 rounded bg-[#0B1019] border border-slate-800/80 text-center text-xs overflow-x-auto">
            <FormulaMatematica latex="\oint_{\partial\Omega} (c\mathbf{F})\cdot\mathbf{n}\,ds = \iint_{\Omega} \nabla\cdot(c\mathbf{F})\,dA" />
          </div>
        </div>

        <button
          type="button"
          onClick={onCriarCirculoAoRedorFonte}
          className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/50 text-sky-200 text-xs font-medium transition-colors cursor-pointer"
        >
          <CircleDot className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Envolver fonte com círculo fechado
        </button>
      </section>
    );
  }

  const validado = !teoremaGreen.barreiraBloqueia && teoremaGreen.diferencaPercentual < 6.0;

  return (
    <section
      aria-labelledby="titulo-green-ativo"
      className="bg-[#111824] border border-slate-800/90 rounded-lg p-3.5 flex flex-col justify-between"
    >
      <div className="flex items-baseline justify-between gap-2 mb-2.5">
        <div>
          <h2 id="titulo-green-ativo" className="text-xs font-semibold text-slate-100">
            Teorema de Green ao vivo
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Curva avaliada: {teoremaGreen.barreiraNome}
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[11px] text-slate-400">Diferença</div>
          <div
            className={`text-xs font-mono font-semibold tabular-nums ${
              teoremaGreen.barreiraBloqueia
                ? 'text-amber-300'
                : validado
                  ? 'text-emerald-400'
                  : 'text-sky-300'
            }`}
          >
            {teoremaGreen.diferencaPercentual.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* Lado esquerdo vs Lado direito lado a lado com KaTeX */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-2.5 rounded-md bg-[#0B1019] border border-slate-800/90">
          <div className="text-[11px] text-slate-400 mb-1">Integral de linha (borda)</div>
          <div className="text-xs py-1 overflow-x-auto">
            <FormulaMatematica latex="\Phi = \oint c\mathbf{F}\cdot\mathbf{n}\,ds" />
          </div>
          <div className="mt-1.5 text-base font-mono font-semibold tabular-nums text-sky-300">
            {teoremaGreen.integralLinha.toFixed(4)}
            <span className="text-[11px] font-normal text-slate-400 ml-1">u/s</span>
          </div>
        </div>

        <div className="p-2.5 rounded-md bg-[#0B1019] border border-slate-800/90">
          <div className="text-[11px] text-slate-400 mb-1">Integral dupla (interior)</div>
          <div className="text-xs py-1 overflow-x-auto">
            <FormulaMatematica latex="\iint \nabla\cdot(c\mathbf{F})\,dA" />
          </div>
          <div className="mt-1.5 text-base font-mono font-semibold tabular-nums text-emerald-300">
            {teoremaGreen.integralDupla.toFixed(4)}
            <span className="text-[11px] font-normal text-slate-400 ml-1">u/s</span>
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
        {teoremaGreen.barreiraBloqueia ? (
          <span className="text-amber-300/90">
            Barreira bloqueante ativa: a vedação física cria um degrau em c(x,y) na borda. Desative
            o bloqueio nesta curva para verificar a igualdade contínua do Teorema de Green.
          </span>
        ) : validado ? (
          <span className="text-emerald-400/90">
            ✓ Validado numericamente: a integral na fronteira e o divergente integrado na área
            concordam dentro da discretização da grade 160×100.
          </span>
        ) : (
          <span>
            Os dois valores convergem à medida que a mancha atravessa suavemente a curva fechada.
          </span>
        )}
      </p>
    </section>
  );
}
