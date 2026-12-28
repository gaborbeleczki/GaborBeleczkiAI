/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Version of the 3D assets, appended to their URLs (see vite.config.ts). */
  readonly VITE_ASSET_V: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'virtual:portfolio-game' {
  /** one of the five duties the portfolio page plays its game with */
  export interface PortfolioDuty {
    n: string;
    t: string;
    s: string;
    d: string;
  }
  export interface RoleGameApi {
    start(): void;
    resume(): void;
    pause(): void;
    restart(): void;
    press(k: 'left' | 'right' | 'jump' | 'run', down: boolean): void;
    reveal(): void;
    destroy(): void;
  }
  export interface RoleGameStats {
    got: number;
    coins: number;
    stomps: number;
    time: string;
  }
  export interface RoleGameOptions {
    duties: PortfolioDuty[];
    reduce?: boolean;
    keyTarget: EventTarget & { focus(o?: FocusOptions): void; contains(n: Node | null): boolean };
    hudRoot?: ParentNode | null;
    onCollect?(i: number): void;
    onPhase?(phase: string, stats: RoleGameStats): void;
  }
  /** the game's own mount(), exactly as the portfolio ships it (null if it could not be read) */
  export const mount: ((host: HTMLElement, opts: RoleGameOptions) => RoleGameApi) | null;
  export const portfolioDuties: PortfolioDuty[];
  export const portfolioGame: { ok: boolean; sha?: string; bytes?: number; from?: string; reason?: string };
}
