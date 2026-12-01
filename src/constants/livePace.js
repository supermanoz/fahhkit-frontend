// Every knob of the live (current) pace on the run card, in one place.
// Pure numbers - utils/livePace.js does the maths, useRunTracker.js drives it.

// How often the card's distance, pace (and the notification's) refresh -
// always together, from the same snapshot.
export const LIVE_REFRESH_MS = 5000

// Rolling window over accepted GPS points: shorter when fast (pace changes
// quickly), longer when slow (fewer metres per second, more GPS noise).
export const WINDOW_FAST_S = 30
export const WINDOW_MEDIUM_S = 45
export const WINDOW_SLOW_S = 60
// Speed class, by pace (min/km): faster than FAST_BELOW is "fast", faster
// than MEDIUM_BELOW is "medium", anything slower is "slow".
export const FAST_BELOW_MIN_PER_KM = 5
export const MEDIUM_BELOW_MIN_PER_KM = 7.5

// A hop slower than this is standing still: its time is ignored, so a
// traffic-light pause does not drag the pace down.
export const MIN_MOVING_SPEED_KMH = 1

// "--" until this much run time has been tracked.
export const MIN_TRACKED_SECONDS = 15
// "--" when no moving hop in the last STOPPED_AFTER_S seconds (= stopped).
export const STOPPED_AFTER_S = 10
// Need at least this much moving time inside the window to trust a pace.
export const MIN_MOVING_SECONDS_IN_WINDOW = 5
// "--" when slower than this (min/km).
export const MAX_SHOWN_PACE_MIN_PER_KM = 20

// One refresh may move the pace at most this far from the previous one.
export const MAX_CHANGE_RATIO = 0.4
// Smoothing: share of the new value mixed into the shown pace (1 = none).
export const SMOOTHING_ALPHA = 0.5
