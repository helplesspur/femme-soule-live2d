type Point = readonly [number, number];

export interface MotionPart {
  id: string;
  pivot: Point;
  bounds: { x: number; y: number; w: number; h: number };
  visible: boolean;
  opacity: number;
}

export interface MotionRig {
  canvasWidth: number;
  canvasHeight: number;
  headPivot: Point;
  eyeLCenter: Point;
  eyeRCenter: Point;
  mouthCenter: Point;
  parts: Record<string, MotionPart>;
}

interface MotionPose {
  angleX: number;
  angleY: number;
  angleZ: number;
  bodyAngleX: number;
  bodyAngleZ: number;
  armR: number;
  armL: number;
  eyeBallX: number;
  eyeBallY: number;
  eyeLOpen: number;
  eyeROpen: number;
  eyeSmile: number;
  browY: number;
  starry: number;
  mouthOpen: number;
  mouthForm: number;
}

interface MotionFrame {
  now: number;
  dt: number;
  width: number;
  height: number;
  pixelRatio: number;
  zoom: number;
  panX: number;
  panY: number;
  visible: Record<string, boolean>;
  opacity: Record<string, number>;
  action?: string;
  table: boolean;
  expression: string;
  vowel: string | null;
  pose?: Partial<MotionPose>;
  face?: Partial<MotionPose>;
  pointer?: Partial<MotionPose>;
  physics: number;
  head9Axis: boolean;
}

export function createMotion(options: {
  rig: MotionRig;
  images: Record<string, HTMLImageElement>;
  extras: Record<string, HTMLImageElement>;
  ctx: CanvasRenderingContext2D;
  clipCanvas: HTMLCanvasElement;
}): { step(frame: MotionFrame): void };
