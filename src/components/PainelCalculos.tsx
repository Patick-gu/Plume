import { ChevronRight } from 'lucide-react';
import { MetricasPainel, ParametrosSimulacao } from '../sim/types';
import { FormulaMatematica } from './FormulaMatematica';

interface PainelCalculosProps {
  metricas: MetricasPainel;
  parametros: ParametrosSimulacao;
  onFechar: () => void;
}

/**
 * Painel lateral recolhível de cálculos vetoriais e explicação didática.
 * Apresenta a EDP de advecção-difusão, balanço de massa em tempo real (2D e 3D)
 * e notas rápidas de intuição física para estudantes de engenharia.
 */
export function PainelCalculos({ metricas, parametros, onFechar }: PainelCalculosProps) {
  return (
    <aside
      aria-label="Painel de cálculos e explicação matemática"
      className="bg-[#111824] border border-slate-800/90 rounded-lg p-4 space-y-5 h-fit"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-100">Cálculos e explicação</h2>
        <button
          type="button"
          onClick={onFechar}
          aria-label="Recolher painel de cálculos"
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Recolher
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Balanço de massa em tempo real */}
      <section aria-labelledby="titulo-balanco-massa" className="space-y-2.5">
        <h3 id="titulo-balanco-massa" className="text-xs font-semibold text-slate-300">
          Valores em tempo real
        </h3>

        <dl className="divide-y divide-slate-800/80 rounded-md bg-[#0B1019] border border-slate-800/90 text-xs">
          <div className="flex items-baseline justify-between px-3 py-2">
            <dt className="text-slate-400">Tempo simulado (t)</dt>
            <dd className="font-mono font-medium tabular-nums text-slate-100">
              {metricas.tempoSimulado.toFixed(2)} s
            </dd>
          </div>
          <div className="flex items-baseline justify-between px-3 py-2">
            <dt className="text-slate-400">Passo CFL automático (Δt)</dt>
            <dd className="font-mono tabular-nums text-slate-300">
              {(metricas.dtAtual * 1000).toFixed(2)} ms
            </dd>
          </div>
          <div className="flex items-baseline justify-between px-3 py-2">
            <dt className="text-slate-400">
              Massa na grade (<FormulaMatematica latex="\iint c\,dA" />)
            </dt>
            <dd className="font-mono font-semibold tabular-nums text-sky-300">
              {metricas.massaTotal2D.toFixed(2)} u
            </dd>
          </div>
          <div className="flex items-baseline justify-between px-3 py-2">
            <dt className="text-slate-400">Massa saída pelas bordas</dt>
            <dd className="font-mono tabular-nums text-slate-200">
              {metricas.massaSaidaBordas.toFixed(2)} u
            </dd>
          </div>
          <div className="flex items-baseline justify-between px-3 py-2">
            <dt className="text-slate-400">Massa retida por barreiras</dt>
            <dd className="font-mono font-semibold tabular-nums text-amber-300">
              {metricas.massaRetidaBarreiras.toFixed(2)} u
            </dd>
          </div>

          {parametros.modo3DAtivo && (
            <>
              <div className="flex items-baseline justify-between px-3 py-2 bg-sky-500/5">
                <dt className="text-sky-200">
                  Massa 3D (<FormulaMatematica latex="\iiint c\,dV" />)
                </dt>
                <dd className="font-mono font-semibold tabular-nums text-sky-300">
                  {metricas.massaTotal3D.toFixed(2)} u·m
                </dd>
              </div>
              <div className="flex items-baseline justify-between px-3 py-2 bg-sky-500/5">
                <dt className="text-slate-400">
                  Camada z = {(parametros.camadaZ * parametros.espessuraDz).toFixed(1)} m
                </dt>
                <dd className="font-mono tabular-nums text-slate-200">
                  {metricas.massaCamadaAtual.toFixed(2)} u ({Math.round(metricas.fatorAtenuacaoZ * 100)}%)
                </dd>
              </div>
            </>
          )}
        </dl>
      </section>

      {/* Equação de advecção-difusão */}
      <section aria-labelledby="titulo-equacao" className="space-y-2.5">
        <h3 id="titulo-equacao" className="text-xs font-semibold text-slate-300">
          Equação de advecção-difusão
        </h3>

        <div className="p-2.5 rounded-md bg-[#0B1019] border border-slate-800/90 text-center text-xs overflow-x-auto">
          <FormulaMatematica
            latex="\frac{\partial c}{\partial t} + \nabla\cdot(c\mathbf{F}) = D\nabla^2 c + S(x,y)"
            displayMode
          />
        </div>

        <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
          <li>
            <span className="font-mono text-sky-300">∂c/∂t</span> — velocidade com que a
            concentração muda em cada ponto do mapa ao longo do tempo.
          </li>
          <li>
            <span className="font-mono text-sky-300">div(c·F)</span> — transporte (advecção) do
            poluente carregado pela correnteza ou pelo vento.
          </li>
          <li>
            <span className="font-mono text-sky-300">D·∇²c</span> — espalhamento espontâneo
            (difusão) das áreas mais concentradas para as mais diluídas.
          </li>
          <li>
            <span className="font-mono text-sky-300">S(x,y)</span> — fonte contínua no ponto de
            vazamento escolhido no mapa.
          </li>
        </ul>

        {parametros.modo3DAtivo && (
          <div className="p-2.5 rounded-md bg-[#0B1019] border border-slate-800/90 space-y-1.5">
            <div className="text-[11px] text-slate-400">Integral tripla no volume (Modo 3D)</div>
            <div className="text-xs text-center overflow-x-auto">
              <FormulaMatematica
                latex="M_{3D} = \iiint_{V} c(x,y,z)\,dx\,dy\,dz \approx \sum_{k} \left(\iint c_k\,dA\right)\Delta z"
              />
            </div>
          </div>
        )}
      </section>

      <hr className="border-slate-800/80" />

      {/* Pequenos textos de apoio */}
      <section aria-labelledby="titulo-dicas" className="space-y-2">
        <h3 id="titulo-dicas" className="text-xs font-semibold text-slate-300">
          Guia rápido de cálculo vetorial
        </h3>
        <ul className="space-y-2 text-xs text-slate-400 leading-relaxed">
          <li className="p-2 rounded bg-[#0B1019] border border-slate-800/70">
            <strong className="text-slate-200 font-medium">Campo vetorial:</strong> mapa de setas
            indicando direção e velocidade da correnteza ou do vento em cada ponto.
          </li>
          <li className="p-2 rounded bg-[#0B1019] border border-slate-800/70">
            <strong className="text-slate-200 font-medium">Divergente:</strong> valores positivos
            (&gt; 0, vermelho) espalham o fluido; valores negativos (&lt; 0, azul) acumulam.
          </li>
          <li className="p-2 rounded bg-[#0B1019] border border-slate-800/70">
            <strong className="text-slate-200 font-medium">Orientação da barreira:</strong> uma
            barreira de frente (perpendicular) para a correnteza maximiza o produto escalar F·n e
            retém mais poluente.
          </li>
        </ul>
      </section>
    </aside>
  );
}
