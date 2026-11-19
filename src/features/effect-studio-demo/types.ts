export type DemoObjectKind = 'ally' | 'enemy' | 'ball' | 'arrow' | 'zone';

export interface EffectConfig {
  highlight: boolean;
  color: string;
  scale: number;
  blink: boolean;
  opacity: number;
}

export interface DemoObject {
  id: string;
  label: string;
  kind: DemoObjectKind;
  x: number;
  y: number;
  endX?: number;
  endY?: number;
  width?: number;
  height?: number;
  effect: EffectConfig;
}

export interface DemoSlide {
  id: string;
  title: string;
  durationSec: number;
  objects: DemoObject[];
}
