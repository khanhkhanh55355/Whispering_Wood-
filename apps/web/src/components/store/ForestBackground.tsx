"use client";

import { useEffect, useRef } from "react";
import "./ForestBackground.css";
import { mountForestBackground } from "./forest/engine";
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
 * Nền rừng cây tương tác chuẩn hệ màu Moonlit Sanctuary.
 * Canvas dùng pointer-events: none để không cản trở thao tác nút bấm phía trên.
 */
export function ForestBackground({
  sensitivity = 1.15,
  seed = 20261207,
  fixed = true,
  className = ""
}: ForestBackgroundProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ForestEngineHandle | null>(null);
  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const handle = mountForestBackground(canvas, stage, { sensitivity: sensitivityRef.current, seed });
    engineRef.current = handle;

    return () => {
      handle.destroy();
      engineRef.current = null;
    };
  }, [seed]);

  useEffect(() => {
    engineRef.current?.setSensitivity(sensitivity);
  }, [sensitivity]);

  const modeClass = fixed ? "ww-forest-stage--fixed" : "ww-forest-stage--contained";
  const stageClassName = className ? `ww-forest-stage ${modeClass} ${className}` : `ww-forest-stage ${modeClass}`;

  return (
    <div ref={stageRef} className={stageClassName} aria-hidden="true">
      <canvas ref={canvasRef} className="ww-forest-canvas" />
    </div>
  );
}

export default ForestBackground;
