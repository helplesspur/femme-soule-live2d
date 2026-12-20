import { createStageLayer } from '../../engine/stageLayer';
import type { StageMotion, StageMotionFrame } from '../stageMotion';
import { createMotion, type MotionRig } from './motion.js';

export async function loadStageMotion(canvas: HTMLCanvasElement, assetBase: string, signal: AbortSignal): Promise<StageMotion> {
  const base = assetBase + '/motion/';
  const response = await fetch(base + 'rig.json', { signal });
  if (!response.ok) throw new Error('Unable to load character motion rig');
  const rig: MotionRig = await response.json();
  const extraIds = ['bar_table', 'peek_0', 'peek_1', 'peek_2'];
  const loadImages = async (ids: string[]) => Object.fromEntries(await Promise.all(ids.map(async (id) => {
    const image = new Image();
    image.src = base + id + '.webp';
    await image.decode();
    return [id, image] as const;
  })));
  const [images, extras] = await Promise.all([loadImages(Object.keys(rig.parts)), loadImages(extraIds)]);
  signal.throwIfAborted();

  const surface = document.createElement('canvas');
  const clipCanvas = document.createElement('canvas');
  clipCanvas.width = rig.canvasWidth;
  clipCanvas.height = rig.canvasHeight;
  const ctx = surface.getContext('2d');
  const gl = canvas.getContext('webgl2');
  if (!ctx || !gl) throw new Error('Unable to initialize character motion');
  const layer = createStageLayer(gl);
  const motion = createMotion({ rig, images, extras, ctx, clipCanvas });
  let actionRevision = -1;
  let lastActionId: string | undefined;
  let motionTime = 0;
  const visible: Record<string, boolean> = {};
  const opacity: Record<string, number> = {};
  const isFaceFeature = (id: string) => /^(?:nose$|brow_|eye_|mouth_)/.test(id);

  return {
    mapCursor(params, { x, y }, eyesOnly) {
      params.ParamEyeBallX = Math.max(-1, Math.min(1, x * 1.15));
      params.ParamEyeBallY = Math.max(-1, Math.min(1, y * 1.1));
      if (eyesOnly) return;
      params.ParamAngleX = x * 28;
      params.ParamAngleY = y * 26;
      params.ParamAngleZ = x * 8;
      params.ParamBodyAngleZ = x * 5.5;
    },
    mapHeadDirection(angles) {
      const { ParamAngleX: yaw, ParamAngleY: pitch } = angles;
      return {
        ...angles,
        ParamAngleZ: yaw * 0.16,
        ParamBodyAngleZ: yaw * 0.1,
        ParamEyeBallX: (yaw / 30) * 0.72,
        ParamEyeBallY: (pitch / 30) * 0.62,
      };
    },
    draw(frame: StageMotionFrame) {
      const { actionId, expressionId, params, view, homeView, mode, vowel } = frame;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height || !canvas.width || !canvas.height) return;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(width * pixelRatio);
      const ph = Math.round(height * pixelRatio);
      if (surface.width !== pw || surface.height !== ph) {
        surface.width = pw;
        surface.height = ph;
      }
      const actionChanged = lastActionId !== actionId || actionRevision !== frame.actionRevision;
      lastActionId = actionId;
      actionRevision = frame.actionRevision;
      motionTime += Math.max(.001, frame.dt) * 1000;
      const neutral = expressionId === 'default';
      const faceOverride = !neutral && !['happy','happy-xd','surprised','disgust','craving','starry','wink','pout'].includes(expressionId);
      const liveFace = mode === 'webcam' || mode === 'demo';
      const useVowel = vowel && vowel !== 'REST';
      const idle = !actionId || actionId === 'idle';
      const manualPose = mode === 'manual' && (idle || frame.manualHeadOverride);
      const trackedPose = liveFace || mode === 'gyro';
      for (const [id, part] of Object.entries(rig.parts)) {
        const base = frame.baseParts[id];
        const effective = frame.parts[id];
        // Face overlays are composited by the character — the live facial layers stay available
        // for vowels even while the selected overlay is present in the inspector.
        const state = useVowel && isFaceFeature(id) ? base : effective;
        visible[id] = frame.layerOverrides[id] ?? state?.visible ?? part.visible;
        opacity[id] = state?.opacity ?? part.opacity;
      }
      motion.step({
        now: motionTime,
        dt: Math.max(.001, frame.dt), width, height, pixelRatio, visible, opacity,
        action: actionChanged ? (actionId ?? 'idle').replaceAll('-', '_') : undefined,
        table: frame.parts.bar_table?.visible === true,
        expression: expressionId,
        vowel: useVowel ? vowel : null,
        zoom: frame.useStudioFraming ? view.zoom / homeView.zoom : view.zoom,
        panX: (view.panX - (frame.useStudioFraming ? homeView.panX : 0)) * width / 2,
        panY: -(view.panY - (frame.useStudioFraming ? homeView.panY : 0)) * height / 2,
        physics: frame.physics,
        head9Axis: view.head9AxisEnabled !== false,
        pose: trackedPose || manualPose ? {
          angleX: params.ParamAngleX,
          angleY: params.ParamAngleY,
          angleZ: params.ParamAngleZ, bodyAngleX: params.ParamBodyAngleX, bodyAngleZ: params.ParamBodyAngleZ,
          armR: params.ParamArmR, armL: params.ParamArmL,
        } : undefined,
        pointer: mode === 'cursor' || trackedPose || manualPose ? {
          ...(mode === 'cursor' && idle ? {
            angleX: params.ParamAngleX, angleY: params.ParamAngleY,
            angleZ: params.ParamAngleZ, bodyAngleZ: params.ParamBodyAngleZ,
          } : {}),
          eyeBallX: params.ParamEyeBallX, eyeBallY: params.ParamEyeBallY,
        } : undefined,
        face: liveFace || faceOverride || useVowel ? {
          ...(liveFace || faceOverride ? {
            eyeLOpen: params.ParamEyeLOpen, eyeROpen: params.ParamEyeROpen,
            eyeSmile: (params.ParamEyeLSmile + params.ParamEyeRSmile) / 2,
            browY: (params.ParamBrowLY + params.ParamBrowRY) / 2,
            starry: params.ParamEyeStarry,
          } : {}),
          mouthOpen: params.ParamMouthOpenY, mouthForm: params.ParamMouthForm,
        } : undefined,
      });
      layer.draw(surface);
    },
    dispose: layer.dispose,
  };
}
