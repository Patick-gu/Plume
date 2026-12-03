import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PontoHistoricoFluxo } from '../sim/types';

interface GraficoFluxoProps {
  historico: PontoHistoricoFluxo[];
  fluxoInstantaneo: number;
  fluxoAcumulado: number;
  nomeBarreiraSelecionada?: string;
}

/**
 * Gráfico de linha em tempo real (Recharts) exibindo a evolução do fluxo Φ(t)
 * ao longo do tempo simulado, acompanhado dos medidores instantâneo e acumulado.
 */
export function GraficoFluxo({
  historico,
  fluxoInstantaneo,
  fluxoAcumulado,
  nomeBarreiraSelecionada,
}: GraficoFluxoProps) {
  return (
    <section
      aria-labelledby="titulo-grafico-fluxo"
      className="bg-[#111824] border border-slate-800/90 rounded-lg p-3.5 flex flex-col justify-between"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
        <div>
          <h2 id="titulo-grafico-fluxo" className="text-xs font-semibold text-slate-100">
            Fluxo de poluente nas barreiras
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {nomeBarreiraSelecionada
              ? `Destaque: ${nomeBarreiraSelecionada}`
              : 'Soma de todas as barreiras ativas'}
          </p>
        </div>

        <div className="flex items-center gap-4 text-right">
          <div>
            <div className="text-[11px] text-slate-400">Fluxo atual (Φ)</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-sky-300">
              {fluxoInstantaneo.toFixed(3)}
              <span className="text-[11px] text-slate-400 font-normal ml-1">u/s</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Acumulado (∫Φ dt)</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-amber-300">
              {fluxoAcumulado.toFixed(2)}
              <span className="text-[11px] text-slate-400 font-normal ml-1">u</span>
            </div>
          </div>
        </div>
      </div>

      <div className="h-[138px] w-full min-w-0">
        {historico.length < 2 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-800 rounded">
            Aguardando amostras de fluxo...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={historico} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="tempo"
                tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                tickFormatter={(v: number) => `${v.toFixed(0)}s`}
                stroke="#334155"
                minTickGap={24}
              />
              <YAxis
                tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                tickFormatter={(v: number) => v.toFixed(1)}
                stroke="#334155"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B1019',
                  borderColor: '#334155',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontFamily: 'IBM Plex Mono',
                }}
                labelFormatter={(t) => `t = ${Number(t).toFixed(1)} s`}
                formatter={(value, name) => [
                  `${Number(Array.isArray(value) ? value[0] : (value ?? 0)).toFixed(3)} u/s`,
                  name === 'fluxoSelecionada' ? 'Barreira selecionada' : 'Fluxo total',
                ]}
              />
              <Line
                type="monotone"
                dataKey="fluxoTotal"
                name="fluxoTotal"
                stroke="#38BDF8"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              {nomeBarreiraSelecionada && (
                <Line
                  type="monotone"
                  dataKey="fluxoSelecionada"
                  name="fluxoSelecionada"
                  stroke="#F59E0B"
                  strokeWidth={1.75}
                  strokeDasharray="4 2"
                  dot={false}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="flex items-center gap-4 mt-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5 bg-sky-400" aria-hidden="true" />
          Fluxo total
        </span>
        {nomeBarreiraSelecionada && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 bg-amber-400" aria-hidden="true" />
            {nomeBarreiraSelecionada}
          </span>
        )}
      </div>
    </section>
  );
}
