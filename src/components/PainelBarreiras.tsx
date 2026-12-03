import {
  Circle,
  CircleDot,
  Minus,
  MousePointer2,
  Shield,
  Square,
  Trash2,
} from 'lucide-react';
import { Barreira, FerramentaCanvas } from '../sim/types';

interface PainelBarreirasProps {
  ferramenta: FerramentaCanvas;
  onMudarFerramenta: (f: FerramentaCanvas) => void;
  barreiras: Barreira[];
  barreiraSelecionadaId: string | null;
  onSelecionarBarreira: (id: string | null) => void;
  onAtualizarBarreira: (id: string, parcial: Partial<Barreira>) => void;
  onRemoverBarreira: (id: string) => void;
  onCriarCirculoAoRedorFonte: () => void;
}

/**
 * Painel de gerenciamento de barreiras de contenção:
 * ferramentas de desenho, propriedade de bloqueio físico, rotação/tamanho e resumo de fluxo.
 */
export function PainelBarreiras({
  ferramenta,
  onMudarFerramenta,
  barreiras,
  barreiraSelecionadaId,
  onSelecionarBarreira,
  onAtualizarBarreira,
  onRemoverBarreira,
  onCriarCirculoAoRedorFonte,
}: PainelBarreirasProps) {
  const selecionada = barreiras.find((b) => b.id === barreiraSelecionadaId) ?? null;

  const anguloGraus = selecionada
    ? Math.round((((selecionada.angulo * 180) / Math.PI) % 360 + 360) % 360)
    : 0;

  return (
    <div className="space-y-4">
      {/* Ferramentas de desenho no mapa */}
      <section aria-labelledby="titulo-ferramentas-barreira" className="space-y-2.5">
        <h2 id="titulo-ferramentas-barreira" className="text-sm font-semibold text-slate-100">
          Desenhar e editar no mapa
        </h2>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onMudarFerramenta('selecionar')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border text-xs transition-colors cursor-pointer whitespace-nowrap ${
              ferramenta === 'selecionar'
                ? 'bg-sky-500/15 border-sky-500/60 text-sky-100 font-medium'
                : 'bg-[#0D131F] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <MousePointer2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Mover / Girar
          </button>

          <button
            type="button"
            onClick={() => onMudarFerramenta('barreira_linha')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border text-xs transition-colors cursor-pointer whitespace-nowrap ${
              ferramenta === 'barreira_linha'
                ? 'bg-sky-500/15 border-sky-500/60 text-sky-100 font-medium'
                : 'bg-[#0D131F] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Minus className="w-3.5 h-3.5 shrink-0 -rotate-45" aria-hidden="true" />
            Linha reta
          </button>

          <button
            type="button"
            onClick={() => onMudarFerramenta('barreira_circulo')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border text-xs transition-colors cursor-pointer whitespace-nowrap ${
              ferramenta === 'barreira_circulo'
                ? 'bg-sky-500/15 border-sky-500/60 text-sky-100 font-medium'
                : 'bg-[#0D131F] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Circle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Círculo fechado
          </button>

          <button
            type="button"
            onClick={() => onMudarFerramenta('barreira_retangulo')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border text-xs transition-colors cursor-pointer whitespace-nowrap ${
              ferramenta === 'barreira_retangulo'
                ? 'bg-sky-500/15 border-sky-500/60 text-sky-100 font-medium'
                : 'bg-[#0D131F] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Square className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Retângulo fechado
          </button>
        </div>

        <button
          type="button"
          onClick={onCriarCirculoAoRedorFonte}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#0D131F] hover:bg-slate-800/80 border border-slate-800 text-slate-200 text-xs transition-colors cursor-pointer"
        >
          <CircleDot className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
          Adicionar círculo ao redor da fonte (Green)
        </button>
      </section>

      <hr className="border-slate-800/80" />

      {/* Inspetor da barreira selecionada */}
      {selecionada && (
        <section
          aria-labelledby="titulo-barreira-selecionada"
          className="p-3 rounded-md bg-[#0B1019] border border-sky-500/40 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 id="titulo-barreira-selecionada" className="text-xs font-semibold text-sky-200">
              {selecionada.nome}
            </h3>
            <button
              type="button"
              onClick={() => onRemoverBarreira(selecionada.id)}
              aria-label={`Remover ${selecionada.nome}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              Remover
            </button>
          </div>

          {/* Opção de barreira física bloqueante */}
          <label className="flex items-center justify-between gap-2 p-2 rounded bg-[#111824] border border-slate-800 cursor-pointer">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-200">
              <Shield
                className={`w-3.5 h-3.5 shrink-0 ${
                  selecionada.bloqueia ? 'text-amber-400' : 'text-slate-500'
                }`}
                aria-hidden="true"
              />
              Barreira bloqueia o poluente
            </span>
            <input
              type="checkbox"
              checked={selecionada.bloqueia}
              onChange={(e) =>
                onAtualizarBarreira(selecionada.id, { bloqueia: e.target.checked })
              }
              className="accent-amber-500 h-4 w-4 cursor-pointer"
            />
          </label>

          {/* Controle de ângulo para linha e retângulo */}
          {(selecionada.tipo === 'linha' || selecionada.tipo === 'retangulo') && (
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label htmlFor="slider-angulo-barreira" className="text-xs text-slate-300">
                  Rotação (ângulo)
                </label>
                <span className="text-xs font-mono tabular-nums text-sky-300">{anguloGraus}°</span>
              </div>
              <input
                id="slider-angulo-barreira"
                type="range"
                min={0}
                max={360}
                step={1}
                value={anguloGraus}
                onChange={(e) =>
                  onAtualizarBarreira(selecionada.id, {
                    angulo: (parseFloat(e.target.value) * Math.PI) / 180,
                  })
                }
                className="sim-slider w-full"
              />
            </div>
          )}

          {/* Controle de comprimento / raio / largura */}
          {selecionada.tipo === 'linha' && (
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label htmlFor="slider-comp-barreira" className="text-xs text-slate-300">
                  Comprimento
                </label>
                <span className="text-xs font-mono tabular-nums text-sky-300">
                  {selecionada.comprimento.toFixed(1)} m
                </span>
              </div>
              <input
                id="slider-comp-barreira"
                type="range"
                min={1.0}
                max={8.0}
                step={0.1}
                value={selecionada.comprimento}
                onChange={(e) =>
                  onAtualizarBarreira(selecionada.id, {
                    comprimento: parseFloat(e.target.value),
                  })
                }
                className="sim-slider w-full"
              />
            </div>
          )}

          {selecionada.tipo === 'circulo' && (
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label htmlFor="slider-raio-barreira" className="text-xs text-slate-300">
                  Raio do círculo
                </label>
                <span className="text-xs font-mono tabular-nums text-sky-300">
                  {selecionada.raio.toFixed(1)} m
                </span>
              </div>
              <input
                id="slider-raio-barreira"
                type="range"
                min={0.7}
                max={4.2}
                step={0.1}
                value={selecionada.raio}
                onChange={(e) =>
                  onAtualizarBarreira(selecionada.id, { raio: parseFloat(e.target.value) })
                }
                className="sim-slider w-full"
              />
            </div>
          )}

          {selecionada.tipo === 'retangulo' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <label htmlFor="slider-larg-ret" className="text-xs text-slate-300">
                    Largura
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-sky-300">
                    {selecionada.largura.toFixed(1)} m
                  </span>
                </div>
                <input
                  id="slider-larg-ret"
                  type="range"
                  min={1.0}
                  max={7.0}
                  step={0.1}
                  value={selecionada.largura}
                  onChange={(e) =>
                    onAtualizarBarreira(selecionada.id, { largura: parseFloat(e.target.value) })
                  }
                  className="sim-slider w-full"
                />
              </div>
              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <label htmlFor="slider-alt-ret" className="text-xs text-slate-300">
                    Altura
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-sky-300">
                    {selecionada.altura.toFixed(1)} m
                  </span>
                </div>
                <input
                  id="slider-alt-ret"
                  type="range"
                  min={1.0}
                  max={7.0}
                  step={0.1}
                  value={selecionada.altura}
                  onChange={(e) =>
                    onAtualizarBarreira(selecionada.id, { altura: parseFloat(e.target.value) })
                  }
                  className="sim-slider w-full"
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Lista de barreiras ativas */}
      <section aria-labelledby="titulo-lista-barreiras" className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h3 id="titulo-lista-barreiras" className="text-xs font-semibold text-slate-300">
            Barreiras instaladas ({barreiras.length})
          </h3>
          <span className="text-[11px] text-slate-500">Clique para editar</span>
        </div>

        {barreiras.length === 0 ? (
          <p className="text-xs text-slate-500 p-3 rounded border border-dashed border-slate-800">
            Nenhuma barreira no mapa. Escolha uma ferramenta acima e arraste sobre o mapa.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {barreiras.map((b) => {
              const ativa = b.id === barreiraSelecionadaId;
              const tipoLabel =
                b.tipo === 'linha'
                  ? 'Linha'
                  : b.tipo === 'circulo'
                    ? 'Círculo'
                    : 'Retângulo';

              return (
                <li
                  key={b.id}
                  className={`rounded-md border p-2.5 transition-colors ${
                    ativa
                      ? 'bg-sky-500/10 border-sky-500/50'
                      : 'bg-[#0D131F] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelecionarBarreira(b.id)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-medium text-slate-100 truncate">{b.nome}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {tipoLabel} · {b.bloqueia ? 'Bloqueando' : 'Permeável'}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoverBarreira(b.id)}
                      aria-label={`Remover ${b.nome}`}
                      className="p-1.5 rounded text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-2 pt-2 border-t border-slate-800/80 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                    <div>
                      <span className="text-slate-400">Φ: </span>
                      <span className="text-sky-300">{b.fluxoInstantaneo.toFixed(3)} u/s</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Acum.: </span>
                      <span className="text-amber-300">{b.fluxoAcumulado.toFixed(2)} u</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
