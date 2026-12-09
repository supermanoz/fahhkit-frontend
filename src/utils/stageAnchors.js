// The one place that knows where a hero stands on each stage image. Every
// number is a fraction of the stage image (W = width, H = height).
//
//  - feetX / feetY: where the hero's bottom-centre lands.
//  - heroH:         hero height as a fraction of the image height.
//  - platformW:     the rock platform's width (sizes the feet shadow).
//  - color:         tint for the feet shadow.
//
// Stages are keyed by stage; heroes without an own stage use `default`.
import stageDefault from '../assets/ui/stage/stage-default.webp'
import stageBlaze from '../assets/ui/stage/stage-blaze.webp'
import stagePhantom from '../assets/ui/stage/stage-phantom.webp'

export const STAGE_ASPECT = 1199 / 1312 // W / H of every stage image
export const SHADOW_W_OF_PLATFORM = 0.45
export const HERO_H_OF_FRAME_W = 0.65 // hero height = 0.65 * frameW
export const FEET_Y_OF_FRAME_H = 0.88 // hero feet sit 88% down the frame

export const STAGE_ANCHORS = Object.freeze({
  default: {
    src: stageDefault,
    feetX: 0.492,
    feetY: 0.718,
    heroH: 0.27,
    platformW: 0.454,
    color: '#f2c14e', // black/gold
  },
  blaze: {
    src: stageBlaze,
    feetX: 0.494,
    feetY: 0.705,
    heroH: 0.263,
    platformW: 0.442,
    color: '#ff5a2a', // red
  },
  phantom: {
    src: stagePhantom,
    feetX: 0.495,
    feetY: 0.669,
    heroH: 0.254,
    platformW: 0.428,
    color: '#b45cff', // purple
  },
})

export function getStageKey(heroName) {
  const key = typeof heroName === 'string' ? heroName.trim().toLowerCase() : ''
  return key === 'blaze' || key === 'phantom' ? key : 'default'
}

export function getStageAnchors(heroName) {
  return STAGE_ANCHORS[getStageKey(heroName)]
}

// Geometry of a stage image whose platform is `platformPx` wide, relative to
// its own top-left. `feet` is where the hero's bottom-centre stands on it.
function stageBox(anchors, platformPx) {
  const w = platformPx / anchors.platformW
  const h = w / STAGE_ASPECT
  return {
    width: w,
    height: h,
    feetX: anchors.feetX * w,
    feetY: anchors.feetY * h,
    heroH: HERO_H_OF_FRAME_W * platformPx,
    shadowW: SHADOW_W_OF_PLATFORM * platformPx,
  }
}

// A rounded hero frame (frameW x frameH): the stage image is sized so its
// platform is frameW wide, and placed so the feet land at (frameW/2,
// 0.88*frameH). The hero (height 0.65*frameW, capped so it always fits the
// frame) stands bottom-centre on that point, a shadow under it.
export function stageForFrame(anchors, frameW, frameH) {
  const platformPx = Math.min(frameW, (0.84 * frameH) / HERO_H_OF_FRAME_W)
  const b = stageBox(anchors, platformPx)
  const feet = { x: frameW / 2, y: FEET_Y_OF_FRAME_H * frameH }
  return {
    ...b,
    left: feet.x - b.feetX,
    top: feet.y - b.feetY,
    feet,
  }
}

// A stage image drawn `stageW` wide with its top-left at (left, top) (the
// podium lays stages out itself); the same hero/shadow sizes follow from it.
export function stageAt(anchors, stageW, left, top) {
  const b = stageBox(anchors, stageW * anchors.platformW)
  return {
    ...b,
    left,
    top,
    feet: { x: left + b.feetX, y: top + b.feetY },
  }
}
