"use client";

import { useEffect, useRef } from "react";
import "./ForestBackground.css";
import type { ForestEngineHandle } from "./forest/types";

export interface ForestBackgroundProps {
  /** Độ nhạy tương tác gió với con trỏ (mặc định 1.15). */
  sensitivity?: number;
  /** Seed cố định giữ dáng cây đồng nhất giữa các lần tải trang. */
  seed?: number;
  /** true = nền cố định toàn viewport (position: fixed); false = vừa khít container cha. */
  fixed?: boolean;
  className?: string;
}

/**
 * Nền rừng cây tương tác chuẩn hệ màu Noctra Woods.
 * Canvas dùng pointer-events: none để không cản trở thao tác nút bấm phía trên.
 */
export function ForestBackground({
  sensitivity = 1.15,
  seed = 20261207,
  fixed = true,
  className = ""
}: ForestBackgroundProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ForestEngineHandle | null>(null);
  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    let cancelled = false;
    let idleId: number | null = null;
    let rafId = 0;

    const mount = async () => {
      const { mountForestBackground } = await import("./forest/engine");
      if (cancelled) return;
      const handle = mountForestBackground(canvas, stage, {
        sensitivity: sensitivityRef.current,
        seed,
        backdrop: backdropRef.current
      });
      engineRef.current = handle;
    };

    // Defer canvas setup until after first paint so Hero text & LCP render unobstructed.
    rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(() => { void mount(); }, { timeout: 1200 });
      } else {
        void mount();
      }
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      engineRef.current?.destroy();
      engineRef.current = null;
    };
  }, [seed]);

  useEffect(() => {
    engineRef.current?.setSensitivity(sensitivity);
  }, [sensitivity]);

  const modeClass = fixed ? "ww-forest-stage--fixed" : "ww-forest-stage--contained";
  const stageClassName = className ? `ww-forest-stage ${modeClass} ${className}` : `ww-forest-stage ${modeClass}`;

  return (
    <div ref={stageRef} className={stageClassName} data-forest-mode="live" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={backdropRef} className="ww-forest-backdrop" alt="" decoding="async" />
      <canvas ref={canvasRef} className="ww-forest-canvas" />
    </div>
  );
}

export default ForestBackground;
