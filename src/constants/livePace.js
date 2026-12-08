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

// Standing still vs moving is utils/runCurve.js's MOVING_SPEED_MS (0.5 m/s
// over a 10 s window) - the same call the run's moving time and splits make.

// "--" until this much run time has been tracked.
export const MIN_TRACKED_SECONDS = 15
// "--" when no moving hop in the last STOPPED_AFTER_S seconds (= stopped).
export const STOPPED_AFTER_S = 10
// Need at least this much moving time inside the window to trust a pace.
export const MIN_MOVING_SECONDS_IN_WINDOW = 5
// "--" when slower than this (min/km).
export const MAX_SHOWN_PACE_MIN_PER_KM = 20
