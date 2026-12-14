"use client";
// Lienzo de captura de una muestra (spec 0005), portado de `LienzoCaptura` del laboratorio 05.
// Registra cada punto con su tiempo real y, con lápiz, su presión. Coordenadas en unidades de
// guía: 1 = de la línea base a la guía superior; y = 0 en la línea base, negativa hacia arriba.
import { useEffect, useRef, type RefObject } from "react";
import type {
  Dispositivo,
  Muestra,
  PuntoCaptura,
} from "@/lib/folio/styles/manuscrito";
import { cn } from "@/lib/utils";

/** Compartido por todos los lienzos de la página: con lápiz, se ignoran los toques del dedo. */
export interface EstadoPuntero {
  lapizVisto: boolean;
  ultimo?: Dispositivo;
}

/** Geometría de las guías en px CSS: G = altura de guía, yb = línea base. */
function geometria(w: number, h: number) {
  return { G: h * 0.42, yb: h * 0.75, x0: w * 0.14 };
}

const dispositivoDe = (tipo: string): Dispositivo =>
  tipo === "pen" ? "pen" : tipo === "touch" ? "touch" : "mouse";

export function Lienzo({
  muestra,
  alCambiar,
  alEmpezar,
  puntero,
  etiqueta,
  className,
  "aria-label": ariaLabel,
}: {
  muestra: Muestra | null;
  alCambiar: (m: Muestra | null) => void;
  alEmpezar?: () => void;
  puntero: RefObject<EstadoPuntero>;
  etiqueta?: string;
  className?: string;
  "aria-label": string;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  // La captura en curso vive fuera de React: cada evento del lápiz no debe re-renderizar.
  const estado = useRef({
    muestra,
    trazo: null as PuntoCaptura[] | null,
    pid: null as number | null,
    t0: 0,
    /** La muestra para la que vale `t0` (la que este lienzo emitió por última vez). */
    sesion: null as Muestra | null,
    dibujar: () => {},
    props: { alCambiar, alEmpezar, etiqueta },
  });
  useEffect(() => {
    estado.current.props = { alCambiar, alEmpezar, etiqueta };
  });

  useEffect(() => {
    estado.current.muestra = muestra;
    estado.current.dibujar();
  }, [muestra]);

  useEffect(() => {
    const c = lienzo.current!;
    const ctx = c.getContext("2d")!;
    const e = estado.current;

    const dibujar = () => {
      const [w, h] = [c.clientWidth, c.clientHeight];
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
      if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
      const g = geometria(w, h);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#fffdf8";
      ctx.fillRect(0, 0, w, h);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#c3cee6";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(4, g.yb - g.G + 0.5);
      ctx.lineTo(w - 4, g.yb - g.G + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "#7f95bf";
      ctx.beginPath();
      ctx.moveTo(4, g.yb + 0.5);
      ctx.lineTo(w - 4, g.yb + 0.5);
      ctx.stroke();
      if (e.props.etiqueta) {
        ctx.fillStyle = "#9aa3b5";
        ctx.font = `${Math.max(10, Math.round(h * 0.12))}px system-ui, sans-serif`;
        ctx.fillText(e.props.etiqueta, 5, Math.max(12, h * 0.14));
      }
      ctx.strokeStyle = "#1e2d8c";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(1.2, g.G * 0.05);
      for (const tr of e.muestra?.trazos ?? []) {
        if (tr.length === 0) continue;
        ctx.beginPath();
        ctx.moveTo(g.x0 + tr[0].x * g.G, g.yb + tr[0].y * g.G);
        if (tr.length === 1)
          ctx.lineTo(g.x0 + tr[0].x * g.G + 0.1, g.yb + tr[0].y * g.G);
        for (const q of tr) ctx.lineTo(g.x0 + q.x * g.G, g.yb + q.y * g.G);
        ctx.stroke();
      }
    };
    e.dibujar = dibujar;

    const aGuia = (ev: PointerEvent) => {
      const r = c.getBoundingClientRect();
      const g = geometria(c.clientWidth, c.clientHeight);
      return {
        x: (ev.clientX - r.left - g.x0) / g.G,
        y: (ev.clientY - r.top - g.yb) / g.G,
      };
    };
    const punto = (ev: PointerEvent) => {
      const q = aGuia(ev);
      let t = ev.timeStamp - e.t0;
      const ult = e.trazo![e.trazo!.length - 1];
      if (ult) {
        if (t < ult.t) t = ult.t;
        if (Math.abs(ult.x - q.x) < 1e-4 && Math.abs(ult.y - q.y) < 1e-4)
          return;
      }
      e.trazo!.push({
        x: q.x,
        y: q.y,
        t,
        p: ev.pointerType === "pen" ? ev.pressure : -1,
      });
    };

    let cuadro = 0;
    const abajo = (ev: PointerEvent) => {
      if (e.pid !== null) return;
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      const p = puntero.current;
      if (ev.pointerType === "pen") p.lapizVisto = true;
      // Rechazo de palma: con lápiz, la mano apoyada no escribe.
      if (ev.pointerType === "touch" && p.lapizVisto) return;
      p.ultimo = dispositivoDe(ev.pointerType);
      ev.preventDefault();
      try {
        c.setPointerCapture(ev.pointerId);
      } catch {
        // algunos navegadores no lo permiten con eventos sintéticos
      }
      e.pid = ev.pointerId;
      const previa = e.muestra;
      let trazos: PuntoCaptura[][];
      if (!previa || previa.trazos.length === 0) {
        e.t0 = ev.timeStamp;
        trazos = [];
      } else {
        if (e.sesion !== previa) {
          // Muestra de antes: el trazo nuevo sigue 250 ms después del último.
          const ult = previa.trazos[previa.trazos.length - 1];
          e.t0 = ev.timeStamp - (ult[ult.length - 1].t + 250);
        }
        trazos = [...previa.trazos];
      }
      const tipo: Dispositivo =
        ev.pointerType === "pen"
          ? "pen"
          : (previa?.tipo ?? dispositivoDe(ev.pointerType));
      e.trazo = [];
      e.muestra = { tipo, trazos: [...trazos, e.trazo] };
      punto(ev);
      e.props.alEmpezar?.();
      dibujar();
    };
    const mover = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pid) return;
      ev.preventDefault();
      // Eventos agrupados: todas las muestras del digitalizador entre dos cuadros.
      const lista = ev.getCoalescedEvents?.() ?? [];
      if (lista.length) for (const x of lista) punto(x);
      else punto(ev);
      if (!cuadro)
        cuadro = requestAnimationFrame(() => {
          cuadro = 0;
          dibujar();
        });
    };
    const arriba = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pid) return;
      e.pid = null;
      const m = e.muestra!;
      const trazos = m.trazos.filter((tr) => tr.length > 0);
      e.trazo = null;
      const nueva = trazos.length ? { ...m, trazos } : null;
      e.muestra = nueva;
      e.sesion = nueva;
      dibujar();
      e.props.alCambiar(nueva);
    };
    const menu = (ev: Event) => ev.preventDefault();

    c.addEventListener("pointerdown", abajo);
    c.addEventListener("pointermove", mover);
    c.addEventListener("pointerup", arriba);
    c.addEventListener("pointercancel", arriba);
    c.addEventListener("contextmenu", menu);
    const ro = new ResizeObserver(dibujar);
    ro.observe(c);
    dibujar();
    return () => {
      cancelAnimationFrame(cuadro);
      ro.disconnect();
      c.removeEventListener("pointerdown", abajo);
      c.removeEventListener("pointermove", mover);
      c.removeEventListener("pointerup", arriba);
      c.removeEventListener("pointercancel", arriba);
      c.removeEventListener("contextmenu", menu);
    };
  }, [puntero]);

  return (
    <canvas
      ref={lienzo}
      aria-label={ariaLabel}
      role="img"
      className={cn(
        "block touch-none select-none rounded border border-border",
        className,
      )}
    />
  );
}
