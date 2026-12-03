import { useCallback, useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { interpolarBilinear } from '../sim/campoVetorial';
import {
  amostrarPontosBarreira,
  obterExtremosLinha,
  obterVerticesRetangulo,
  pontoDentroCurvaFechada,
} from '../sim/fluxo';
import { corFluxoBarreira, LUT_PALETAS, obterGradienteCssPaleta } from '../sim/paletas';
import { EstadoSolver, fatorPerfilVertical3D } from '../sim/solver';
import {
  Barreira,
  DOMAIN_HALF_H,
  DOMAIN_LX,
  DOMAIN_LY,
  FerramentaCanvas,
  GradeCampoVetorial,
  GRID_NX,
  GRID_NY,
  PaletaCores,
  ParametrosSimulacao,
  Ponto2D,
  RecomendacaoBarreira,
} from '../sim/types';

export interface EstadoRenderizacaoRef {
  solver: EstadoSolver;
  campo: GradeCampoVetorial;
  barreiras: Barreira[];
  parametros: ParametrosSimulacao;
  recomendacao: RecomendacaoBarreira | null;
  mostrarVetores: boolean;
  mostrarDivergente: boolean;
  mostrarMapaCalorOtim: boolean;
  paleta: PaletaCores;
  barreiraSelecionadaId: string | null;
}

export interface CanvasSimulacaoHandle {
  renderizar: () => void;
}

interface CanvasSimulacaoProps {
  simRef: React.MutableRefObject<EstadoRenderizacaoRef>;
  ferramenta: FerramentaCanvas;
  mostrarDivergente: boolean;
  paleta: PaletaCores;
  modo3DAtivo: boolean;
  camadaZ: number;
  espessuraDz: number;
  concentracaoMaxima: number;
  onMoverFonte: (ponto: Ponto2D) => void;
  onSelecionarBarreira: (id: string | null) => void;
  onCriarBarreira: (nova: Omit<Barreira, 'id' | 'nome' | 'fluxoAcumulado' | 'fluxoInstantaneo'>) => void;
  onAtualizarBarreiraDireto: (id: string, parcial: Partial<Barreira>) => void;
}

type EstadoArraste =
  | { tipo: 'nenhum' }
  | { tipo: 'fonte' }
  | { tipo: 'mover_barreira'; id: string; offsetX: number; offsetY: number }
  | { tipo: 'rotacionar_linha'; id: string; extremo: 1 | 2 }
  | { tipo: 'redimensionar_circulo'; id: string }
  | { tipo: 'rotacionar_retangulo'; id: string }
  | { tipo: 'desenhar'; ferramenta: FerramentaCanvas; inicio: Ponto2D; atual: Ponto2D };

/**
 * Componente do Canvas principal de simulação (grade 160x100 via ImageData + sobreposições vetoriais).
 * Toda a renderização é acionada imperativamente pelo loop requestAnimationFrame para 60fps suaves.
 */
export const CanvasSimulacao = forwardRef<CanvasSimulacaoHandle, CanvasSimulacaoProps>(
  function CanvasSimulacao(
    {
      simRef,
      ferramenta,
      mostrarDivergente,
      paleta,
      modo3DAtivo,
      camadaZ,
      espessuraDz,
      concentracaoMaxima,
      onMoverFonte,
      onSelecionarBarreira,
      onCriarBarreira,
      onAtualizarBarreiraDireto,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const offscreenRef = useRef<HTMLCanvasElement | null>(null);
    const imageDataRef = useRef<ImageData | null>(null);
    const arrasteRef = useRef<EstadoArraste>({ tipo: 'nenhum' });
    const sondaDomRef = useRef<HTMLDivElement | null>(null);
    const ferramentaRef = useRef(ferramenta);
    ferramentaRef.current = ferramenta;

    /** Converte coordenadas físicas (x em [0, 16], y em [-5, 5]) para pixels CSS do canvas */
    const mundoParaCanvas = (x: number, y: number, w: number, h: number) => ({
      px: (x / DOMAIN_LX) * w,
      py: ((DOMAIN_HALF_H - y) / DOMAIN_LY) * h,
    });

    /** Converte evento de ponteiro para coordenadas físicas limitadas ao domínio */
    const eventoParaMundo = useCallback((e: React.PointerEvent<HTMLCanvasElement>): Ponto2D => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: DOMAIN_LX / 2, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      return {
        x: nx * DOMAIN_LX,
        y: DOMAIN_HALF_H - ny * DOMAIN_LY,
      };
    }, []);

    /** Desenha uma pequena seta direcional no canvas */
    const desenharSeta = (
      ctx: CanvasRenderingContext2D,
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      headLen: number
    ) => {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(ang - 0.52), y2 - headLen * Math.sin(ang - 0.52));
      ctx.lineTo(x2 - headLen * Math.cos(ang + 0.52), y2 - headLen * Math.sin(ang + 0.52));
      ctx.closePath();
      ctx.fill();
    };

    /** Renderiza um quadro completo no canvas (mapa de calor + camadas + vetores + barreiras) */
    const renderizar = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;

      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      // Inicializa canvas offscreen 160x100 para escrita direta via ImageData
      if (!offscreenRef.current) {
        const off = document.createElement('canvas');
        off.width = GRID_NX;
        off.height = GRID_NY;
        offscreenRef.current = off;
        const offCtx = off.getContext('2d');
        if (offCtx) {
          imageDataRef.current = offCtx.createImageData(GRID_NX, GRID_NY);
        }
      }

      const off = offscreenRef.current;
      const offCtx = off.getContext('2d');
      const imgData = imageDataRef.current;
      if (!offCtx || !imgData) return;

      const estado = simRef.current;
      const { solver, campo, barreiras, parametros, recomendacao } = estado;
      const conc = solver.concentracao;
      const lut = LUT_PALETAS[estado.paleta];
      const pixels = imgData.data;

      // Fator de atenuação vertical quando Modo 3D simplificado está ativo
      const fatorZ = parametros.modo3DAtivo
        ? fatorPerfilVertical3D(
            parametros.camadaZ,
            parametros.espessuraDz,
            parametros.difusaoD,
            solver.tempo
          )
        : 1.0;

      // Escala de visualização suave para manter boa faixa dinâmica da mancha
      const escalaMax = Math.max(1.8, Math.min(8.0, parametros.taxaVazamento * 0.75 + 1.2));
      const invEscala = 1 / escalaMax;

      const divF = campo.divF;
      const invMaxDiv = campo.maxAbsDiv > 1e-4 ? 1 / campo.maxAbsDiv : 0;
      const usarDiv = estado.mostrarDivergente && invMaxDiv > 0;

      // 1. Preenche o buffer RGBA do ImageData (160x100)
      for (let idx = 0; idx < GRID_NX * GRID_NY; idx++) {
        const cVal = conc[idx] * fatorZ;
        // Curva gama leve (0.62) destaca bordas diluídas da pluma sem saturar o núcleo
        const norm = cVal <= 0 ? 0 : Math.min(1, Math.pow(cVal * invEscala, 0.62));
        const lutIdx = Math.min(255, Math.floor(norm * 255)) * 3;

        let r = lut[lutIdx];
        let g = lut[lutIdx + 1];
        let b = lut[lutIdx + 2];

        // Mistura camada do divergente (vermelho = espalha > 0, azul = acumula < 0)
        if (usarDiv) {
          const dNorm = Math.max(-1, Math.min(1, divF[idx] * invMaxDiv));
          const mag = Math.pow(Math.abs(dNorm), 0.75);
          const alpha = mag * 0.52;
          if (dNorm > 0) {
            r = Math.round(r * (1 - alpha) + 239 * alpha);
            g = Math.round(g * (1 - alpha) + 68 * alpha);
            b = Math.round(b * (1 - alpha) + 68 * alpha);
          } else if (dNorm < 0) {
            r = Math.round(r * (1 - alpha) + 59 * alpha);
            g = Math.round(g * (1 - alpha) + 130 * alpha);
            b = Math.round(b * (1 - alpha) + 246 * alpha);
          }
        }

        const p = idx * 4;
        pixels[p] = r;
        pixels[p + 1] = g;
        pixels[p + 2] = b;
        pixels[p + 3] = 255;
      }

      offCtx.putImageData(imgData, 0, 0);

      // 2. Desenha o mapa de calor escalonado no canvas principal
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(off, 0, 0, cssW, cssH);

      // 3. Sobreposição opcional do mapa de calor do otimizador
      if (estado.mostrarMapaCalorOtim && recomendacao && recomendacao.maxFluxoMapa > 1e-6) {
        const { mapaCalor, mapaNx, mapaNy, maxFluxoMapa } = recomendacao;
        const cw = cssW / mapaNx;
        const ch = cssH / mapaNy;
        for (let j = 0; j < mapaNy; j++) {
          for (let i = 0; i < mapaNx; i++) {
            const val = mapaCalor[j * mapaNx + i] / maxFluxoMapa;
            if (val < 0.08) continue;
            const alpha = Math.min(0.42, val * 0.44);
            ctx.fillStyle = `rgba(250, 204, 21, ${alpha.toFixed(3)})`;
            ctx.fillRect(i * cw, j * ch, cw + 0.5, ch + 0.5);
          }
        }
      }

      // 4. Grade de coordenadas sutil (referência espacial em metros)
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      ctx.lineWidth = 1;
      for (let x = 2; x < DOMAIN_LX; x += 2) {
        const { px } = mundoParaCanvas(x, 0, cssW, cssH);
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, cssH);
        ctx.stroke();
      }
      for (let y = -4; y <= 4; y += 2) {
        const { py } = mundoParaCanvas(0, y, cssW, cssH);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(cssW, py);
        ctx.stroke();
      }

      // Eixo central y = 0 levemente destacado
      const { py: pyZero } = mundoParaCanvas(0, 0, cssW, cssH);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, pyZero);
      ctx.lineTo(cssW, pyZero);
      ctx.stroke();
      ctx.setLineDash([]);

      // 5. Setas esparsas do campo vetorial F(x, y)
      if (estado.mostrarVetores && campo.velocidadeMaxima > 1e-4) {
        const passoI = 8;
        const passoJ = 7;
        const maxLenPx = Math.min(cssW, cssH) * 0.044;
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
        ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
        ctx.lineWidth = 1.15;

        for (let j = 4; j < GRID_NY; j += passoJ) {
          for (let i = 4; i < GRID_NX; i += passoI) {
            const idx = j * GRID_NX + i;
            const P = campo.vx[idx];
            const Q = campo.vy[idx];
            const mag = Math.hypot(P, Q);
            if (mag < 1e-4) continue;

            const x = ((i + 0.5) / GRID_NX) * cssW;
            const y = ((j + 0.5) / GRID_NY) * cssH;
            const normMag = Math.max(0.25, mag / campo.velocidadeMaxima);
            const len = maxLenPx * normMag;
            const dx = (P / mag) * len;
            // y do canvas cresce para baixo (inverso do y físico)
            const dy = (-Q / mag) * len;

            desenharSeta(ctx, x - dx * 0.45, y - dy * 0.45, x + dx * 0.55, y + dy * 0.55, 4.2);
          }
        }
      }

      // 6. Barreira recomendada pelo otimizador (em destaque amarelo/dourado)
      if (recomendacao) {
        const half = recomendacao.comprimento * 0.5;
        const cos = Math.cos(recomendacao.angulo);
        const sin = Math.sin(recomendacao.angulo);
        const p1 = mundoParaCanvas(
          recomendacao.cx - half * cos,
          recomendacao.cy - half * sin,
          cssW,
          cssH
        );
        const p2 = mundoParaCanvas(
          recomendacao.cx + half * cos,
          recomendacao.cy + half * sin,
          cssW,
          cssH
        );

        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.32)';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.px, p1.py);
        ctx.lineTo(p2.px, p2.py);
        ctx.stroke();

        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([7, 4]);
        ctx.beginPath();
        ctx.moveTo(p1.px, p1.py);
        ctx.lineTo(p2.px, p2.py);
        ctx.stroke();
        ctx.setLineDash([]);

        // Rótulo compacto próximo à sugestão ótima
        const mid = mundoParaCanvas(recomendacao.cx, recomendacao.cy, cssW, cssH);
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        const label = 'Sugestão ótima';
        const tw = ctx.measureText(label).width;
        const bx = Math.min(cssW - tw - 16, Math.max(8, mid.px + 10));
        const by = Math.max(20, mid.py - 12);
        ctx.fillStyle = 'rgba(9, 13, 20, 0.88)';
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx - 5, by - 13, tw + 10, 18, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FEF08A';
        ctx.fillText(label, bx, by);
        ctx.restore();
      }

      // 7. Barreiras desenhadas pelo usuário (coloridas pela intensidade do fluxo + setas da normal n)
      const escalaFluxoBarreira = Math.max(2.0, parametros.taxaVazamento * 0.85);

      for (let bIdx = 0; bIdx < barreiras.length; bIdx++) {
        const b = barreiras[bIdx];
        const selecionada = b.id === estado.barreiraSelecionadaId;
        const intensidade = Math.min(1, Math.abs(b.fluxoInstantaneo) / escalaFluxoBarreira);
        const cor = corFluxoBarreira(intensidade);

        ctx.save();

        // Realce de seleção
        if (selecionada) {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.lineWidth = b.bloqueia ? 10 : 8;
          ctx.lineCap = 'round';
          desenharGeometriaBarreira(ctx, b, cssW, cssH);
        }

        // Contorno escuro fino sob a barreira para garantir contraste sobre qualquer cor da mancha
        ctx.strokeStyle = 'rgba(9, 13, 20, 0.85)';
        ctx.lineWidth = b.bloqueia ? 6.5 : 4.5;
        ctx.lineCap = 'round';
        desenharGeometriaBarreira(ctx, b, cssW, cssH);

        // Corpo da barreira (sólida grossa se bloqueia, tracejada elegante se permeável)
        ctx.strokeStyle = cor;
        ctx.lineWidth = b.bloqueia ? 3.5 : 2.3;
        if (!b.bloqueia) {
          ctx.setLineDash([6, 4]);
        }
        desenharGeometriaBarreira(ctx, b, cssW, cssH);
        ctx.setLineDash([]);

        // Pequenas setas bem espaçadas ao longo da barreira indicando a normal unitária n
        const todasAmostras = amostrarPontosBarreira(b);
        const alvoSetas = b.tipo === 'linha' ? 6 : 14;
        const passoSeta = Math.max(1, Math.floor(todasAmostras.length / alvoSetas));
        const normLenPx = 13;
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
        ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
        ctx.lineWidth = 1.3;

        for (let k = Math.floor(passoSeta / 2); k < todasAmostras.length; k += passoSeta) {
          const pt = todasAmostras[k];
          const p0 = mundoParaCanvas(pt.x, pt.y, cssW, cssH);
          const p1x = p0.px + pt.nx * normLenPx;
          const p1y = p0.py - pt.ny * normLenPx;
          desenharSeta(ctx, p0.px, p0.py, p1x, p1y, 4.2);
        }

        // Alças interativas de rotação / redimensionamento quando selecionada
        if (selecionada) {
          if (b.tipo === 'linha') {
            const { p1, p2 } = obterExtremosLinha(b);
            const c1 = mundoParaCanvas(p1.x, p1.y, cssW, cssH);
            const c2 = mundoParaCanvas(p2.x, p2.y, cssW, cssH);
            for (const c of [c1, c2]) {
              ctx.beginPath();
              ctx.arc(c.px, c.py, 5.5, 0, Math.PI * 2);
              ctx.fillStyle = '#090D14';
              ctx.fill();
              ctx.lineWidth = 2;
              ctx.strokeStyle = '#38BDF8';
              ctx.stroke();
            }
          } else if (b.tipo === 'circulo') {
            const hPt = mundoParaCanvas(b.cx + b.raio, b.cy, cssW, cssH);
            ctx.beginPath();
            ctx.arc(hPt.px, hPt.py, 5.5, 0, Math.PI * 2);
            ctx.fillStyle = '#090D14';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#38BDF8';
            ctx.stroke();
          } else {
            const verts = obterVerticesRetangulo(b);
            const hPt = mundoParaCanvas(verts[2].x, verts[2].y, cssW, cssH);
            ctx.beginPath();
            ctx.arc(hPt.px, hPt.py, 5.5, 0, Math.PI * 2);
            ctx.fillStyle = '#090D14';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#38BDF8';
            ctx.stroke();
          }
        }

        ctx.restore();
      }

      // 8. Pré-visualização de desenho em andamento (enquanto usuário arrasta)
      const arr = arrasteRef.current;
      if (arr.tipo === 'desenhar') {
        ctx.save();
        ctx.strokeStyle = '#38BDF8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);

        if (arr.ferramenta === 'barreira_linha') {
          const p1 = mundoParaCanvas(arr.inicio.x, arr.inicio.y, cssW, cssH);
          const p2 = mundoParaCanvas(arr.atual.x, arr.atual.y, cssW, cssH);
          ctx.beginPath();
          ctx.moveTo(p1.px, p1.py);
          ctx.lineTo(p2.px, p2.py);
          ctx.stroke();
        } else if (arr.ferramenta === 'barreira_circulo') {
          const c = mundoParaCanvas(arr.inicio.x, arr.inicio.y, cssW, cssH);
          const rMundo = Math.max(0.4, Math.hypot(arr.atual.x - arr.inicio.x, arr.atual.y - arr.inicio.y));
          const rPx = (rMundo / DOMAIN_LX) * cssW;
          ctx.beginPath();
          ctx.arc(c.px, c.py, rPx, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (arr.ferramenta === 'barreira_retangulo') {
          const p1 = mundoParaCanvas(arr.inicio.x, arr.inicio.y, cssW, cssH);
          const p2 = mundoParaCanvas(arr.atual.x, arr.atual.y, cssW, cssH);
          const rx = Math.min(p1.px, p2.px);
          const ry = Math.min(p1.py, p2.py);
          const rw = Math.abs(p2.px - p1.px);
          const rh = Math.abs(p2.py - p1.py);
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
        }

        ctx.restore();
      }

      // 9. Marcador da fonte de vazamento
      const fp = mundoParaCanvas(parametros.fonte.x, parametros.fonte.y, cssW, cssH);
      ctx.save();
      ctx.beginPath();
      ctx.arc(fp.px, fp.py, 9, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(fp.px, fp.py, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();

      // Mira fina da fonte
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fp.px - 13, fp.py);
      ctx.lineTo(fp.px - 6, fp.py);
      ctx.moveTo(fp.px + 6, fp.py);
      ctx.lineTo(fp.px + 13, fp.py);
      ctx.moveTo(fp.px, fp.py - 13);
      ctx.lineTo(fp.px, fp.py - 6);
      ctx.moveTo(fp.px, fp.py + 6);
      ctx.lineTo(fp.px, fp.py + 13);
      ctx.stroke();

      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
      ctx.fillText('Fonte', fp.px + 12, fp.py - 8);
      ctx.restore();

      // 10. Etiquetas discretas dos eixos físicos com fundo de alto contraste
      ctx.save();
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      const labelsEixo = [
        { texto: 'y = +5m', x: 8, y: 16 },
        { texto: 'y = -5m', x: 8, y: cssH - 8 },
        { texto: 'x = 16m', x: cssW - 54, y: cssH - 8 },
      ];
      for (const lbl of labelsEixo) {
        const w = ctx.measureText(lbl.texto).width;
        ctx.fillStyle = 'rgba(9, 13, 20, 0.78)';
        ctx.fillRect(lbl.x - 4, lbl.y - 10, w + 8, 13);
        ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
        ctx.fillText(lbl.texto, lbl.x, lbl.y);
      }
      ctx.restore();

      ctx.restore();
    }, [simRef]);

    /** Auxiliar de desenho da geometria da barreira */
    const desenharGeometriaBarreira = (
      ctx: CanvasRenderingContext2D,
      b: Barreira,
      w: number,
      h: number
    ) => {
      if (b.tipo === 'linha') {
        const { p1, p2 } = obterExtremosLinha(b);
        const c1 = mundoParaCanvas(p1.x, p1.y, w, h);
        const c2 = mundoParaCanvas(p2.x, p2.y, w, h);
        ctx.beginPath();
        ctx.moveTo(c1.px, c1.py);
        ctx.lineTo(c2.px, c2.py);
        ctx.stroke();
      } else if (b.tipo === 'circulo') {
        const c = mundoParaCanvas(b.cx, b.cy, w, h);
        const rPx = (b.raio / DOMAIN_LX) * w;
        ctx.beginPath();
        ctx.arc(c.px, c.py, rPx, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const verts = obterVerticesRetangulo(b);
        const pts = verts.map((v) => mundoParaCanvas(v.x, v.y, w, h));
        ctx.beginPath();
        ctx.moveTo(pts[0].px, pts[0].py);
        ctx.lineTo(pts[1].px, pts[1].py);
        ctx.lineTo(pts[2].px, pts[2].py);
        ctx.lineTo(pts[3].px, pts[3].py);
        ctx.closePath();
        ctx.stroke();
      }
    };

    useImperativeHandle(ref, () => ({ renderizar }), [renderizar]);

    // Garante re-renderização ao redimensionar a janela
    useEffect(() => {
      const handleResize = () => renderizar();
      window.addEventListener('resize', handleResize);
      return () => window.removeEventListener('resize', handleResize);
    }, [renderizar]);

    /** Calcula distância de um ponto (x, y) a um segmento AB */
    const distPontoSegmento = (px: number, py: number, a: Ponto2D, b: Ponto2D): number => {
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const len2 = abx * abx + aby * aby;
      if (len2 < 1e-8) return Math.hypot(px - a.x, py - a.y);
      const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / len2));
      return Math.hypot(px - (a.x + t * abx), py - (a.y + t * aby));
    };

    const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = eventoParaMundo(e);
      const estado = simRef.current;
      const tool = ferramentaRef.current;

      if (tool === 'fonte') {
        onMoverFonte(pt);
        arrasteRef.current = { tipo: 'fonte' };
        return;
      }

      if (
        tool === 'barreira_linha' ||
        tool === 'barreira_circulo' ||
        tool === 'barreira_retangulo'
      ) {
        arrasteRef.current = {
          tipo: 'desenhar',
          ferramenta: tool,
          inicio: pt,
          atual: pt,
        };
        return;
      }

      // Modo 'selecionar': verifica alças da barreira selecionada, depois fonte, depois corpo de barreiras
      const sel = estado.barreiras.find((b) => b.id === estado.barreiraSelecionadaId);
      if (sel) {
        if (sel.tipo === 'linha') {
          const { p1, p2 } = obterExtremosLinha(sel);
          if (Math.hypot(pt.x - p1.x, pt.y - p1.y) < 0.45) {
            arrasteRef.current = { tipo: 'rotacionar_linha', id: sel.id, extremo: 1 };
            return;
          }
          if (Math.hypot(pt.x - p2.x, pt.y - p2.y) < 0.45) {
            arrasteRef.current = { tipo: 'rotacionar_linha', id: sel.id, extremo: 2 };
            return;
          }
        } else if (sel.tipo === 'circulo') {
          if (Math.hypot(pt.x - (sel.cx + sel.raio), pt.y - sel.cy) < 0.45) {
            arrasteRef.current = { tipo: 'redimensionar_circulo', id: sel.id };
            return;
          }
        } else if (sel.tipo === 'retangulo') {
          const verts = obterVerticesRetangulo(sel);
          if (Math.hypot(pt.x - verts[2].x, pt.y - verts[2].y) < 0.45) {
            arrasteRef.current = { tipo: 'rotacionar_retangulo', id: sel.id };
            return;
          }
        }
      }

      // Hit-test na fonte de vazamento
      const distFonte = Math.hypot(
        pt.x - estado.parametros.fonte.x,
        pt.y - estado.parametros.fonte.y
      );
      if (distFonte < 0.5) {
        arrasteRef.current = { tipo: 'fonte' };
        return;
      }

      // Hit-test no corpo das barreiras (da última desenhada para a primeira)
      for (let k = estado.barreiras.length - 1; k >= 0; k--) {
        const b = estado.barreiras[k];
        let atingiu = false;
        if (b.tipo === 'linha') {
          const { p1, p2 } = obterExtremosLinha(b);
          atingiu = distPontoSegmento(pt.x, pt.y, p1, p2) < 0.42;
        } else if (b.tipo === 'circulo') {
          const d = Math.hypot(pt.x - b.cx, pt.y - b.cy);
          atingiu = Math.abs(d - b.raio) < 0.45 || d < b.raio;
        } else {
          atingiu = pontoDentroCurvaFechada(b, pt.x, pt.y);
        }

        if (atingiu) {
          onSelecionarBarreira(b.id);
          arrasteRef.current = {
            tipo: 'mover_barreira',
            id: b.id,
            offsetX: pt.x - b.cx,
            offsetY: pt.y - b.cy,
          };
          return;
        }
      }

      // Clique em espaço vazio: move a fonte diretamente se quiser ou apenas deseleciona
      onSelecionarBarreira(null);
    };

    const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const pt = eventoParaMundo(e);
      const estado = simRef.current;

      // Atualiza sonda de inspeção (coordenadas, c, |F|, div F) direto no DOM sem re-render React
      if (sondaDomRef.current) {
        const cVal = interpolarBilinear(estado.solver.concentracao, pt.x, pt.y);
        const P = interpolarBilinear(estado.campo.vx, pt.x, pt.y);
        const Q = interpolarBilinear(estado.campo.vy, pt.x, pt.y);
        const div = interpolarBilinear(estado.campo.divF, pt.x, pt.y);
        const magF = Math.hypot(P, Q);
        sondaDomRef.current.textContent = `x=${pt.x.toFixed(1)}m · y=${pt.y.toFixed(1)}m · c=${cVal.toFixed(2)} · |F|=${magF.toFixed(2)} m/s · div(F)=${div >= 0 ? '+' : ''}${div.toFixed(2)}`;
      }

      const arr = arrasteRef.current;
      if (arr.tipo === 'nenhum') return;

      if (arr.tipo === 'fonte') {
        onMoverFonte(pt);
        return;
      }

      if (arr.tipo === 'mover_barreira') {
        onAtualizarBarreiraDireto(arr.id, {
          cx: Math.max(0.4, Math.min(DOMAIN_LX - 0.4, pt.x - arr.offsetX)),
          cy: Math.max(-DOMAIN_HALF_H + 0.4, Math.min(DOMAIN_HALF_H - 0.4, pt.y - arr.offsetY)),
        });
        return;
      }

      if (arr.tipo === 'rotacionar_linha') {
        const b = estado.barreiras.find((item) => item.id === arr.id);
        if (!b) return;
        const dx = pt.x - b.cx;
        const dy = pt.y - b.cy;
        const novoComp = Math.max(1.0, Math.min(8.0, Math.hypot(dx, dy) * 2));
        let novoAng = Math.atan2(dy, dx);
        if (arr.extremo === 1) novoAng += Math.PI;
        onAtualizarBarreiraDireto(arr.id, { comprimento: novoComp, angulo: novoAng });
        return;
      }

      if (arr.tipo === 'redimensionar_circulo') {
        const b = estado.barreiras.find((item) => item.id === arr.id);
        if (!b) return;
        const novoRaio = Math.max(0.7, Math.min(4.2, Math.hypot(pt.x - b.cx, pt.y - b.cy)));
        onAtualizarBarreiraDireto(arr.id, { raio: novoRaio });
        return;
      }

      if (arr.tipo === 'rotacionar_retangulo') {
        const b = estado.barreiras.find((item) => item.id === arr.id);
        if (!b) return;
        const baseAng = Math.atan2(b.altura, b.largura);
        const novoAng = Math.atan2(pt.y - b.cy, pt.x - b.cx) - baseAng;
        onAtualizarBarreiraDireto(arr.id, { angulo: novoAng });
        return;
      }

      if (arr.tipo === 'desenhar') {
        arr.atual = pt;
        renderizar();
      }
    };

    const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      const arr = arrasteRef.current;
      arrasteRef.current = { tipo: 'nenhum' };

      if (arr.tipo === 'desenhar') {
        const { inicio, atual, ferramenta: f } = arr;
        if (f === 'barreira_linha') {
          const dist = Math.hypot(atual.x - inicio.x, atual.y - inicio.y);
          const comp = dist < 0.4 ? 3.2 : Math.min(8.0, dist);
          const ang = dist < 0.4 ? Math.PI / 2 : Math.atan2(atual.y - inicio.y, atual.x - inicio.x);
          onCriarBarreira({
            tipo: 'linha',
            cx: (inicio.x + atual.x) * 0.5,
            cy: (inicio.y + atual.y) * 0.5,
            comprimento: comp,
            angulo: ang,
            raio: 1.5,
            largura: 2.5,
            altura: 2.0,
            bloqueia: false,
          });
        } else if (f === 'barreira_circulo') {
          const dist = Math.hypot(atual.x - inicio.x, atual.y - inicio.y);
          const raio = dist < 0.4 ? 1.8 : Math.max(0.7, Math.min(4.2, dist));
          onCriarBarreira({
            tipo: 'circulo',
            cx: inicio.x,
            cy: inicio.y,
            comprimento: 3.0,
            angulo: 0,
            raio,
            largura: 2.5,
            altura: 2.0,
            bloqueia: false,
          });
        } else if (f === 'barreira_retangulo') {
          const w = Math.abs(atual.x - inicio.x);
          const h = Math.abs(atual.y - inicio.y);
          const largura = w < 0.4 ? 3.0 : Math.max(1.0, Math.min(7.0, w));
          const altura = h < 0.4 ? 2.4 : Math.max(1.0, Math.min(7.0, h));
          onCriarBarreira({
            tipo: 'retangulo',
            cx: w < 0.4 ? inicio.x : (inicio.x + atual.x) * 0.5,
            cy: h < 0.4 ? inicio.y : (inicio.y + atual.y) * 0.5,
            comprimento: 3.0,
            angulo: 0,
            raio: 1.5,
            largura,
            altura,
            bloqueia: false,
          });
        }
        renderizar();
      }
    };

    const cursorClass =
      ferramenta === 'selecionar' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair';

    return (
      <div className="space-y-2">
        {/* Palco do canvas 16:10 (corresponde exatamente às células quadradas 160x100) */}
        <div className="relative rounded-lg overflow-hidden border border-slate-800 bg-[#090D14]">
          <canvas
            ref={canvasRef}
            data-testid="canvas-simulacao"
            aria-label="Mapa interativo de dispersão de poluentes"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className={`block w-full aspect-[16/10] touch-none select-none ${cursorClass}`}
          />

          {/* Indicador de camada 3D quando modo 3D simplificado está ativo */}
          {modo3DAtivo && (
            <div className="pointer-events-none absolute top-2.5 left-2.5 px-2.5 py-1 rounded bg-[#090D14]/85 border border-sky-500/40 text-[11px] font-mono text-sky-200">
              Corte 3D · z = {(camadaZ * espessuraDz).toFixed(1)} m
            </div>
          )}

          {/* Sonda ao vivo das coordenadas e grandezas sob o cursor */}
          <div
            ref={sondaDomRef}
            className="pointer-events-none absolute top-2.5 right-2.5 px-2.5 py-1 rounded bg-[#090D14]/85 border border-slate-800 text-[11px] font-mono tabular-nums text-slate-300 hidden sm:block"
          >
            Passe o cursor no mapa para inspecionar c(x,y) e F(x,y)
          </div>
        </div>

        {/* Barra de legendas das escalas de cor (concentração e divergente) */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-1 text-[11px] text-slate-400">
          {/* Legenda da concentração */}
          <div className="flex items-center gap-2.5 min-w-[210px]">
            <span className="text-slate-300 font-medium shrink-0">Concentração c(x,y)</span>
            <span className="font-mono tabular-nums">0</span>
            <div
              className="h-2.5 w-28 sm:w-36 rounded-sm border border-slate-700/80"
              style={{ background: obterGradienteCssPaleta(paleta) }}
              aria-hidden="true"
            />
            <span className="font-mono tabular-nums">
              {Math.max(1.0, concentracaoMaxima).toFixed(1)} u/m²
            </span>
          </div>

          {/* Legenda do divergente quando a camada está ativa */}
          {mostrarDivergente && (
            <div className="flex items-center gap-2.5">
              <span className="text-slate-300 font-medium shrink-0">Divergente div(F)</span>
              <span className="text-blue-400 font-mono">− acumula</span>
              <div
                className="h-2.5 w-24 rounded-sm border border-slate-700/80"
                style={{
                  background:
                    'linear-gradient(to right, #3B82F6 0%, #1E293B 50%, #EF4444 100%)',
                }}
                aria-hidden="true"
              />
              <span className="text-rose-400 font-mono">+ espalha</span>
            </div>
          )}

          {/* Legenda da cor do fluxo nas barreiras */}
          <div className="flex items-center gap-2">
            <span className="text-slate-300 font-medium">Fluxo na barreira</span>
            <div
              className="h-2 w-16 rounded-sm"
              style={{
                background: 'linear-gradient(to right, #38BDF8 0%, #F59E0B 50%, #EF4444 100%)',
              }}
              aria-hidden="true"
            />
            <span className="text-slate-400">baixo → alto</span>
          </div>
        </div>
      </div>
    );
  }
);
