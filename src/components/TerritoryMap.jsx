/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  memo,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { IconCrosshairs } from './GameIcons'
import { MapCompass, MapRotationController, RotationHint } from './MapRotation'
import { useRotateWhileRunning } from '../utils/mapRotationSetting'
import { MAP_ROTATION_ENABLED } from '../config/features'
import { useMapDebug } from '../utils/mapDebug'
import MapDebugPanel from './MapDebugPanel'
import MapAttribution from './MapAttribution'
import { mapConfig } from '../config/mapProvider'
import { nextSpriteFacing } from '../utils/spriteFacing'
import { openExternal } from '../utils/externalLink'
import {
  FIT_MAX_ZOOM,
  fitPadding,
  focusRings,
  ringsBounds,
  ringsSignature,
  unwrapRings,
} from '../utils/territoryFit'
import {
  MapContainer,
  Polygon,
  Polyline,
  Marker,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import L from 'leaflet'
import { Map as MapLibreMap, addProtocol, setWorkerUrl } from 'maplibre-gl'
import '@maplibre/maplibre-gl-leaflet'
import { createRolloutShade } from '../utils/rolloutShade'

// maplibre-gl resolves its worker script relative to wherever Vite's
// production build happens to place its own chunk, and that chunk isn't
// next to the worker file it needs (nor the "maplibre-gl-shared.mjs"
// helper the worker itself imports) — every request 404s and, since
// Netlify's SPA rewrite catches the missing path, comes back as text/html
// instead of a real 404, so the basemap silently never renders, leaving
// just the polygons/markers on a blank background. The vite.config.js
// `copyMaplibreWorker` plugin copies both files verbatim into
// public/mlgl (so their relative import of each other still resolves) —
// this just has to point maplibre-gl at the copy before it creates one.
setWorkerUrl(`${import.meta.env.BASE_URL}mlgl/maplibre-gl-worker.mjs`)
// Map data is saved as the player views it, so the area they have seen still
// draws offline (utils/mapCache.js).
registerMapCache(addProtocol)
const mapTransformRequest = cachedTransformRequest(mapConfig.transformRequest)
import {
  OFFLINE_BASEMAP_STYLE,
  cachedTransformRequest,
  registerMapCache,
} from '../utils/mapCache'
import {
  PLAYER_COLOR,
  mergeTouchingParcels,
  polygonAreaSqMeters,
} from '../utils/territoryGame'
import { haversineDistance } from '../utils/run'
import {
  GLOBE_ENTER_ZOOM,
  GLOBE_EXIT_ZOOM,
  GLOBE_MAX_PIXEL_RATIO,
  GLOBE_TILE_CACHE,
  GLOBE_FADE_MS,
  GLOBE_RUN_MIN_ZOOM,
  isGlobeAllowed,
} from '../utils/globeZoom'
import { logEvent } from '../utils/crashLog'
import ErrorBoundary from './ErrorBoundary'
import { isLowMemory, useLowMemory } from '../utils/memoryPressure'
import { mapPixelRatio } from '../utils/devicePerf'
import { useDebugFlag, useDebugFlags } from '../utils/mapDebugFlags'
import {
  afterZoomSettled,
  beginZoom,
  endZoom,
  isZooming,
  onZoomSettled,
  throttleFrame,
  ZOOM_SETTLE_MS,
} from '../utils/mapZoomGate'
import { updateSessionSnapshot } from '../utils/sessionSnapshot'
import { gpsFeedStats, subscribeFixes } from '../utils/gpsFeed'
import { jumpToPlayer, latestRunPosition } from '../game/mapCamera'
import {
  collectMapStats,
  isMapStatsEnabled,
  recordMapStats,
  registerGlMap,
  getGlMap,
} from '../utils/mapStats'
import { selectTerritories } from '../utils/territoryView'
import { loadMapView, saveMapView } from '../utils/mapViewMemory'
import { heapMB, recordMapBreadcrumb } from '../utils/mapBreadcrumb'
import { useMinuteNow } from '../hooks/useShieldClock'
// Same fallback image GamePage.jsx uses (its own defaultAvatarImage) - this
// used to be a different local avatar (Wind), so a broken avatarSrc (e.g.
// the account's equipped Hero's assetUrl 404ing) showed one character on
// the map and a different one in the Me panel instead of matching.
import defaultAvatarImage from '../assets/avatars/blaze.png'
import { getHero } from '../utils/heroManifest'
import TerritoryReveal from './TerritoryReveal'
import { dedupeRings, drawPolygons } from '../utils/parcelGeometry'
import AnimatedSprite from './AnimatedSprite'
import 'leaflet/dist/leaflet.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import './TerritoryMap.css'
import { isAppActive, onAppActivityChange } from '../utils/appActivity'
import {
  buildPickIndex,
  choosePick,
  containsPoint,
  metersPerPixel,
  nestedRings,
  pickTerritories,
} from '../utils/territoryPicker'

// A free, keyless vector basemap (OpenFreeMap) instead of a raster tile
// provider — lets us drop most text/icon labels ourselves, keeping only
// major place names (see hideSymbolLayers below), rather than hoping a
// provider ships a labels-optional raster variant with global coverage
// and the specific big-places-only cut we want. Fallback only - GamePage.jsx
// always passes mapStyleUrl (see constants/mapStyles.js, MAP_STYLES[0] is
// the actual default, currently "Positron").
const BASEMAP_STYLE_URL = mapConfig.defaultStyleUrl

// OpenMapTiles-schema styles put every label AND every POI icon on "symbol"
// type layers — hiding just that one layer type strips all text/pins while
// leaving roads, water, parks, and building footprints untouched. A few of
// those layers are kept visible (see IMPORTANT_PLACE_LABEL_IDS) so named
// places still read on the map instead of it going label-free entirely.
//
// Ids come from the "liberty" style's place layers, one per class:
// label_country_{1,2,3}/label_state/label_city(_capital)/label_town/
// label_village for places that already get their own dedicated layer. The
// generic idea, from largest to smallest: keep anything that's a real,
// commonly-referred-to place name (a country/state/city/town/village, or —
// checked against OSM directly for e.g. Kathmandu's Maitidevi and
// Baneshwor, which both turned out to be place=neighbourhood/suburb — a
// named locality within a city), and only cut things too fine-grained or
// too rural to matter on a game map (hamlets, isolated dwellings, and the
// quarter/borough tags some cities double up with neighbourhood).
//
// This is specific to positron/liberty/bright (the only MAP_STYLES options
// - see constants/mapStyles.js). The night look is a CSS filter over one of
// those same three, not OpenFreeMap's own separate "dark" style, which
// uses a completely different layer-id/field schema and whose own layers
// reference a sprite image missing from its sprite sheet badly enough to
// stall the renderer - so there's no second schema to account for here.
const IMPORTANT_PLACE_LABEL_IDS = new Set([
  'label_city',
  'label_city_capital',
  'label_state',
  'label_country_3',
  'label_country_2',
  'label_country_1',
  'label_town',
  'label_village',
  'label_other',
])

// label_other is a catch-all for every place class without its own layer —
// suburb and neighbourhood (what Maitidevi/Baneshwor are tagged as) belong
// there, but so do hamlet, isolated_dwelling, and quarter, which are what
// this list is deliberately leaving out.
const LABEL_OTHER_ALLOWED_CLASSES = ['suburb', 'neighbourhood']

// OpenMapTiles' "name" field holds whatever the local OSM convention is -
// Devanagari script for places in Nepal (e.g. "काठमाडौं" for Kathmandu) -
// and these styles' default text-field expressions show that local name
// first. The game is English-facing, so every visible label is forced onto
// name:en (falling back to name:latin, then the raw name where neither
// translation exists) instead of whatever script the style would otherwise
// pick.
const LATIN_LABEL_TEXT_FIELD = [
  'coalesce',
  ['get', 'name:en'],
  ['get', 'name:latin'],
  ['get', 'name'],
]

// Territory polygons are Leaflet paths, so they always paint ABOVE the whole
// basemap canvas - a label drawn inside it can never sit over them (MapLibre's
// beforeId only orders layers within one style). So the basemap is split in
// two: 'base' (everything except text) lives in the tile pane, and 'labels'
// (only the kept place names) is a second transparent MapLibre canvas in its
// own pane above the territory fills and borders (see PokemonStyleBaseLayer).
const LABEL_TEXT_COLOR = '#1f1a2e'
const LABEL_HALO_COLOR = '#ffffff'
const LABEL_HALO_WIDTH = 1.75

function hideSymbolLayers(glMap, mode = 'all') {
  const style = glMap.getStyle()
  if (!style) return
  for (const layer of style.layers) {
    if (layer.type !== 'symbol') {
      if (mode === 'labels' && layer.layout?.visibility !== 'none') {
        glMap.setLayoutProperty(layer.id, 'visibility', 'none')
      }
      continue
    }
    if (mode === 'base') {
      if (layer.layout?.visibility !== 'none') {
        glMap.setLayoutProperty(layer.id, 'visibility', 'none')
      }
      continue
    }
    const visible = IMPORTANT_PLACE_LABEL_IDS.has(layer.id)
    if (visible && mode === 'labels') {
      glMap.setPaintProperty(layer.id, 'text-color', LABEL_TEXT_COLOR)
      glMap.setPaintProperty(layer.id, 'text-halo-color', LABEL_HALO_COLOR)
      glMap.setPaintProperty(layer.id, 'text-halo-width', LABEL_HALO_WIDTH)
      glMap.setPaintProperty(layer.id, 'text-halo-blur', 0.4)
      glMap.setPaintProperty(layer.id, 'text-opacity', 1)
    }
    glMap.setLayoutProperty(
      layer.id,
      'visibility',
      visible ? 'visible' : 'none'
    )
    if (visible && layer.layout?.['text-field']) {
      glMap.setLayoutProperty(layer.id, 'text-field', LATIN_LABEL_TEXT_FIELD)
    }
    if (layer.id === 'label_other' && visible) {
      glMap.setFilter('label_other', [
        'in',
        ['get', 'class'],
        ['literal', LABEL_OTHER_ALLOWED_CLASSES],
      ])
    }
  }
}

// Renders the vector basemap via MapLibre GL (through the maplibre-gl-leaflet
// bridge) so it lives in the same tile pane a raster TileLayer would have
// used, underneath all the Polygon/Marker overlays below.
// maplibre-gl-leaflet's end-of-zoom handoff snaps the canvas back to 1:1
// *before* MapLibre has redrawn at the new zoom, so for a frame the old
// picture shows at the wrong scale - the flicker/jump at the end of every
// scroll or pinch zoom. This waits for MapLibre's first frame at the new
// camera and swaps the transform in that same frame instead.
const SmoothMaplibreGL = L.MaplibreGL.extend({
  _transitionEnd() {
    L.Util.requestAnimFrame(() => {
      if (!this._map) return
      const center = this._map.getCenter()
      this._resizeContainer()
      this._glMap.once('render', () => this._zoomEnd())
      this._glMap.jumpTo({
        center: [center.lng, center.lat],
        zoom: this._map.getZoom() - 1,
      })
      this._glMap.triggerRepaint()
    })
  },
})

function PokemonStyleBaseLayer({ styleUrl, onReady, glMapRef, zones }) {
  const map = useMap()
  // Debug switch: the second (labels-only) MapLibre copy of the style.
  const labelsOn = useDebugFlag('labels')
  // The grey shade over not-rolled-out ground lives on this base map and is
  // rebuilt with it; zones are read through a ref so a new list never
  // re-creates the whole basemap.
  const shadeRef = useRef(null)
  const zonesRef = useRef(zones)
  zonesRef.current = zones

  useEffect(() => {
    const glLayer = new SmoothMaplibreGL({
      style: styleUrl || BASEMAP_STYLE_URL,
      transformRequest: mapTransformRequest,
      // Extra off-screen margin so a zoom-out animation (which shrinks the
      // canvas until the redraw) doesn't expose bare edges mid-gesture.
      padding: 0.3,
      // A bigger tile cache means zooming back in/out over ground you've
      // already seen redraws from memory instead of re-fetching - but every
      // cached tile is GPU + JS memory, and 1000 per source got the WebView
      // killed on small phones. 200 still covers a few screens of zoom-out;
      // a device already under memory pressure gets a small one.
      maxTileCacheSize: isLowMemory() ? 80 : 200,
      // 1.5 on a low-RAM phone (a 3x canvas is 4x the memory of a 1.5x one).
      pixelRatio: mapPixelRatio(),
      className: 'territory-map-tiles',
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)

    // Place names: a second, transparent copy of the style showing only the
    // labels, in a pane above the territory overlay (z 400) and below the
    // markers/ambience (see .leaflet-labels-pane). Same Leaflet camera, so
    // it pans/zooms/rotates with the base canvas.
    if (!map.getPane('labels')) map.createPane('labels')
    const labelsLayer = labelsOn
      ? new SmoothMaplibreGL({
          style: styleUrl || BASEMAP_STYLE_URL,
          transformRequest: mapTransformRequest,
          padding: 0.3,
          // Labels only (no fill layers): a small cache is plenty.
          maxTileCacheSize: isLowMemory() ? 30 : 60,
          pixelRatio: mapPixelRatio(),
          className: 'territory-map-tiles territory-map-labels',
          pane: 'labels',
          attributionControl: false,
        }).addTo(map)
      : null
    const labelsGl = labelsLayer?.getMaplibreMap()
    if (labelsGl) {
      labelsGl.on('styledata', () => hideSymbolLayers(labelsGl, 'labels'))
      hideSymbolLayers(labelsGl, 'labels')
    }
    registerGlMap('labels', labelsGl)

    const glMap = glLayer.getMaplibreMap()
    registerGlMap('base', glMap)
    if (glMapRef) glMapRef.current = glMap
    glMap.on('styledata', () => hideSymbolLayers(glMap, 'base'))
    hideSymbolLayers(glMap, 'base')
    try {
      shadeRef.current = createRolloutShade(glMap)
      shadeRef.current.update(zonesRef.current)
    } catch {
      shadeRef.current = null // no shade, never a crash
    }
    // "idle" fires once every source has actually finished loading tiles -
    // the point at which the basemap visually looks complete, not just
    // "style applied." Gates GamePage's loading screen.
    let ready = false
    const markReady = () => {
      if (ready) return
      ready = true
      onReady?.()
    }
    glMap.once('idle', markReady)
    // No saved style and no connection: the style can never load, so swap in
    // a plain background (routes and parcels still draw on top) instead of
    // holding the loading screen forever.
    let fellBack = false
    // (isStyleLoaded() also waits for tiles, so it can't tell "no style yet".)
    let styleParsed = false
    glMap.on('style.load', () => {
      styleParsed = true
    })
    const showOfflineBasemap = () => {
      if (fellBack || styleParsed) return
      fellBack = true
      glMap.setStyle(OFFLINE_BASEMAP_STYLE)
      glMap.once('idle', markReady)
    }
    glMap.on('error', (e) => {
      if (!styleParsed && !e?.sourceId && !e?.tile) showOfflineBasemap()
    })
    let readyTimer = null
    const giveUp = setTimeout(() => {
      showOfflineBasemap()
      // Whatever loaded is as good as it gets - never block the game on tiles.
      readyTimer = setTimeout(markReady, 1500)
    }, 8000)

    return () => {
      clearTimeout(giveUp)
      clearTimeout(readyTimer)
      shadeRef.current?.dispose()
      shadeRef.current = null
      if (glMapRef) glMapRef.current = null
      map.removeLayer(glLayer)
      if (labelsLayer) map.removeLayer(labelsLayer)
      registerGlMap('labels', null)
      registerGlMap('base', null)
    }
    // Re-created (not just re-styled) on a style change - simplest way to
    // fully swap a maplibre-gl-leaflet layer without fighting its own
    // internal style-diffing. The real-world weather/time look is a CSS
    // filter driven from .territory-map (see --ambience-filter), so it
    // never forces a re-create.
  }, [map, styleUrl, onReady, glMapRef, labelsOn])

  useEffect(() => {
    shadeRef.current?.update(zones)
  }, [zones])

  return null
}

// Scales up the on-map player marker - both the round avatar/GPS-dot variant
// below and the animated hero sprite further down - from its original size.
// The one number every marker dimension in this file is computed from:
// iconSize/iconAnchor read it directly in JS, and every size/offset in
// TerritoryMap.css that can't just be a percentage of its parent (the pulse
// ring's inset, the sprite's transform-origin/ground offset, the sheet's
// background-size/position) reads it back via the `--s` custom property set
// inline on each marker's own html below - the same pattern already used
// for --hero-flip - so CSS can never drift out of sync with this value.
const PLAYER_MARKER_SCALE = 1.5

// A pulsing GPS "radar" dot instead of a plain pin — the single most
// recognizable piece of Pokémon GO's map, and the thing that sells "you are
// standing in this game world" better than any tile styling can. Always
// visible (not just mid-run), since the game should show where you are the
// instant it opens. Uses the athlete's real profile picture when set (the
// backend's cosmetics are borders/colors layered on that photo, not a
// separate avatar character — see the Shop tab) and falls back to a
// generic placeholder icon otherwise.
// avatarSrc is frequently a server-hosted URL (equipped Store Hero, or a
// profile picture) rather than one of the bundled local placeholders - if
// that request ever fails (server hiccup, an equipped item whose asset got
// deleted, a stale/expired URL), the <img> just renders broken with nothing
// else on the marker, which is what made the avatar appear to "vanish" after
// the game had been open a while. onerror falls back to a guaranteed-local
// bundled image and clears itself so it can't loop.
// Plain GPS dot - no Google Maps-style heading cone fanning out from it.
const AVATAR_ICON_SIZE = 40 * PLAYER_MARKER_SCALE

function buildPlayerMarkerIcon(avatarSrc, fallbackSrc) {
  return L.divIcon({
    className: 'territory-map-player-icon',
    html:
      `<span class="territory-map-upright territory-map-upright-fill" style="--s:${PLAYER_MARKER_SCALE};transform-origin:50% 50%">` +
      '<span class="territory-map-heading-cone"></span>' +
      '<span class="territory-map-player-pulse"></span>' +
      '<span class="territory-map-player-pulse territory-map-player-pulse-b"></span>' +
      `<img class="territory-map-player-avatar" src="${avatarSrc}" alt="" onerror="this.onerror=null;this.src='${fallbackSrc}';" />` +
      '</span>',
    iconSize: [AVATAR_ICON_SIZE, AVATAR_ICON_SIZE],
    iconAnchor: [AVATAR_ICON_SIZE / 2, AVATAR_ICON_SIZE / 2],
  })
}

// Blaze, Comet and Bolt each get a full-body animated sprite on the map
// instead of the round avatar photo: idle when standing still, and a
// single back-view run cycle while moving. There is only ever ONE sheet
// per pose (no separate up/down/left/right sheets to switch between) - the
// sprite always shows the character from behind, never rotated to face a
// compass angle (that used to swing the body through arbitrary angles via
// CSS rotate, which is exactly what made it look like it was "lying
// sideways" on anything but a roughly N/S heading - a back-view drawing
// only ever looks right face-on or mirrored, not rotated). Instead it's
// just mirrored left/right via CSS `scale` (see .territory-map-blaze-
// body's --hero-flip, driven imperatively by useSpriteFacing below) for
// the east/west component of travel - the character stays upright no
// matter which way he's actually facing on screen. Each sheet is a
// horizontal strip stepped through by CSS (see .territory-map-blaze) -
// idle is a slower 48-frame stretch (shoulder, then arm), running is a
// finer 15-frame cycle at 24fps (see the [data-frames] overrides in
// TerritoryMap.css), so frame count travels with the sheet (see each
// hero's manifest.json, read via heroManifest.js's getHero) instead of
// being hard-coded in one class - that CSS keys purely off frame count,
// not which hero, so every hero's sheet reuses it unchanged. See
// scripts/build_<hero>_stretch_strips.py. Any hero with no manifest falls
// back to the flat avatar photo instead of Blaze's sprite (see
// animatedMarkerHero in GamePage.jsx, which only ever passes
// 'blaze'/'comet'/'bolt' here - any other hero never reaches
// buildAnimatedMarkerIcon at all).

// Anchored at his feet (not the icon's center) so he stands on the GPS
// point; the sonar pulse sits flattened on the ground underneath him.
// `moving` just picks idle vs. run - which way he's FACING is handled
// separately, imperatively, by useSpriteFacing mirroring
// .territory-map-blaze-body, so this icon never needs rebuilding on a
// heading change (only on an idle<->running swap).
const BLAZE_ICON_WIDTH = 48 * PLAYER_MARKER_SCALE
const BLAZE_ICON_HEIGHT = 64 * PLAYER_MARKER_SCALE
const BLAZE_ICON_ANCHOR_X = 24 * PLAYER_MARKER_SCALE
const BLAZE_ICON_ANCHOR_Y = 58 * PLAYER_MARKER_SCALE

function buildAnimatedMarkerIcon(heroKey, moving) {
  const sheet = getHero(heroKey).map[moving ? 'run' : 'idle']
  // The sprite's per-frame cell, scaled from the sheet's REAL pixel size
  // (sheet.frameWidth/frameHeight, read straight off each hero's own
  // manifest.json - see scripts/build_<hero>_stretch_strips.py) down to
  // this marker's fixed on-screen height (64px at 1x - BLAZE_ICON_HEIGHT),
  // preserving the real aspect ratio exactly. TerritoryMap.css used to
  // hardcode this as a flat 48x64 cell (the old hand-cut sprites this
  // replaced) - that silently went stale and slightly stretched every
  // frame once the pipeline moved to these auto-built 128x170 sheets,
  // since nothing forced the two to stay in sync. Passed in as inline
  // custom properties so CSS never has to guess the sheet's real size
  // again.
  const cellHeight = 64
  const cellWidth = (sheet.frameWidth / sheet.frameHeight) * cellHeight
  return L.divIcon({
    className: 'territory-map-player-icon territory-map-blaze-icon',
    html:
      `<span class="territory-map-blaze-body territory-map-upright" style="--s:${PLAYER_MARKER_SCALE}">` +
      '<span class="territory-map-blaze-ground">' +
      '<span class="territory-map-heading-cone"></span>' +
      '<span class="territory-map-player-pulse"></span>' +
      '<span class="territory-map-player-pulse territory-map-player-pulse-b"></span>' +
      '</span>' +
      '<span class="territory-map-blaze-emote-slot"></span>' +
      `<span class="territory-map-blaze is-${moving ? 'running' : 'idle'}" data-frames="${sheet.frames}" style="background-image:url('${sheet.src}');--cell-w:${cellWidth};--cell-h:${cellHeight}"></span>` +
      '</span>',
    iconSize: [BLAZE_ICON_WIDTH, BLAZE_ICON_HEIGHT],
    iconAnchor: [BLAZE_ICON_ANCHOR_X, BLAZE_ICON_ANCHOR_Y],
  })
}

// Start/finish pin for whichever route is currently being previewed or run
// (saved route, PvP course, or a generated "Run this territory" loop) -
// every route in this game is a closed loop (territory claims require one),
// so its start and finish are the same physical point: one flag, not two
// overlapping pins. Plain checkered-flag glyph, same divIcon-with-raw-HTML
// pattern the player/avatar markers above already use.
function buildRouteAnchorIcon() {
  return L.divIcon({
    className: 'territory-map-route-anchor-icon',
    html: '<span class="territory-map-route-anchor territory-map-upright" style="transform-origin:15px 28px">🏁</span>',
    iconSize: [30, 30],
    iconAnchor: [15, 28],
  })
}

// Small shield glyph pinned to a shielded territory's centre (one divIcon
// built once, shared by every marker - cheap even with many shielded parcels).
const SHIELD_MARKER_ICON = L.divIcon({
  className: 'territory-map-shield-icon',
  html: '<span class="territory-map-shield territory-map-upright" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 2.5l8 2.8v6.2c0 4.7-3.3 8.4-8 10-4.7-1.6-8-5.3-8-10V5.3z" fill="#cfe8ff" stroke="#123a6e" stroke-width="2.2" stroke-linejoin="round"/><path d="M8.5 12l2.6 2.6 4.6-5" fill="none" stroke="#123a6e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

// Territories are just their coloured polygons - no marker planted on
// them (the player's own flag was removed). Centroid still used below.
// Map calls inside Leaflet event handlers (zoomstart / zoomend / ...) can throw
// when the map was removed or is mid-teardown. A throw there is an uncaught
// error in an event callback: swallow it, note it once per place in the log.
const guardLogged = new Set()
function guarded(where, fn) {
  return (...args) => {
    try {
      return fn(...args)
    } catch (e) {
      if (!guardLogged.has(where)) {
        guardLogged.add(where)
        logEvent('map-guard', `${where}: ${e?.name}: ${e?.message}`)
      }
      return undefined
    }
  }
}

function polygonCentroid(points) {
  const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length
  const lng = points.reduce((sum, p) => sum + p.lng, 0) / points.length
  return [lat, lng]
}

// Groups territories by owner before merging (see mergeTouchingParcels in
// utils/territoryGame.js, shared with the Me tab's own "My Territories"
// list) so the two touching/overlapping-parcel-fusing rules stay in exactly
// one place instead of drifting apart.
function mergeOwnerTerritories(territories) {
  const byOwner = new Map()
  for (const t of territories) {
    if (!byOwner.has(t.ownerId)) byOwner.set(t.ownerId, [])
    byOwner.get(t.ownerId).push(t)
  }

  const merged = []
  for (const parcels of byOwner.values()) {
    const {
      ownerId,
      ownerName,
      ownerNickname,
      ownerProfilePictureUrl,
      color,
      emojiUrl,
    } = parcels[0]
    for (const m of mergeTouchingParcels(parcels)) {
      merged.push({
        ...m,
        id: `${ownerId}-${m.id}`,
        ownerId,
        ownerName,
        ownerNickname,
        ownerProfilePictureUrl,
        color,
        emojiUrl,
      })
    }
  }
  return merged
}

function toLatLngs(points) {
  return points.map((p) => [p.lat, p.lng])
}

// The map mounts inside a flex/grid layout that's still settling (fonts,
// the HUD card, the controls panel below it), so Leaflet can measure its
// container before that layout finishes and lock in the wrong size —
// leaving tiles rendered into only part of the visible box until the
// window is manually resized. Re-measuring once after mount fixes it.
// While the game is still loading / the intro plays, keep the map centered
// exactly on the latest fix with no animation (the hero marker snaps in step
// - see useSmoothMarkerPosition's `snap`), so a refined fix never leaves a
// visible drift between marker and map. Inactive afterwards: the player's own
// panning is never fought.
function SnapToPlayer({ active, playerLocation }) {
  const map = useMap()
  useEffect(() => {
    if (!active || !playerLocation) return
    map.setView([playerLocation.lat, playerLocation.lng], map.getZoom(), {
      animate: false,
    })
  }, [map, active, playerLocation])
  return null
}

function InvalidateSizeOnMount() {
  const map = useMap()
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 100)
    return () => clearTimeout(t)
  }, [map])
  return null
}

// Phones lock mid-run constantly (that's the whole reason useWakeLock.js
// exists), and Leaflet caches its own container size (`map._size`) rather
// than re-measuring on every frame - the screen locking/backgrounding can
// change the WebView's real viewport (status bar/address bar/safe-area
// insets differ on resume, independent of any wake lock outcome), which
// leaves that cache stale. Everything placed by it - tiles AND the marker
// pane the player's own character lives in - then renders at the WRONG
// on-screen position (often off the visible area entirely) until
// something calls invalidateSize() to re-measure, which nothing
// previously did past the one-shot InvalidateSizeOnMount above. This is
// the "character vanishes after the phone was locked/backgrounded"
// report: re-measuring on resume is the fix, not anything about the
// marker/icon itself.
function InvalidateSizeOnResume({ glMapRef }) {
  const map = useMap()
  useEffect(
    // appActivity merges visibilitychange with Capacitor's appStateChange.
    () =>
      onAppActivityChange((active) => {
        if (!active) return
        map.invalidateSize()
        // The OS may have dropped the WebGL backbuffer while backgrounded
        // (or the context outright - MapLibre restores itself): repaint.
        try {
          glMapRef?.current?.resize()
          glMapRef?.current?.triggerRepaint()
        } catch {
          // a map mid-teardown - nothing to repaint
        }
      }),
    [map, glMapRef]
  )
  return null
}

// Floor for FocusHighlight's camera below - a large territory used to
// fitBounds all the way out with no lower limit, so a big enough one could
// zoom out past readable street level. 14 keeps roads/blocks legible (well
// below FOLLOW_ZOOM/CLOSE_IN_TILT_ZOOM's 19, well above the globe handoff's
// GLOBE_ENTER_ZOOM of 4) while still being loose enough that the 70px side
// padding plus the popup's own bottom padding (see
// TERRITORY_FOCUS_BOTTOM_PADDING) comfortably fit alongside it. A single
// named constant, per the brief, so this is the only place to tune it.
const TERRITORY_FOCUS_MIN_ZOOM = 14
// Extra bottom padding (on top of the uniform 70px every other side gets)
// so a large territory's own bounds don't end up hidden behind the
// territory popup, which is bottom-anchored on mobile (see GamePage.css's
// .game-territory-popup) - this is a rough, safe estimate of that popup's
// height, not read from the DOM.
const TERRITORY_FOCUS_BOTTOM_PADDING = 190
// Leaflet's flyTo/flyToBounds duration is in seconds, not ms - the brief's
// own "about 400-600ms" asked for here.
const TERRITORY_FOCUS_FLY_SECONDS = 0.5

// Flies the map to whichever owner's parcels the player tapped (on the map
// itself, from the "Me" tab list, or from the leaderboard). Depends only on
// highlightOwnerId/highlightParcelId (not the territories array itself,
// which gets a new reference on every render) so it doesn't refly mid-run
// every time the parcel list refreshes for an unrelated reason.
function FocusHighlight({
  highlightOwnerId,
  highlightParcelId,
  territories,
  playerLocation,
  focusActive = false,
}) {
  const map = useMap()
  // The camera right before the first fly of this highlight session, so
  // closing the popup (highlightOwnerId going back to null) can return
  // smoothly to it instead of leaving the camera wherever the highlight
  // left it. Cleared once restored, so a second unrelated highlight later
  // doesn't fly back to a now-stale spot.
  const previousViewRef = useRef(null)

  useEffect(() => {
    if (!highlightOwnerId) {
      // The popup closed because the territory view is opening: that view
      // flies the camera itself. Flying back to the old view here as well put
      // two camera moves in the same frame (the visible jerk), so just drop
      // the saved view (as the old fly-back did) without moving.
      if (focusActive) {
        previousViewRef.current = null
        return
      }
      if (previousViewRef.current) {
        const { center, zoom } = previousViewRef.current
        previousViewRef.current = null
        map.flyTo(center, zoom, { duration: TERRITORY_FOCUS_FLY_SECONDS })
      }
      return
    }
    // A specific parcel (picked from the "Me" tab list) flies to just that
    // one shape instead of every parcel the owner has in view, so tapping
    // different rows in the list actually goes to different places.
    const matches = highlightParcelId
      ? territories.filter((t) => t.id === highlightParcelId)
      : territories.filter((t) => t.ownerId === highlightOwnerId)
    if (matches.length === 0) return

    if (!previousViewRef.current) {
      previousViewRef.current = { center: map.getCenter(), zoom: map.getZoom() }
    }

    const allPoints = matches.flatMap((t) => t.points)
    const bounds = L.latLngBounds(toLatLngs(allPoints))
    const padding = L.point(70, 70)
    const bottomPadding = L.point(70, TERRITORY_FOCUS_BOTTOM_PADDING)
    // The zoom fitBounds would naturally land on, uncapped - only used to
    // decide whether this territory actually needs the floor below, not
    // passed to flyToBounds itself.
    const naturalFitZoom = map.getBoundsZoom(bounds, false, padding)

    if (naturalFitZoom >= TERRITORY_FOCUS_MIN_ZOOM) {
      map.flyToBounds(bounds, {
        paddingTopLeft: padding,
        paddingBottomRight: bottomPadding,
        maxZoom: MAX_MAP_ZOOM,
        duration: TERRITORY_FOCUS_FLY_SECONDS,
      })
      return
    }

    // Too large to fit at the floor zoom without zooming out further than
    // that - center on whichever point of the territory is nearest the
    // player instead of the whole shape's centroid, so the ground actually
    // closest to them stays on screen (falls back to the centroid when
    // their location isn't known yet).
    const focusPoint = playerLocation
      ? allPoints.reduce((nearest, p) =>
          haversineDistance(p, playerLocation) <
          haversineDistance(nearest, playerLocation)
            ? p
            : nearest
        )
      : bounds.getCenter()
    map.flyTo([focusPoint.lat, focusPoint.lng], TERRITORY_FOCUS_MIN_ZOOM, {
      duration: TERRITORY_FOCUS_FLY_SECONDS,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, highlightOwnerId, highlightParcelId])
  return null
}

// "Show on map" from a Territory history row: flies to the territory's
// outline (the same fit + zoom floor/cap as FocusHighlight) and draws it as a
// temporary overlay - a pulsing outline with a soft fill for ~3 s, then a
// steady outline - labelled for an old ("ghost") territory. The overlay is
// one Polygon (+ Tooltip) that unmounts with `focus`, and the camera flies
// back to where it was when the focus is cleared. No per-frame React work:
// the pulse is a CSS animation and the 3 s switch is one timeout.
// focus: { key, points: [{lat,lng}], color, label|null, ghost }
const FOCUS_PULSE_MS = 3000
// Timeline for the territory view (tap -> fly -> paint -> reveal), in the
// crash log; same clock as GamePage's 'focus tap' line.
const focusLog = (m) =>
  logEvent('focus', `${Math.round(performance.now())}ms ${m}`)
function TerritoryFocusLayer({ focus, onDismiss }) {
  const map = useMap()
  // A tap anywhere else on the map leaves the territory view.
  useMapEvents({
    click() {
      if (focus) onDismiss?.()
    },
  })
  const previousViewRef = useRef(null)
  const [pulsing, setPulsing] = useState(false)
  const key = focus?.key ?? null
  const active = Boolean(focus)
  useEffect(() => {
    if (!active) return undefined
    const on = (n) => () => focusLog(n)
    const fns = ['movestart', 'moveend', 'zoomstart', 'zoomend'].map((n) => [
      n,
      on(n),
    ])
    fns.forEach(([n, f]) => map.on(n, f))
    focusLog('focus layer mounted')
    return () => fns.forEach(([n, f]) => map.off(n, f))
  }, [map, active, key])
  const rings = useMemo(() => (focus ? focusRings(focus) : []), [focus])
  const drawRings = useMemo(() => unwrapRings(rings), [rings])
  const holeRings = useMemo(() => dedupeRings(focus?.holes || []), [focus])
  const signature = rings.length ? ringsSignature(rings) : ''
  const ringsRef = useRef(rings)
  ringsRef.current = rings

  // Interaction lock while a territory is being viewed: every Leaflet
  // handler that was ON is switched off and restored exactly (the ones that
  // were already off stay off). The cleanup runs on exit AND on unmount, so
  // the lock can never outlive this layer.
  useEffect(() => {
    if (!active) return undefined
    const names = [
      'dragging',
      'touchZoom',
      'doubleClickZoom',
      'scrollWheelZoom',
      'boxZoom',
      'keyboard',
      'tapHold',
    ]
    const wasOn = names.filter((n) => map[n]?.enabled?.())
    wasOn.forEach((n) => map[n].disable())
    return () => wasOn.forEach((n) => map[n]?.enable?.())
  }, [map, active])

  // Remember the camera on enter, fly back on exit; pulse the outline.
  useEffect(() => {
    if (!active) {
      if (previousViewRef.current) {
        const { center, zoom } = previousViewRef.current
        previousViewRef.current = null
        map.flyTo(center, zoom, { duration: TERRITORY_FOCUS_FLY_SECONDS })
      }
      return undefined
    }
    if (!previousViewRef.current) {
      previousViewRef.current = { center: map.getCenter(), zoom: map.getZoom() }
    }
    setPulsing(true)
    const t = setTimeout(() => setPulsing(false), FOCUS_PULSE_MS)
    return () => clearTimeout(t)
  }, [map, active, key])

  // Fit the WHOLE geometry (every ring/part) into the area the UI leaves
  // free. Runs on enter, territory change, geometry arriving/changing
  // (signature) and container resizes - never on refresh
  // ticks (the deps are the key + signature, not the array identities).
  const fit = useCallback(
    (animate) => {
      const bounds = ringsBounds(ringsRef.current)
      if (!bounds) return
      map.invalidateSize({ pan: false })
      const size = map.getSize()
      // Container not laid out yet: the 'resize' handler below fits later.
      if (size.x < 2 || size.y < 2) return
      // The fixed wrapper (banner + "View more"), not the banner: the banner
      // is still sliding in when the first fit runs, so its own rect is
      // mid-animation. The wrapper never moves.
      const bannerEl =
        document.querySelector('.territory-focus-wrap') ||
        document.querySelector('.territory-focus-banner')
      const pad = fitPadding({
        topBarBottom: bannerEl
          ? Math.ceil(bannerEl.getBoundingClientRect().bottom)
          : 114,
        safeBottom: readSafeBottom(),
        mapWidth: size.x,
        mapHeight: size.y,
      })
      const opts = {
        paddingTopLeft: L.point(pad.left, pad.top),
        paddingBottomRight: L.point(pad.right, pad.bottom),
        maxZoom: FIT_MAX_ZOOM,
      }
      const b = L.latLngBounds(bounds)
      // The SVG renderer only covers ~3 viewports around where it last drew
      // (padding 1) and re-centres on moveend, so a territory beyond that is
      // clipped for the whole fly. Far targets jump instead of flying.
      const far = !map.getBounds().pad(0.9).contains(b.getCenter())
      focusLog(`fit animate=${animate} far=${far}`)
      // Reduced motion: jump, don't fly. A newer flyToBounds (the arrows tapped
      // again) stops the one still under way, so nothing queues up.
      const calm =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      if (animate && !far && !calm) {
        map.flyToBounds(b, { ...opts, duration: TERRITORY_FOCUS_FLY_SECONDS })
      } else {
        map.fitBounds(b, { ...opts, animate: false })
      }
    },
    [map]
  )

  useEffect(() => {
    if (!active || !signature) return
    fit(true)
  }, [fit, active, key, signature])

  // Container/viewport changes (rotation, keyboard, bottom sheet): refit,
  // debounced, no animation. Also covers a map that had no size on enter.
  useEffect(() => {
    if (!active) return undefined
    let timer = null
    const refit = () => {
      clearTimeout(timer)
      timer = setTimeout(() => fit(false), 150)
    }
    window.addEventListener('resize', refit)
    window.addEventListener('orientationchange', refit)
    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(refit)
      ro.observe(map.getContainer())
    }
    return () => {
      clearTimeout(timer)
      window.removeEventListener('resize', refit)
      window.removeEventListener('orientationchange', refit)
      ro?.disconnect()
    }
  }, [map, active, fit])

  if (!focus) return null
  const color = focus.color || '#FFFFFF'
  return (
    <>
      {holeRings.length > 0 && (
        // Fill with the holes cut out (even-odd); the outline below is the
        // outer ring only, so a territory inside a hole is neither tinted nor
        // traced.
        <Polygon
          key={`${focus.key}-fill`}
          positions={[...drawRings.map(toLatLngs), ...holeRings.map(toLatLngs)]}
          interactive={false}
          pathOptions={{
            stroke: false,
            fillColor: color,
            fillOpacity: focus.ghost ? 0.12 : pulsing ? 0.45 : 0.25,
          }}
        />
      )}
      {drawRings.map((ring, i) => (
        <Polygon
          key={`${focus.key}-${i}`}
          positions={toLatLngs(ring)}
          interactive={false}
          pathOptions={{
            color,
            weight: pulsing ? 4 : 3,
            dashArray: focus.ghost ? '8 8' : undefined,
            fillColor: color,
            fill: holeRings.length === 0,
            fillOpacity: focus.ghost ? 0.12 : pulsing ? 0.45 : 0.25,
            className: pulsing
              ? 'territory-poly-focus'
              : 'territory-poly-focus-rest',
          }}
        >
          {focus.label && i === 0 && (
            <Tooltip
              permanent
              direction="center"
              className="territory-focus-label"
            >
              {focus.label}
            </Tooltip>
          )}
        </Polygon>
      ))}
    </>
  )
}

// env(safe-area-inset-bottom) in px (0 when unsupported).
function readSafeBottom() {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)'
  document.body.appendChild(probe)
  const v = parseFloat(getComputedStyle(probe).paddingBottom)
  probe.remove()
  return Number.isFinite(v) ? v : 0
}

const SHIELD_COLOR = '#7CC6FF'
// Territory borders follow the map theme (same day/night switch as the
// basemap: ambience.phase === 'night'; dawn/dusk count as day).
const TERRITORY_BORDER_DAY = '#FFFFFF'
const TERRITORY_BORDER_NIGHT = '#000000'

// One claimed parcel's polygon. Memoized, with `positions` and `pathOptions`
// kept the SAME objects until something real changes: react-leaflet re-projects
// and re-styles a path whenever either prop is a new object, and the run's 1 s
// timers re-render the whole page - that used to redraw every territory every
// second, right through a zoom. `lite` (a run is active) drops the dashed
// shield hatch and the CSS glow class and moves the path to the canvas
// renderer; a run starting/ending does that IN PLACE (see the effect below)
// instead of remounting every polygon.
const TerritoryPolygon = memo(function TerritoryPolygon({
  t,
  isMine,
  isHighlighted,
  nested = null,
  playerColor,
  shielded = false,
  night = false,
  lite = false,
}) {
  // EVERY piece of the parcel (a MultiPolygon has several) with its holes, as
  // one set of rings: Leaflet fills it even-odd, so holes stay empty and
  // separate pieces all fill. The fill, the outline and the hex reveal all
  // read the same polygons (utils/parcelGeometry.js).
  const pieces = useMemo(() => drawPolygons(t), [t])
  const outlinePositions = useMemo(
    () => pieces.map((p) => toLatLngs(p.outer)),
    [pieces]
  )
  const fillPositions = useMemo(
    () => [
      ...outlinePositions,
      // Same final holes as the territory view (dedupeRings on both sides).
      ...dedupeRings([
        ...pieces.flatMap((p) => p.holes),
        ...(nested || []),
      ]).map(toLatLngs),
    ],
    [outlinePositions, pieces, nested]
  )
  const hasHoles = fillPositions.length > outlinePositions.length
  // The Leaflet paths this parcel draws (one, or fill + outline).
  const fillRef = useRef(null)
  const outlineRef = useRef(null)
  const prevLiteRef = useRef(lite)
  const pathOptions = useMemo(
    () => ({
      color: isHighlighted
        ? '#FFFFFF'
        : shielded
          ? SHIELD_COLOR
          : night
            ? TERRITORY_BORDER_NIGHT
            : TERRITORY_BORDER_DAY,
      // Shielded: a light-blue dashed outline (same layer, no extra path).
      dashArray: shielded && !isHighlighted && !lite ? '8 6' : undefined,
      weight: isHighlighted ? 2.5 : 1.5,
      opacity: isHighlighted ? 1 : 0.65,
      fillColor: isMine ? playerColor || PLAYER_COLOR : t.color,
      fillOpacity: isHighlighted ? 0.6 : isMine ? 0.45 : 0.3,
      renderer: lite ? runTerritoryRenderer : undefined,
      className: lite
        ? undefined
        : isHighlighted
          ? 'territory-poly-highlight'
          : isMine
            ? 'territory-poly-player'
            : undefined,
    }),
    [isHighlighted, shielded, night, lite, isMine, playerColor, t.color]
  )
  // A highlighted parcel with holes: fill (holes excluded) and outline (outer
  // ring only) are separate paths, so the highlight never traces a hole's edge.
  const fillOnlyOptions = useMemo(
    () => ({ ...pathOptions, stroke: false, className: undefined }),
    [pathOptions]
  )
  const outlineOnlyOptions = useMemo(
    () => ({ ...pathOptions, fill: false }),
    [pathOptions]
  )
  // A run starting or ending flips `lite`. react-leaflet's setStyle (run by the
  // Polygon's own effect, just before this one) already merged the new options,
  // but Leaflet picks a path's renderer and CSS class only when the path is
  // added to the map - so re-add the SAME path objects (no React remount, no
  // geometry or hole recomputation) and they pick up the canvas / SVG renderer
  // and class for the new mode.
  useEffect(() => {
    if (prevLiteRef.current === lite) return
    prevLiteRef.current = lite
    for (const ref of [fillRef, outlineRef]) {
      const layer = ref.current
      const map = layer?._map
      if (!map) continue
      layer.remove()
      layer.addTo(map)
    }
  }, [lite])
  if (isHighlighted && hasHoles) {
    return (
      <>
        <Polygon
          ref={fillRef}
          positions={fillPositions}
          interactive={false}
          pathOptions={fillOnlyOptions}
        />
        <Polygon
          ref={outlineRef}
          positions={outlinePositions}
          interactive={false}
          pathOptions={outlineOnlyOptions}
        />
      </>
    )
  }
  return (
    <Polygon
      ref={fillRef}
      positions={fillPositions}
      // Purely visual (a direct prop: react-leaflet applies pathOptions via
      // setStyle, which ignores `interactive`). Taps are resolved once, by
      // point, in TerritoryHitLayer - an interactive filled path would swallow
      // every tap inside it, including those meant for a territory inside it.
      interactive={false}
      pathOptions={pathOptions}
    />
  )
})

// Every territory polygon + shield marker. Memoized so a GPS fix / the run
// timers never reach it: it only re-renders when the parcels, the highlight,
// the shield clock or the run flag change. `hidden` (the globe is up) unmounts
// the whole layer instead of painting under it.
const TerritoryLayers = memo(function TerritoryLayers({
  territories,
  shieldedIds,
  currentUserId,
  highlightParcelId,
  highlightOwnerId,
  playerColor,
  night,
  lite,
  hidden,
}) {
  // Parcels wholly inside the highlighted one, computed ONCE per highlight /
  // territory list. A fresh array every render would re-project and redraw the
  // highlighted polygon each time (flicker), see TerritoryPolygon's note.
  const nestedById = useMemo(() => {
    const m = new Map()
    for (const t of territories) {
      const hl = highlightParcelId
        ? t.sourceIds.includes(highlightParcelId)
        : highlightOwnerId === t.ownerId
      if (hl) m.set(t.id, nestedRings(t, territories))
    }
    return m
  }, [territories, highlightParcelId, highlightOwnerId])
  if (hidden) return null
  return (
    <>
      {territories.map((t) => {
        const isMine = Boolean(currentUserId) && t.ownerId === currentUserId
        const isHighlighted = highlightParcelId
          ? t.sourceIds.includes(highlightParcelId)
          : highlightOwnerId === t.ownerId
        return (
          <TerritoryPolygon
            key={t.id}
            t={t}
            isMine={isMine}
            isHighlighted={isHighlighted}
            nested={nestedById.get(t.id) ?? null}
            playerColor={playerColor}
            shielded={shieldedIds.has(t.id)}
            night={night}
            lite={lite}
          />
        )
      })}
      {territories
        .filter((t) => shieldedIds.has(t.id) && t.points?.length)
        .map((t) => (
          <Marker
            key={`shield-${t.id}`}
            position={polygonCentroid(t.points)}
            icon={SHIELD_MARKER_ICON}
            interactive={false}
            keyboard={false}
            zIndexOffset={200}
          />
        ))}
    </>
  )
})

// Dev-only (window.__territoryDebug = true): what a tap resolved to, plus a
// check for parcels whose OUTER rings genuinely overlap (data, not rendering).
function logTapDiagnostics(latlng, hits, hit, index) {
  const sel = hit?.territory
  const overlaps = []
  if (sel) {
    for (const e of index) {
      const o = e.t
      if (o.id === sel.id) continue
      const inSel = (pt) => containsPoint(pt, sel.points, sel.holes || [])
      const inOther = (pt) => containsPoint(pt, o.points, o.holes || [])
      const a = o.points.filter(inSel).length
      const b = sel.points.filter(inOther).length
      if (a || b) {
        overlaps.push({
          id: o.id,
          ownerId: o.ownerId,
          vertsOfOtherInsideSelected: a,
          vertsOfSelectedInsideOther: b,
        })
      }
    }
  }
  const polys = sel?.polygons || []
  const sameOwner = sel
    ? index
        .filter((e) => e.t.ownerId === sel.ownerId && e.t.id !== sel.id)
        .map((e) => ({ id: e.t.id, areaKm2: +(e.area / 1e6).toFixed(3) }))
    : []
  console.log(
    '[territory-geometry]',
    sel && {
      id: sel.id,
      sourceIds: sel.sourceIds,
      geometryKind: sel.geometryKind,
      polygons: polys.length,
      ringsPerPolygon: polys.map((p) => 1 + p.holes.length),
      selfIntersecting: sel.geometryRepaired,
      backendAreaKm2: +(sel.area / 1e6).toFixed(3),
      geometryAreaKm2: +(
        polys.reduce(
          (a, p) =>
            a +
            polygonAreaSqMeters(p.outer) -
            p.holes.reduce((h, r) => h + polygonAreaSqMeters(r), 0),
          0
        ) / 1e6
      ).toFixed(3),
      // Other parcels of the SAME owner: if the "missing" red pieces are here,
      // they are separate parcels, not lost geometry.
      sameOwnerOtherParcels: sameOwner,
    }
  )
  console.log('[territory-tap]', {
    tap: { lat: latlng.lat, lng: latlng.lng },
    queryHits: hits.map((h) => ({
      id: h.territory.id,
      ownerId: h.territory.ownerId,
      exact: h.exact,
      rings: 1 + (h.territory.holes?.length || 0),
    })),
    selectedId: sel?.id ?? null,
    selectedRings: sel ? 1 + (sel.holes?.length || 0) : 0,
    overlaps,
  })
}

// The ONE place a tap on the map becomes "which territory". Every territory
// polygon is non-interactive (above), so a tap reaches the map and we resolve
// it by point: every territory containing it (holes respected, small ones
// padded for a fingertip), innermost = smallest area wins, and tapping the same
// spot again walks outward (utils/territoryPicker.js). While drawing a route a
// tap is a draw point instead (DrawClickCatcher) and this stays out of the way.
function TerritoryHitLayer({
  territories,
  drawActive,
  locked = false,
  onParcelClick,
}) {
  const map = useMap()
  const index = useMemo(() => buildPickIndex(territories), [territories])
  const lastPickRef = useRef(null)
  const frameRef = useRef(0)

  function hitsAt(latlng, zoom) {
    return pickTerritories({ lat: latlng.lat, lng: latlng.lng }, index, {
      mpp: metersPerPixel(latlng.lat, zoom),
    })
  }

  useMapEvents({
    click(e) {
      // Run active / being set up: territories are not tappable.
      if (drawActive || locked) return
      const hits = hitsAt(e.latlng, map.getZoom())
      const { hit, state } = choosePick(hits, lastPickRef.current, {
        x: e.containerPoint.x,
        y: e.containerPoint.y,
        now: Date.now(),
      })
      lastPickRef.current = state
      if (import.meta.env.DEV && window.__territoryDebug) {
        logTapDiagnostics(e.latlng, hits, hit, index)
      }
      if (!hit) return
      onParcelClick?.(hit.territory)
    },
    // Desktop only: the pointer cursor is the hint that a shape is tappable
    // (the polygons themselves no longer carry it).
    mousemove(e) {
      if (drawActive || locked || L.Browser.mobile) return
      cancelAnimationFrame(frameRef.current)
      frameRef.current = requestAnimationFrame(() => {
        const el = map.getContainer()
        el.style.cursor = hitsAt(e.latlng, map.getZoom()).length
          ? 'pointer'
          : ''
      })
    },
  })
  useEffect(() => () => cancelAnimationFrame(frameRef.current), [])
  // Locking drops the "tappable" cursor and forgets the tap-again-to-go-outward
  // state at once; unlocking needs nothing (handlers read `locked` live).
  useEffect(() => {
    if (!locked) return undefined
    cancelAnimationFrame(frameRef.current)
    lastPickRef.current = null
    const el = map.getContainer()
    el.style.cursor = ''
    return undefined
  }, [locked, map])
  return null
}

// Hard top of the whole game map (every mode: free, follow, run). Vector
// tiles overzoom cleanly to here, the hero sprite stays crisp, no tilt.
const MAX_MAP_ZOOM = 18

// The map never tilts: the camera is flat/top-down (RUN_PITCH in
// game/mapCamera.js, never animated). It used to settle into a CSS rotateX at
// the closest zoom; that animated tilt is gone.
// Runs `fn` at most once per animation frame, however often it is called:
// Leaflet fires 'zoom'/'move' on every touchmove of a pinch (faster than the
// screen refreshes), and each handler below writes DOM/CSS variables that
// restyle the whole marker layer. cancel() drops a pending call (unmount).
function rafCoalesce(fn) {
  let id = null
  const run = () => {
    id = null
    fn()
  }
  const call = () => {
    if (id === null) id = requestAnimationFrame(run)
  }
  call.cancel = () => {
    if (id !== null) cancelAnimationFrame(id)
    id = null
  }
  return call
}

// The hero/avatar marker has a fixed size in MAP terms, not screen terms:
// full size at the furthest-in zoom (MAX_MAP_ZOOM), shrinking by half per zoom
// level as you zoom out, like the map itself. Read by the CSS as
// --marker-zoom-scale.
function MarkerZoomScaleEffect() {
  const syncFrame = useMemo(
    () => rafCoalesce(() => syncMarkerZoomScaleRef.current()),
    []
  )
  const syncMarkerZoomScaleRef = useRef(() => {})
  useEffect(() => () => syncFrame.cancel(), [syncFrame])
  const map = useMapEvents({
    zoom: guarded('zoom', () => {
      syncFrame()
    }),
    // Animated zooms (buttons, wheel, double-tap) fire no 'zoom' until the
    // end, so the size would jump after the map finished moving. zoomanim
    // carries the target zoom; the CSS transition eases it alongside.
    zoomanim: guarded('zoomanim', (e) => {
      syncMarkerZoomScale(e.zoom)
    }),
    zoomend: guarded('zoomend-scale', () => {
      syncMarkerZoomScale()
    }),
  })

  function syncMarkerZoomScale(zoom = map.getZoom()) {
    const scale = Math.min(1, Math.pow(2, zoom - MAX_MAP_ZOOM))
    map
      .getContainer()
      .style.setProperty('--marker-zoom-scale', scale.toFixed(4))
  }
  syncMarkerZoomScaleRef.current = () => syncMarkerZoomScale()

  useEffect(() => {
    syncMarkerZoomScale()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return null
}

// Zoom floor for the auto-following camera below - "zoomed in more, as
// close as the tile source supports without blur," per the brief. Checked
// directly: every MAP_STYLES option is OpenFreeMap's "openmaptiles" vector
// source, whose own TileJSON reports maxzoom 14 - but that's vector tile
// DATA, not raster imagery, so zooming past it doesn't blur or blank out
// the way an overzoomed photo tile would; MapLibre just reuses z14's
// geometry at a larger on-screen scale, which still reads perfectly crisp
// (labels render at native resolution regardless of zoom too). So the real
// ceiling here isn't the tile data's maxzoom (14 would be a city-scale
// view, not street-level) - it's Leaflet's own configured maxZoom (see
// ZoomRangeLimiter below), which this now matches exactly. Only ever
// raises the zoom (Math.max against whatever it currently is) - never
// zooms OUT, so a player who's manually zoomed in further keeps that.
const FOLLOW_ZOOM = MAX_MAP_ZOOM

// Google Maps "start riding" nav mode - while actively tracking a run, the
// camera keeps the player centered automatically instead of requiring a
// manual pan/zoom, at a close enough zoom to actually read as navigation.
// playerLocation gets a new object reference on every GPS fix (see
// GamePage.jsx), so this re-centers on each real position update.
// programmaticMoveRef is set right before the setView call below so
// UserPanDetector (a sibling under the same map) can tell this move apart
// from a real pinch/drag and not mistake it for one.
// The camera moves at most once per CAMERA_MIN_INTERVAL_MS, on an animation
// frame, and NEVER while a zoom is animating or settling (zoomstart ->
// zoomend + 300 ms, see mapZoomGate): setView/panTo/flyTo mid-pinch fights
// Leaflet's own zoom animation and re-rasterizes the GL canvases twice. Fixes
// that arrive meanwhile only update `latestRef`; one catch-up move is applied
// when the zoom settles.
const CAMERA_MIN_INTERVAL_MS = 1000
function NavigationCameraEffect({
  isFollowing,
  playerLocation,
  programmaticMoveRef,
  zoomLockedRef = null,
  recenterTick = 0,
}) {
  const map = useMap()
  const followOn = useDebugFlag('followCamera')
  const latestRef = useRef(playerLocation)
  latestRef.current = playerLocation
  const activeRef = useRef(false)
  activeRef.current = Boolean(isFollowing && followOn)
  const move = useMemo(
    () =>
      throttleFrame(() => {
        const loc = latestRef.current
        if (!activeRef.current || !loc) return
        // Leaflet's own flag is the second line of defence (a zoom the gate
        // missed, e.g. started by a double-tap before the first event).
        if (isZooming() || map._animatingZoom) return
        programmaticMoveRef.current = true
        const zoom = zoomLockedRef?.current
          ? map.getZoom()
          : Math.max(map.getZoom(), FOLLOW_ZOOM)
        map.setView([loc.lat, loc.lng], zoom, {
          animate: true,
          duration: 0.35,
        })
      }, CAMERA_MIN_INTERVAL_MS),
    [map, programmaticMoveRef, zoomLockedRef]
  )
  useEffect(() => {
    if (activeRef.current && playerLocation) move()
  }, [move, isFollowing, followOn, playerLocation])
  // The one catch-up move after a zoom.
  useEffect(
    () =>
      onZoomSettled(() => {
        if (activeRef.current) move()
      }),
    [move]
  )
  useEffect(() => () => move.cancel(), [move])
  // The recenter button: jump (no animation, no zoom change) to the newest fix
  // of the running GPS watcher. Waits out a zoom in flight instead of fighting it.
  const tickRef = useRef(recenterTick)
  useEffect(() => {
    if (tickRef.current === recenterTick) return undefined
    tickRef.current = recenterTick
    return afterZoomSettled(() => {
      const target = latestRunPosition(latestRef.current, gpsFeedStats().last)
      programmaticMoveRef.current = true
      if (!jumpToPlayer(map, target)) programmaticMoveRef.current = false
    })
  }, [map, recenterTick, programmaticMoveRef])
  return null
}

// The run's trail: ONE Leaflet polyline that is only ever APPENDED to
// (addLatLng for the new fixes). Its `positions` prop is frozen at mount, so
// react-leaflet never rebuilds it; before, a freshly built array of every point
// went in on each render and the whole line was re-projected. Appends run at
// most once a second on a frame and wait out a zoom; a shorter / different
// path (new run) rebuilds once.
const PATH_MIN_INTERVAL_MS = 1000
function LiveRunPath({ path, color, weight }) {
  const pathOn = useDebugFlag('runPath')
  const lineRef = useRef(null)
  const initialRef = useRef(null)
  if (initialRef.current === null) initialRef.current = toLatLngs(path)
  const syncedRef = useRef({ count: path.length, first: path[0] ?? null })
  const latestRef = useRef(path)
  latestRef.current = path
  const onRef = useRef(pathOn)
  onRef.current = pathOn
  const pathOptions = useMemo(() => ({ color, weight }), [color, weight])
  const sync = useMemo(
    () =>
      throttleFrame(() => {
        const line = lineRef.current
        const p = latestRef.current
        if (!line || !onRef.current || isZooming()) return
        const done = syncedRef.current
        if (p.length < done.count || (p.length > 0 && p[0] !== done.first)) {
          line.setLatLngs(toLatLngs(p))
        } else {
          for (let i = done.count; i < p.length; i += 1) {
            line.addLatLng([p[i].lat, p[i].lng])
          }
        }
        syncedRef.current = { count: p.length, first: p[0] ?? null }
      }, PATH_MIN_INTERVAL_MS),
    []
  )
  useEffect(() => {
    sync()
  }, [path, pathOn, sync])
  useEffect(() => onZoomSettled(sync), [sync])
  useEffect(() => () => sync.cancel(), [sync])
  return (
    <Polyline
      ref={lineRef}
      positions={initialRef.current}
      pathOptions={pathOptions}
      interactive={false}
    />
  )
}

// Reports the padded viewport + zoom once the map has settled (after every
// pan / zoom, never mid-gesture), so only territories in view are drawn. With
// the counters switched on it also records them, on every zoomend.
function ViewportReporter({ onView, statsRef }) {
  const map = useMap()
  const statsTimerRef = useRef(null)
  const report = useMemo(
    () =>
      throttleFrame(
        guarded('viewport', () => {
          if (isZooming()) return
          const b = map.getBounds().pad(0.5)
          const c = map.getCenter()
          const view = {
            bounds: {
              s: b.getSouth(),
              w: b.getWest(),
              n: b.getNorth(),
              e: b.getEast(),
            },
            zoom: map.getZoom(),
            center: { lat: c.lat, lng: c.lng },
          }
          // A viewport with NaN in it would cull everything: keep the last one.
          const nums = [
            view.bounds.s,
            view.bounds.w,
            view.bounds.n,
            view.bounds.e,
            view.zoom,
            view.center.lat,
            view.center.lng,
          ]
          if (!nums.every(Number.isFinite)) return
          onView(view)
        }),
        400
      ),
    [map, onView]
  )
  useMapEvents({
    moveend: report,
    zoomend: guarded('zoomend-view', () => {
      report()
      // After the settle delay, so the numbers are the settled ones.
      clearTimeout(statsTimerRef.current)
      statsTimerRef.current = setTimeout(
        guarded('map-stats', () => {
          if (isMapStatsEnabled()) {
            recordMapStats(collectMapStats(map, statsRef.current))
          }
        }),
        ZOOM_SETTLE_MS + 700
      )
    }),
  })
  useEffect(() => {
    report()
    return () => {
      report.cancel()
      clearTimeout(statsTimerRef.current)
    }
  }, [report])
  useEffect(() => onZoomSettled(report), [report])
  return null
}

// The run start, spread over time instead of one spike. Before this, the moment
// tracking began ONE commit turned on: the animated camera move (zoom up to 18),
// the rotor (pixel-ratio change + container enlarged, both full-size GL
// resizes), the heading sensors, the run-mode layers (remounted on a canvas) and
// the GPS watcher / first save / notification.
//
//   countdown "GO"  ONE static camera move to the start position and zoom
//                   (animate:false: no zoom animation, no chain), behind the
//                   countdown overlay; wait for moveend
//   +150 ms         follow camera on   (GPS-driven moves are ignored until now)
//   first good GPS fix (30 m or better)  tilt/rotation on   (its own staged steps: see MapRotation)
//   +300 ms         run-mode layers (canvas polygons, no glow)
//
// Every step is in try/catch: a failure skips to the next one and leaves the
// map flat and following - the run itself never depends on this. Each step is
// logged ("runstart"), so a crash shows the last step reached.
const SEQ_GAP_MS = 150
const SEQ_HEAVY_GAP_MS = 300
const SEQ_MOVE_FALLBACK_MS = 600
const SEQ_FAILSAFE_MS = 3000
const SEQ_RESET_GRACE_MS = 1500
const STABLE_FIX_ACCURACY_M = 30
const STABLE_FIX_COUNT = 1
const NO_STAGE = { follow: false, rotate: false, heavy: false }

function RunStartSequencer({
  startPhase,
  isTracking,
  playerLocation,
  onStage,
}) {
  const map = useMap()
  const locRef = useRef(playerLocation)
  locRef.current = playerLocation
  const run = useRef({
    started: false,
    stable: false,
    good: 0,
    followAt: null,
    timers: [],
    rotated: false,
  })
  const stageRef = useRef(NO_STAGE)
  const publish = (patch) => {
    stageRef.current = { ...stageRef.current, ...patch }
    onStage(stageRef.current)
  }
  const later = (fn, ms) => {
    run.current.timers.push(setTimeout(fn, ms))
  }
  const step = (name, fn) => {
    logEvent('runstart', name)
    try {
      fn()
    } catch (err) {
      logEvent('runstart', `${name} failed: ${err?.message || err}`)
    }
  }

  // Stable = STABLE_FIX_COUNT fix(es) in a row with a good accuracy.
  useEffect(
    () =>
      subscribeFixes((fix) => {
        const r = run.current
        r.good =
          Number.isFinite(fix.accuracy) && fix.accuracy <= STABLE_FIX_ACCURACY_M
            ? r.good + 1
            : 0
        r.stable = r.good >= STABLE_FIX_COUNT
        if (r.stable) maybeRotate()
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  function maybeRotate() {
    const r = run.current
    if (!r.started || r.followAt == null || !r.stable || r.rotated) return
    r.rotated = true
    step('tilt on', () => publish({ rotate: true }))
  }

  function begin() {
    const r = run.current
    if (r.started) return
    r.started = true
    logEvent('runstart', 'countdown end')
    const loc = locRef.current
    let moved = false
    const afterMove = () => {
      if (moved) return
      moved = true
      map.off('moveend', afterMove)
      logEvent('runstart', 'camera move end')
      later(() => {
        step('follow on', () => publish({ follow: true }))
        r.followAt = Date.now()
        maybeRotate()
        later(
          () => step('run-mode layers on', () => publish({ heavy: true })),
          SEQ_HEAVY_GAP_MS
        )
      }, SEQ_GAP_MS)
    }
    // Never stuck on a failed or no-op move (setView to where the map already
    // is fires no moveend): this timer continues the sequence either way.
    later(afterMove, SEQ_MOVE_FALLBACK_MS)
    step('camera move start', () => {
      map.on('moveend', afterMove)
      map.setView([loc.lat, loc.lng], Math.max(map.getZoom(), FOLLOW_ZOOM), {
        animate: false,
      })
    })
    // Last resort: whatever went wrong above, the run follows the player.
    later(() => {
      if (!stageRef.current.follow) {
        logEvent('runstart', 'failsafe: follow on')
        publish({ follow: true, heavy: true })
      }
    }, SEQ_FAILSAFE_MS)
  }

  // The camera (centre + zoom) is set ONCE, with no animation, as soon as the
  // 3-2-1 starts, so the map is already in place under the overlay when GO ends.
  useEffect(() => {
    if (startPhase !== 'count' || run.current.presetDone) return
    run.current.presetDone = true
    step('camera preset (countdown)', () => {
      const loc = locRef.current
      if (!loc) return
      map.setView([loc.lat, loc.lng], Math.max(map.getZoom(), FOLLOW_ZOOM), {
        animate: false,
      })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPhase])

  // GO (countdown) or, with no countdown (restored run, blocked-location
  // start), the first tracking frame.
  useEffect(() => {
    if (startPhase === 'go' || (isTracking && !run.current.started)) begin()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPhase, isTracking])

  // Run over (or the countdown backed out): back to the idle map. Only after a
  // grace period with neither a countdown nor tracking, so the gap between
  // "countdown ends" and "tracking begins" never cancels a sequence in flight.
  useEffect(() => {
    if (startPhase != null || isTracking) return undefined
    const t = setTimeout(() => {
      const r = run.current
      r.timers.forEach(clearTimeout)
      r.timers = []
      r.started = false
      r.presetDone = false
      r.rotated = false
      r.followAt = null
      stageRef.current = NO_STAGE
      onStage(NO_STAGE)
    }, SEQ_RESET_GRACE_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPhase, isTracking])
  // Unmount (also StrictMode's mount-unmount-mount): drop the timers AND the
  // "started" mark, so a remount begins the sequence again instead of waiting
  // on timers that no longer exist.
  useEffect(
    () => () => {
      const r = run.current
      r.timers.forEach(clearTimeout)
      r.timers = []
      r.started = false
      r.presetDone = false
      r.rotated = false
      r.followAt = null
    },
    []
  )
  return null
}

// Feeds mapZoomGate from Leaflet and keeps the crash snapshot's zoom current
// (zoom at start, the target of an animated zoom, and the settled zoom).
function ZoomGate() {
  const map = useMapEvents({
    zoomstart: guarded('gate-start', () => {
      beginZoom()
      updateSessionSnapshot({ zoom: map.getZoom() })
    }),
    zoomanim: guarded('gate-anim', (e) => {
      updateSessionSnapshot({ zoom: e.zoom })
    }),
    zoomend: guarded('gate-end', () => {
      endZoom()
      updateSessionSnapshot({ zoom: map.getZoom() })
    }),
  })
  useEffect(() => {
    guarded('gate-mount', () =>
      updateSessionSnapshot({ zoom: map.getZoom() })
    )()
    // A map torn down mid-zoom must not leave the gate stuck on.
    return () => endZoom()
  }, [map])
  return null
}

// Drops straight to the location button's Free state the moment the player
// actually pinches/drags the map themselves
// (Google Maps' "free look" while navigating) - active only while
// isFollowing, so it's a no-op the rest of the time. dragstart only ever
// fires for a real pointer/touch drag (setView's own pan doesn't go
// through Leaflet's Draggable), but setView's zoom change DOES fire
// zoomstart, so that one needs programmaticMoveRef to tell a real pinch
// apart from the camera's own re-center.
function UserPanDetector({ isFollowing, programmaticMoveRef, onUserPan }) {
  // Leaflet also fires zoomstart for zooms nobody asked for (the camera's own
  // re-center, the map resizing when a run starts), which used to drop a fresh
  // run into free-look at once. A zoom only counts as the player's when a
  // touch / mouse / wheel gesture on the map just happened.
  const map = useMap()
  const gestureAtRef = useRef(0)
  useEffect(() => {
    const el = map.getContainer()
    const mark = () => {
      gestureAtRef.current = Date.now()
    }
    const evs = ['touchstart', 'mousedown', 'wheel', 'pointerdown']
    evs.forEach((e) => el.addEventListener(e, mark, { passive: true }))
    return () => evs.forEach((e) => el.removeEventListener(e, mark))
  }, [map])
  useMapEvents({
    dragstart() {
      if (isFollowing) onUserPan?.()
    },
    zoomstart() {
      const byUser = Date.now() - gestureAtRef.current < 1500
      if (isFollowing && !programmaticMoveRef.current && byUser) onUserPan?.()
    },
    moveend() {
      programmaticMoveRef.current = false
    },
  })
  return null
}

// Route-drawing mode (see GamePage.jsx's routeDraftMode) - tapping the map
// adds a waypoint. Same useMapEvents shape as ZoomTiltEffect/GlobeHandoff
// above, just for clicks instead of zoom/move.
function DrawClickCatcher({ active, onPoint }) {
  useMapEvents({
    click(e) {
      if (!active) return
      onPoint?.({ lat: e.latlng.lat, lng: e.latlng.lng })
    },
  })
  return null
}

// Brings a saved/shared route into view the moment it's opened (My Routes /
// Club shared routes) instead of leaving the player to pan/zoom to find it.
// Only runs once per route - re-fitting on every render would fight a
// manual pan/zoom the player does afterward.
function FitRouteBounds({ points }) {
  const map = useMap()
  const fittedForRef = useRef(null)
  useEffect(() => {
    if (!points || points.length === 0) {
      fittedForRef.current = null
      return
    }
    if (fittedForRef.current === points) return
    fittedForRef.current = points
    map.fitBounds(L.latLngBounds(toLatLngs(points)), { padding: [40, 40] })
  }, [map, points])
  return null
}

// A new GPS fix lands at most every ~2.5s (see useRunTracker's
// MIN_POINT_INTERVAL_MS) and playerLocation just snapped straight to it on
// every render, so the hero dot visibly teleported between fixes instead of
// gliding like Google Maps' moving-vehicle dot. This tweens the *Leaflet
// marker itself* via requestAnimationFrame + setLatLng, imperatively,
// deliberately bypassing React state/props for the position — going through
// React would mean the <Marker position> prop keeps resetting the marker
// back to the raw (un-smoothed) fix on every render that the tween is also
// trying to animate away from, fighting itself and flickering. The tween
// duration is matched to how long actually elapsed since the previous fix
// (clamped to a sane range) so the dot arrives right around when the next
// fix is expected, rather than under/overshooting a fixed guess.
const MARKER_TWEEN_MIN_MS = 400
const MARKER_TWEEN_MAX_MS = 2500
const MARKER_TWEEN_DEFAULT_MS = 1500

function useSmoothMarkerPosition(markerRef, target, snap = false) {
  const currentRef = useRef(null)
  const fromRef = useRef(null)
  const toRef = useRef(null)
  const startRef = useRef(0)
  const durationRef = useRef(MARKER_TWEEN_DEFAULT_MS)
  const lastArrivalRef = useRef(null)
  const rafRef = useRef(null)
  const lastTickRef = useRef(null)

  // Back from the background: a rAF chain the OS froze may never fire again
  // (rafRef would stay set and block every later tween). Drop it and, if a
  // tween was unfinished, glide the rest of the way from where the marker
  // is - never a teleport.
  useEffect(
    () =>
      onAppActivityChange((active) => {
        if (!active) return
        if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
        rafRef.current = null
        lastTickRef.current = null
        const cur = currentRef.current
        const dest = toRef.current
        if (!cur || !dest || cur === dest) return
        const startedAt = performance.now()
        const step = () => {
          const m = markerRef.current
          if (!m) {
            rafRef.current = null
            return
          }
          const t = Math.min(
            1,
            (performance.now() - startedAt) / MARKER_TWEEN_DEFAULT_MS
          )
          const next = {
            lat: cur.lat + (dest.lat - cur.lat) * t,
            lng: cur.lng + (dest.lng - cur.lng) * t,
          }
          currentRef.current = next
          m.setLatLng([next.lat, next.lng])
          rafRef.current = t < 1 ? requestAnimationFrame(step) : null
        }
        rafRef.current = requestAnimationFrame(step)
      }),
    [markerRef]
  )

  useEffect(() => {
    const marker = markerRef.current
    if (!target || !marker) return

    if (snap) {
      // Startup/intro: no tween - marker lands exactly on the fix, in step
      // with the map's own snap (see SnapToPlayer).
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
      currentRef.current = target
      toRef.current = target
      lastArrivalRef.current = performance.now()
      marker.setLatLng([target.lat, target.lng])
      return
    }
    if (!currentRef.current) {
      // First fix for this marker instance - nothing to tween from yet.
      currentRef.current = target
      toRef.current = target
      lastArrivalRef.current = performance.now()
      marker.setLatLng([target.lat, target.lng])
      return
    }
    if (toRef.current === target) return // re-render with no new fix

    const now = performance.now()
    const gap =
      lastArrivalRef.current == null
        ? MARKER_TWEEN_DEFAULT_MS
        : now - lastArrivalRef.current
    durationRef.current = Math.min(
      MARKER_TWEEN_MAX_MS,
      Math.max(MARKER_TWEEN_MIN_MS, gap)
    )
    lastArrivalRef.current = now
    fromRef.current = currentRef.current
    toRef.current = target
    startRef.current = now

    // A tween is already mid-flight - it reads from/to/start fresh every
    // frame, so just updating the refs above is enough to smoothly
    // re-target it from wherever it currently is.
    if (rafRef.current != null) return

    const tick = () => {
      const m = markerRef.current
      if (!m) {
        rafRef.current = null
        return
      }
      // The WebView froze rAF (background/lock) and woke up long after the
      // tween should have ended: glide from where the marker is instead of
      // jumping straight to the destination.
      const nowMs = performance.now()
      if (lastTickRef.current != null && nowMs - lastTickRef.current > 500) {
        fromRef.current = currentRef.current
        startRef.current = nowMs
        durationRef.current = MARKER_TWEEN_DEFAULT_MS
      }
      lastTickRef.current = nowMs
      const t = Math.min(1, (nowMs - startRef.current) / durationRef.current)
      const from = fromRef.current
      const to = toRef.current
      const next = {
        lat: from.lat + (to.lat - from.lat) * t,
        lng: from.lng + (to.lng - from.lng) * t,
      }
      currentRef.current = next
      m.setLatLng([next.lat, next.lng])
      rafRef.current = t < 1 ? requestAnimationFrame(tick) : null
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [markerRef, target, snap])

  useEffect(
    () => () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    },
    []
  )
}

// How long a facing flip takes to visually settle on the character - tweak
// here. Deliberately NOT tied to the position tween's own duration above
// (which is matched to the GPS fix interval) - a flip should always ease
// at the same, fairly quick pace regardless of how far apart two fixes
// landed.
const FLIP_EASE_MS = 220

// Writes the character's facing (1 = normal, -1 = mirrored) straight to
// the marker's DOM element as a CSS custom property (see
// .territory-map-blaze-body's `scale: var(--hero-flip, 1) 1`) - never
// through React state/props, so a facing update never re-renders anything
// or touches the icon's `html` (which would restart its run-cycle
// animation).
function applyMarkerFlip(marker, scaleX) {
  const el = marker.getElement?.()
  if (el) el.style.setProperty('--hero-flip', scaleX)
}

// Decides (via nextSpriteFacing, see utils/spriteFacing.js for the actual
// east/west/dead-zone/debounce logic - its own file, not inlined here, so
// it's unit-testable without dragging in the whole Leaflet/MapLibre
// stack) and eases the marker's on-screen
// facing between -1 and 1 via requestAnimationFrame, entirely through
// refs - heading changes arrive as a plain number prop, so this effect
// only ever re-fires on a REAL change (React skips re-running an effect
// whose dependency didn't change value), and the tween itself never
// triggers a React re-render either.
function useSpriteFacing(markerRef, heading, icon) {
  const facingRef = useRef(1) // committed target: 1 or -1, never anything else
  const currentRef = useRef(null) // eased on-screen value, can sit between -1 and 1 mid-tween
  // -Infinity, not 0 - performance.now() is always positive, but an
  // uptime that happens to be < MIN_FLIP_INTERVAL_MS (very early in the
  // page's life) would otherwise make the genuinely-first flip decision
  // look like it's still inside a debounce window from a flip that never
  // actually happened.
  const lastFlipAtRef = useRef(-Infinity)
  const fromRef = useRef(1)
  const startRef = useRef(0)
  const rafRef = useRef(null)

  useEffect(() => {
    const marker = markerRef.current
    if (!marker) return

    const { facing, lastFlipAt } = nextSpriteFacing(
      facingRef.current,
      heading,
      performance.now(),
      lastFlipAtRef.current
    )
    facingRef.current = facing
    lastFlipAtRef.current = lastFlipAt

    if (currentRef.current == null) {
      // First facing this marker instance has ever been given - snap,
      // nothing to ease from yet.
      currentRef.current = facingRef.current
      applyMarkerFlip(marker, facingRef.current)
      return
    }

    if (currentRef.current === facingRef.current) return // nothing to tween

    fromRef.current = currentRef.current
    startRef.current = performance.now()

    if (rafRef.current != null) return // already mid-tween; refs above retarget it

    const tick = () => {
      const m = markerRef.current
      if (!m) {
        rafRef.current = null
        return
      }
      const t = Math.min(
        1,
        (performance.now() - startRef.current) / FLIP_EASE_MS
      )
      const next = fromRef.current + (facingRef.current - fromRef.current) * t
      currentRef.current = next
      applyMarkerFlip(m, next)
      rafRef.current = t < 1 ? requestAnimationFrame(tick) : null
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [markerRef, heading])

  // An idle<->running swap gives this marker a brand new icon - Leaflet's
  // own setIcon() rebuilds the DOM element from scratch (same L.Marker
  // instance, see PlayerMarker's own comment, but a fresh element), which
  // starts with no --hero-flip set on it at all. Without this, the
  // character would visibly snap to CSS's var(--hero-flip, 1) fallback
  // for a moment after every idle<->running transition, not catching up
  // to the real facing until the next genuine heading CHANGE happened to
  // come in (the tween effect above only re-fires then, never on an
  // icon-only swap). Re-stamps the already-known current value straight
  // onto the new element instead - no easing needed, it's the same value
  // it already had.
  useEffect(() => {
    const marker = markerRef.current
    if (!marker || currentRef.current == null) return
    applyMarkerFlip(marker, currentRef.current)
  }, [markerRef, icon])

  // Back from the background: a frozen rAF chain must not leave the flip
  // stuck mid-tween - settle on the committed facing.
  useEffect(
    () =>
      onAppActivityChange((active) => {
        if (!active) return
        if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
        rafRef.current = null
        const m = markerRef.current
        if (!m || currentRef.current == null) return
        currentRef.current = facingRef.current
        applyMarkerFlip(m, facingRef.current)
      }),
    [markerRef]
  )

  useEffect(
    () => () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    },
    []
  )
}

// Dev-only sanity check for the "two characters" bug class: queries the DOM
// for every element carrying the player-character class and warns if more
// than one ever turns up. There should only ever be one <PlayerMarker/> in
// the tree (see TerritoryMap's render) and this component creates its
// Leaflet marker exactly once per mount (see the ref-driven hooks above -
// nothing here ever calls L.marker() or re-creates the icon on a position/
// heading update), so a count above 1 means a marker got duplicated rather
// than reused - most likely a real mount-twice bug, not StrictMode (which
// mounts, cleans up, then re-mounts in dev, and should net out to 1 as
// long as the Marker's own cleanup runs, which react-leaflet's does).
function useWarnOnDuplicateCharacter() {
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const raf = requestAnimationFrame(() => {
      const count = document.querySelectorAll(
        '.territory-map-player-icon'
      ).length
      if (count > 1) {
        console.warn(
          `[TerritoryMap] ${count} player character elements found in the DOM at once - expected exactly 1. The marker is being duplicated instead of reused.`
        )
      }
    })
    return () => cancelAnimationFrame(raf)
  }, [])
}

// Real-world sky/weather tint (see utils/mapAmbience.js) - a custom Leaflet
// pane, not a plain viewport-fixed sibling of .territory-map-tilt the way
// this used to be rendered. That older version sat OUTSIDE Leaflet's own
// pane stack entirely, so its z-index (then 440/450) was only ever
// compared against .territory-map-tilt itself (which has none, i.e.
// stacks at the same "auto" level as any other unstyled element) - an
// element with an explicit z-index always paints above an "auto" sibling
// regardless of the actual number, no matter what's nested how deep
// inside that sibling. That's what let it paint over literally
// everything the map renders, including the player's own marker (ring,
// sprite/avatar and shadow all live in one HTML blob in
// .leaflet-marker-pane, z-index 600) - during rain, fog, storms or night,
// the character was getting tinted and darkened right along with the
// ground underneath it instead of staying clearly visible.
//
// A custom pane (TerritoryMap.css's .leaflet-ambience-pane, z-index 550)
// shares the SAME local stacking context Leaflet's own panes do, so a
// plain z-index number actually means something here: 550 sits above the
// tile/territory-polygon layers (200/400) it's meant to tint, but below
// the marker pane (600), so the character (and anyone else's marker)
// renders untouched on top. Panes have no inherent size of their own
// (every child pane here is itself position:absolute with no explicit
// width/height), so this one's sized/positioned to the current viewport
// by hand on every 'move'/'zoom'/'resize' - same L.DomUtil.setPosition
// Leaflet itself uses to place its own panes, not a new mechanism. Still
// pointer-events: none throughout (see TerritoryMap.css), and it inherits
// the close-in zoom's 3D tilt along with the rest of the map for free,
// being a real descendant of .territory-map-tilt now instead of a
// sibling of it.
function WeatherLayer({ ambience }) {
  const map = useMap()
  const [pane, setPane] = useState(null)

  useEffect(() => {
    const el = map.createPane('ambience')
    el.style.pointerEvents = 'none'
    setPane(el)

    function sync() {
      const size = map.getSize()
      el.style.width = `${size.x}px`
      el.style.height = `${size.y}px`
      L.DomUtil.setPosition(el, map.containerPointToLayerPoint([0, 0]))
    }
    sync()
    // Once per frame, not once per touchmove of a pinch/pan.
    const syncFrame = rafCoalesce(sync)
    map.on('move zoom resize', syncFrame)
    return () => {
      map.off('move zoom resize', syncFrame)
      syncFrame.cancel()
      el.remove()
      // Leaflet has no public removePane() - createPane() always makes a
      // brand new element (never reuses one by name), so without this a
      // remount (StrictMode's dev double-mount, or TerritoryMap
      // unmounting/remounting with a parent) would leave the previous
      // mount's now-detached pane's registry entry dangling on the map
      // instance (not just an orphaned DOM node, which el.remove() above
      // already handles) alongside the fresh one the next mount creates.
      delete map._panes.ambience
      setPane(null)
    }
  }, [map])

  if (!pane) return null
  return createPortal(
    <>
      {ambience && (
        <div
          className={`territory-map-sky sky-phase-${ambience.phase} sky-${ambience.sky}`}
          aria-hidden="true"
        >
          <div className="territory-map-sky-weather" />
        </div>
      )}
      <div className="territory-map-vignette" aria-hidden="true" />
    </>,
    pane
  )
}

// react-leaflet forwards a Marker's ref to the underlying Leaflet marker
// instance, which is what lets the hooks above drive it directly. The
// `position` prop is only ever the very first fix this instance sees
// (captured once, frozen) - every fix after that is applied imperatively,
// never through a changing prop, so react-leaflet's own prop-sync effect
// never fights the tween. This marker is created exactly once per mount
// and removed on unmount by react-leaflet's own Marker lifecycle - nothing
// here ever calls L.marker()/removeLayer() a second time or swaps in a new
// instance on a position/heading/moving change.
// The HUD hero's equipped emote, drawn over the idle sprite inside the SAME
// marker element (portalled into the icon's .territory-map-blaze-emote-slot,
// so it moves/anchors with the marker and never touches the map's React
// tree - only this component re-renders as the sprite loads). Scaled so the
// character is the same size as the idle map sprite (idle's sheet character
// height = frameHeight minus its ~27px of top/bottom margin) and bottom-
// centred on the same feet point: every emote sheet keeps ~13px of floor
// below the soles, which at this scale lands the soles exactly where the
// idle sprite's are (64*s - 13k*s ~ 62.1*s). Idle is hidden only once the
// emote's sheets are fully decoded (and kept up while a replacement emote
// loads, so swapping emotes never flashes idle); a load failure leaves idle.
const HUD_CHAR_HEIGHT = 60.2 // idle map sprite's character, px at 1x
const HUD_FEET_X = 24 // icon feet anchor, px at 1x
const HUD_FLOOR_Y = 64 // icon bottom edge = idle frame bottom, px at 1x
const assetKeys = new WeakMap()
let nextAssetKey = 1
function assetKey(asset) {
  if (!assetKeys.has(asset)) assetKeys.set(asset, nextAssetKey++)
  return assetKeys.get(asset)
}
// How long a menu/modal has to keep the map covered before the HUD emote's
// decoded sheets (~87 MB) are released. Short covers (a quick look at the
// menu) never free anything; the canvas keeps its last frame either way.
const HUD_EMOTE_SLEEP_MS = 5000

function HudEmoteLayer({ slot, heroKey, asset, paused }) {
  const [shown, setShown] = useState(null)
  // `paused` for a full HUD_EMOTE_SLEEP_MS -> dormant (sheets released, last
  // frame stays on the canvas, so there is never a missing/idle flash).
  // Un-pausing clears it in the same render, so decoding starts the moment
  // the menu begins closing, while the sheet is still sliding away.
  const [dormant, setDormant] = useState(false)
  useEffect(() => {
    if (!paused) {
      setDormant(false)
      return undefined
    }
    const t = setTimeout(() => setDormant(true), HUD_EMOTE_SLEEP_MS)
    return () => clearTimeout(t)
  }, [paused])
  const [failed, setFailed] = useState(null)
  const idle = getHero(heroKey).poses?.idle
  // The hero (or emote) changed out from under a shown/failed one.
  const stale = shown && shown.heroKey !== heroKey
  const current = failed === asset ? null : asset
  const showing = stale ? null : shown?.asset

  // Layout effect, not a passive one: the class that hides the idle sprite
  // has to be added/removed in the SAME commit that adds/removes the emote
  // canvas. As a passive effect its cleanup ran a few frames after the canvas
  // left the DOM (idle<->run swap, emote unmount), leaving the hero with
  // neither sprite visible for those frames.
  useLayoutEffect(() => {
    const body = slot?.closest('.territory-map-blaze-body')
    if (!body || !showing) return undefined
    body.classList.add('is-emoting')
    return () => body.classList.remove('is-emoting')
  }, [slot, showing])

  if (!slot || !idle) return null
  const k = HUD_CHAR_HEIGHT / (idle.frameHeight - 27)
  const sprites = []
  for (const a of new Set([showing, current].filter(Boolean))) {
    const height = Math.round(a.frameHeight * k * PLAYER_MARKER_SCALE)
    const width = Math.round((height * a.frameWidth) / a.frameHeight)
    sprites.push(
      <span
        key={assetKey(a)}
        className="territory-map-hud-emote"
        style={{
          left: HUD_FEET_X * PLAYER_MARKER_SCALE - width / 2,
          top: HUD_FLOOR_Y * PLAYER_MARKER_SCALE - height,
        }}
      >
        <AnimatedSprite
          {...a}
          height={height}
          active
          showStatic={false}
          paused={paused}
          dormant={dormant}
          onReady={(ready) => {
            if (ready) setShown({ heroKey, asset: a })
            // The sheet stopped drawing (failed draw / teardown): drop back
            // to the idle sprite instead of leaving it hidden behind a dead
            // canvas. A replacement becoming ready replaces `shown` first,
            // so a normal emote swap never flashes idle.
            else setShown((cur) => (cur && cur.asset === a ? null : cur))
          }}
          onError={() => setFailed(a)}
        />
      </span>
    )
  }
  return createPortal(sprites, slot)
}

// Safety net for "the hero vanished and came back on its own": if the marker
// element is detached, or the emote has hidden the idle sprite but its canvas
// is missing/hidden for several checks in a row, or the idle sheet failed to
// load, put the hero back on the next check and warn (throttled) so it is
// visible in the console if it ever still happens. Cheap: a few property
// reads, run on change events plus a 2 s heartbeat (not a fixed 200 ms poll).
function useHeroPaintGuard(markerRef) {
  const map = useMap()
  useEffect(() => {
    let lastWarn = -Infinity
    let badStreak = 0
    let lastProbeAt = 0
    const probes = new Map() // sheet url -> Image
    const warn = (what) => {
      const now = performance.now()
      if (now - lastWarn < 10000) return
      lastWarn = now
      console.warn(`[TerritoryMap] hero not painted (${what}) - restoring it`)
    }
    // One check per call (see the scheduling below the function).
    const check = () => {
      if (!isAppActive()) return
      const marker = markerRef.current
      if (!marker) return
      const el = marker.getElement?.()
      if (!el || !el.isConnected || !map.hasLayer(marker)) {
        warn('marker element detached')
        marker.remove()
        marker.addTo(map)
        return
      }
      const body = el.querySelector('.territory-map-blaze-body')
      if (!body) return // flat avatar marker - nothing sprite-based to guard
      const idle = body.querySelector('.territory-map-blaze')
      if (body.classList.contains('is-emoting')) {
        const canvas = body.querySelector('.territory-map-hud-emote canvas')
        const hidden =
          !canvas || !canvas.isConnected || canvas.style.opacity === '0'
        badStreak = hidden ? badStreak + 1 : 0
        if (badStreak >= 3) {
          warn('idle hidden but emote canvas missing')
          body.classList.remove('is-emoting')
          badStreak = 0
        }
        return
      }
      badStreak = 0
      if (!idle) return
      const cs = getComputedStyle(idle)
      if (
        cs.display === 'none' ||
        cs.visibility === 'hidden' ||
        cs.opacity === '0'
      ) {
        warn('idle sprite hidden')
        idle.style.display = ''
        idle.style.visibility = ''
        idle.style.opacity = ''
        return
      }
      // Every ~2s: did the idle/run sheet itself load?
      if (performance.now() - lastProbeAt >= 2000) {
        lastProbeAt = performance.now()
        const url = cs.backgroundImage.match(/url\("?(.*?)"?\)/)?.[1]
        if (url) {
          let probe = probes.get(url)
          if (!probe) {
            probe = new Image()
            probe.src = url
            probes.set(url, probe)
          } else if (probe.complete && probe.naturalWidth === 0) {
            warn('sprite sheet failed to load')
            probes.delete(url)
            const bg = idle.style.backgroundImage
            idle.style.backgroundImage = 'none'
            requestAnimationFrame(() => {
              idle.style.backgroundImage = bg
            })
          }
        }
      }
    }
    // Event-driven instead of a fixed 200 ms poll: a MutationObserver on the
    // marker (class / style changes inside it - an emote starting or ending,
    // the sprite being hidden) asks for a check right away, a Leaflet
    // layerremove does the same, and otherwise a slow heartbeat (every 2 s,
    // which is also what the sheet-load probe used to run at) catches
    // anything that never fires an event. While a bad streak is building the
    // checks run at the old 200 ms so the "3 in a row" rule is unchanged.
    const FAST_MS = 200
    const HEARTBEAT_MS = 2000
    const MIN_EVENT_GAP_MS = 250
    let timer = null
    let lastCheckAt = 0
    let observed = null
    const observer =
      typeof MutationObserver === 'function'
        ? new MutationObserver((records) => {
            const root = observed
            // The marker's own transform/position moves with the runner every
            // frame: that is not a paint problem, only changes inside it are.
            if (records.every((r) => r.target === root)) return
            request(0)
          })
        : null
    const watchMarker = () => {
      const el = markerRef.current?.getElement?.()
      if (!observer || !el || el === observed) return
      observer.disconnect()
      observed = el
      observer.observe(el, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'style'],
      })
    }
    const run = () => {
      timer = null
      lastCheckAt = performance.now()
      watchMarker()
      check()
      schedule(badStreak > 0 ? FAST_MS : HEARTBEAT_MS)
    }
    function schedule(delay) {
      clearTimeout(timer)
      timer = setTimeout(run, delay)
    }
    function request(delay) {
      // Coalesce a burst of events into one check, at most 4 a second.
      const wait = Math.max(
        delay,
        MIN_EVENT_GAP_MS - (performance.now() - lastCheckAt)
      )
      schedule(Math.max(0, wait))
    }
    const onLayerRemove = () => request(0)
    map.on('layerremove', onLayerRemove)
    const offActivity = onAppActivityChange((active) => {
      if (active) request(0)
    })
    schedule(HEARTBEAT_MS)
    return () => {
      clearTimeout(timer)
      observer?.disconnect()
      map.off('layerremove', onLayerRemove)
      offActivity()
    }
  }, [map, markerRef])
}

// Direction cue for when the map is NOT turned with the runner (north-up, or
// the setting off): a soft cone on the ground under the feet that points the
// way he is travelling on screen, while the character itself stays upright.
// `deg` is the on-screen heading (null = hidden: standing still, or the map
// is heading-up where travel is already "up"). Imperative (a CSS variable on
// the marker element) - no React re-render per heading change.
function useHeadingCone(markerRef, deg, icon) {
  useEffect(() => {
    const el = markerRef.current?.getElement()
    if (!el) return
    if (deg == null) {
      el.classList.remove('is-cone-on')
      return
    }
    el.style.setProperty('--cone-deg', `${deg}deg`)
    el.classList.add('is-cone-on')
  }, [markerRef, deg, icon])
}

function PlayerMarker({ playerLocation, icon, heading, emote, snap, coneDeg }) {
  const markerRef = useRef(null)
  // The marker's icon element is rebuilt by Leaflet whenever `icon` changes
  // (idle <-> run), so the emote slot inside it is looked up again then.
  const [emoteSlot, setEmoteSlot] = useState(null)
  useEffect(() => {
    const marker = markerRef.current
    if (!marker) return undefined
    const find = () =>
      setEmoteSlot(
        marker.getElement()?.querySelector('.territory-map-blaze-emote-slot') ||
          null
      )
    find()
    marker.on('add', find)
    return () => marker.off('add', find)
  }, [icon])
  // The <Marker position> prop must keep the SAME array identity for the
  // marker's whole life. react-leaflet 4 calls marker.setLatLng(position)
  // on any re-render where `position !== prevProps.position`, and a fresh
  // `[lat, lng]` literal per render made that true every time: each
  // PlayerMarker re-render (polls, GPS ticks, emote/profile refetches)
  // snapped the hero - sprite AND ground glow - back to the FIRST fix of
  // the session, and nothing moved it back until the next fix arrived
  // (useSmoothMarkerPosition only reacts to a new fix). Walk away from
  // where the app opened and the hero kept vanishing off-screen every few
  // seconds. Position now belongs solely to useSmoothMarkerPosition.
  const initialPositionRef = useRef(null)
  if (initialPositionRef.current === null) {
    initialPositionRef.current = [playerLocation.lat, playerLocation.lng]
  }
  useSmoothMarkerPosition(markerRef, playerLocation, snap)
  useSpriteFacing(markerRef, heading, icon)
  useHeadingCone(markerRef, coneDeg, icon)
  useWarnOnDuplicateCharacter()
  useHeroPaintGuard(markerRef)
  return (
    <>
      {emote && (
        <HudEmoteLayer
          slot={emoteSlot}
          heroKey={emote.heroKey}
          asset={emote.asset}
          paused={emote.paused}
        />
      )}
      <Marker
        ref={markerRef}
        position={initialPositionRef.current}
        icon={icon}
        zIndexOffset={1000}
        // Leaflet makes markers focusable buttons - give this one a name.
        title="You"
        // Tapping your own avatar shows nothing - interactive so the tap
        // doesn't fall through to a territory badge/polygon it happens to be
        // sitting on and pop that up instead.
        eventHandlers={{
          click: (e) => L.DomEvent.stopPropagation(e),
        }}
      />
    </>
  )
}

// Leaflet only draws flat Web Mercator, so past GLOBE_ENTER_ZOOM the map
// hands off to a native MapLibre globe (see TerritoryGlobe) and zooming back
// in to GLOBE_EXIT_ZOOM hands back. The one-level gap between the two keeps a
// gesture that ends right on the boundary from ping-ponging between them.
// Both are Leaflet zoom levels - MapLibre's 512px tiles put its own zoom
// one level lower for the same scale.
// The globe is created lazily at GLOBE_ENTER_ZOOM and destroyed (map.remove(),
// WebGL context released) as soon as it is hidden again - see GlobeHandoff.
// Street-level zoom a tapped territory dot dives down to.
const GLOBE_DIVE_ZOOM = 16
// Longest the globe waits on the flat map's tiles before fading out anyway.
const GLOBE_EXIT_WAIT_MS = 1500

// Leaflet bottoms out at GLOBE_ENTER_ZOOM - the globe takes over from there,
// all the way out to the whole earth. No pan bounds either way.
//
// While a run is active or paused (every mode) the player can never zoom out
// below the zoom the run screen SETTLES at:
//  1. Run starts: minZoom = GLOBE_RUN_MIN_ZOOM (the globe is unreachable) and
//     the user zoom handlers are off, so nothing can zoom out while the start
//     camera (route fit, follow zoom-in) is still moving. That camera is left
//     alone.
//  2. Once the run is `runReady` (tracking, or indoor) and zoom has been quiet
//     for ZOOM_LOCK_QUIET_MS - and, when following, the follow camera has
//     reached FOLLOW_ZOOM (or ZOOM_LOCK_FOLLOW_WAIT_MS passed, e.g. no fix) -
//     minZoom is set to the current zoom and the handlers come back. Zooming
//     in stays free, panning is never touched. Leaflet's minZoom then clamps
//     pinch, double-tap, wheel, keyboard and every setZoom/flyTo/fitBounds;
//     the zoomend check is the backstop.
//     The lock is set ONCE per run, at that first settle level, and is never
//     re-armed by later zooms (no ratchet).
//  3. Run ends: normal limits and handlers are restored. A restored run
//     (runActive true on mount) goes through the same steps.
// `zoomLockedRef` tells the follow camera and the recenter to keep the zoom.
const ZOOM_LOCK_QUIET_MS = 1200
const ZOOM_LOCK_FOLLOW_WAIT_MS = 5000
const ZOOM_USER_HANDLERS = [
  'touchZoom',
  'doubleClickZoom',
  'scrollWheelZoom',
  'boxZoom',
  'keyboard',
]
function ZoomRangeLimiter({ runActive, runReady, isFollowing, zoomLockedRef }) {
  const map = useMap()
  const followOn = useDebugFlag('followCamera')
  const followRef = useRef(false)
  followRef.current = Boolean(isFollowing && followOn)
  const disabledRef = useRef([])
  // The zoom the run is locked at (null = not locked). One safety net below
  // reads it, whichever path moved the zoom.
  const limitRef = useRef(null)
  // Debug log on every zoomend: run/lock state, zoom, and the Leaflet and
  // MapLibre (base + labels) minZooms.
  useEffect(() => {
    const log = guarded('zoom-debug-log', () => {
      const gl = (k) => getGlMap(k)?.getMinZoom?.()
      logEvent(
        'zoom',
        `zoomend run=${runActive} ready=${runReady} locked=${zoomLockedRef.current} ` +
          `limit=${limitRef.current} z=${map.getZoom()} min=${map.getMinZoom()} ` +
          `glBase=${gl('base')} glLabels=${gl('labels')}`
      )
    })
    map.on('zoomend', log)
    return () => map.off('zoomend', log)
  }, [map, runActive, runReady, zoomLockedRef])
  // Safety net: while locked, ANY zoom below the limit (programmatic, bounce,
  // restore) snaps back. Listens to 'zoom' too, so it also catches mid-pinch.
  useEffect(() => {
    const snap = guarded('zoom-safety-net', () => {
      const limit = limitRef.current
      if (limit !== null && map.getZoom() < limit - 1e-6) {
        logEvent('zoom', `snap-back z=${map.getZoom()} -> ${limit}`)
        map.setZoom(limit, { animate: false })
      }
    })
    map.on('zoom zoomend', snap)
    return () => map.off('zoom zoomend', snap)
  }, [map])
  useEffect(() => {
    map.setMaxZoom(MAX_MAP_ZOOM)
    // Leaflet clamps a pinch/wheel/double-tap past the limit and eases back.
    if (map.getZoom() > MAX_MAP_ZOOM)
      map.setZoom(MAX_MAP_ZOOM, { animate: false })
  }, [map])
  // Steps 1 and 3.
  useEffect(() => {
    zoomLockedRef.current = false
    limitRef.current = null
    if (!runActive) {
      map.setMinZoom(GLOBE_ENTER_ZOOM)
      return undefined
    }
    // While touchZoom is off Leaflet's CSS flips the map to
    // `touch-action: pinch-zoom` (native WebView zoom, and pageZoomGuard
    // exempts .leaflet-container). `none` for the whole run: Leaflet does its
    // own pan/pinch from touch events. (pan-x pan-y would hand drags to the
    // browser and cancel Leaflet's pointer drag.)
    const container = map.getContainer()
    container.style.touchAction = 'none'
    const stopGesture = (e) => e.preventDefault() // iOS gesture* pinch
    const gestureEvents = ['gesturestart', 'gesturechange', 'gestureend']
    gestureEvents.forEach((n) =>
      container.addEventListener(n, stopGesture, { passive: false })
    )
    // setMinZoom re-clamps the current zoom itself when it is below the floor.
    map.setMinZoom(GLOBE_RUN_MIN_ZOOM)
    disabledRef.current = ZOOM_USER_HANDLERS.filter((n) => map[n]?.enabled?.())
    disabledRef.current.forEach((n) => map[n].disable())
    // Run over (discarded, ended, unmounted): restore the limits and handlers.
    // Each step on its own - the map may already be gone, and a throw here
    // would reach the error boundary.
    return () => {
      zoomLockedRef.current = false
      limitRef.current = null
      container.style.touchAction = ''
      gestureEvents.forEach((n) =>
        container.removeEventListener(n, stopGesture)
      )
      disabledRef.current.forEach((n) =>
        guarded('zoom-restore-handler', () => map[n]?.enable?.())()
      )
      disabledRef.current = []
      guarded('zoom-restore-min', () => map.setMinZoom(GLOBE_ENTER_ZOOM))()
    }
  }, [map, runActive, zoomLockedRef])
  // Step 2.
  useEffect(() => {
    // Locked once per run (limitRef is reset only when the run starts/ends):
    // runReady flapping must not re-lock at a higher zoom.
    if (!runActive || !runReady || limitRef.current !== null) return undefined
    const readyAt = Date.now()
    let timer = null
    const onZoomEvent = () => arm()
    const lock = guarded('zoom-lock-set', () => {
      const limit = Math.min(MAX_MAP_ZOOM, map.getZoom())
      // The first settle level; later zooms never move it. The safety net
      // (limitRef) does the enforcing.
      map.off('zoomstart zoomend', onZoomEvent)
      map.setMinZoom(limit)
      limitRef.current = limit
      zoomLockedRef.current = true
      disabledRef.current.forEach((n) => map[n]?.enable?.())
      logEvent('zoom', `lock set limit=${limit}`)
    })
    const arm = (ms = ZOOM_LOCK_QUIET_MS) => {
      clearTimeout(timer)
      timer = setTimeout(check, ms)
    }
    const check = guarded('zoom-lock-check', () => {
      if (map._animatingZoom) return arm()
      const followingIn =
        followRef.current &&
        map.getZoom() < FOLLOW_ZOOM &&
        Date.now() - readyAt < ZOOM_LOCK_FOLLOW_WAIT_MS
      if (followingIn) return arm(300)
      lock()
    })
    // Only until the lock is set: the route fit, restored view and follow
    // camera each restart the quiet wait.
    map.on('zoomstart zoomend', onZoomEvent)
    arm()
    return () => {
      clearTimeout(timer)
      guarded('zoom-lock-off', () => {
        map.off('zoomstart zoomend', onZoomEvent)
      })()
    }
  }, [map, runActive, runReady, zoomLockedRef])
  return null
}

// Saves the camera when a gesture ends (debounced) and puts it back when the
// map mounts, so an OS-restarted WebView lands where the player was. Not while
// a run is being followed - the GPS camera owns the view then.
function MapViewMemory({ isFollowing }) {
  const map = useMap()
  useEffect(() => {
    if (isFollowing) return
    const saved = loadMapView()
    if (saved && saved.zoom >= GLOBE_ENTER_ZOOM) {
      map.setView([saved.lat, saved.lng], saved.zoom, { animate: false })
      logEvent('map', `view restored z${saved.zoom}`)
    }
  }, [map]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let t = null
    const save = () => {
      clearTimeout(t)
      t = setTimeout(() => {
        const c = map.getCenter()
        saveMapView(c.lat, c.lng, map.getZoom())
      }, 400)
    }
    map.on('moveend', save)
    return () => {
      map.off('moveend', save)
      clearTimeout(t)
    }
  }, [map])
  return null
}

// Creates the globe the first time the player reaches GLOBE_ENTER_ZOOM, and
// only then (nothing exists at any other zoom). It is destroyed again as soon
// as it is hidden (see the effect in TerritoryMap). Never during a run - the
// zoom floor already prevents it, this is the second guard - and never while
// the globe is switched off.
function GlobeHandoff({
  runActive,
  globeOn,
  onGlobeCamera,
  onRevealGlobe,
  globeMountedRef,
}) {
  const map = useMapEvents({
    moveend() {
      if (runActive || !globeOn) return
      const zoom = map.getZoom()
      if (zoom > GLOBE_ENTER_ZOOM) return
      const c = map.getCenter()
      if (!globeMountedRef.current) {
        recordMapBreadcrumb('globe-create', { zoom, heapMB: heapMB() })
      }
      onGlobeCamera({ lat: c.lat, lng: c.lng, zoom: zoom - 1 })
      onRevealGlobe()
    },
  })
  return null
}

function territoryDotsGeoJSON(territories, currentUserId, playerColor) {
  return {
    type: 'FeatureCollection',
    features: territories.map((t) => {
      const [lat, lng] = polygonCentroid(t.points)
      const isMine = Boolean(currentUserId) && t.ownerId === currentUserId
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lng, lat] },
        properties: {
          color: isMine ? playerColor || PLAYER_COLOR : t.color || '#2B2140',
          mine: isMine,
        },
      }
    }),
  }
}

// Zoom at which the whole sphere fits on screen with some space around it.
// A MapLibre globe's radius is its world size over 2π, shrunk by the
// cosine of the center latitude (MapLibre's globe zoom correction).
function globeFitZoom(glMap) {
  const { clientWidth, clientHeight } = glMap.getContainer()
  const targetRadius = 0.42 * Math.min(clientWidth, clientHeight)
  const latScale = Math.max(
    Math.cos((glMap.getCenter().lat * Math.PI) / 180),
    0.3
  )
  return Math.max(Math.log2((targetRadius * 2 * Math.PI) / (512 * latScale)), 0)
}

// The zoomed-out "whole earth" view - a native MapLibre map (not the Leaflet
// bridge, which is locked to Mercator) in globe projection, laid over the
// Leaflet map while it's active. Territories show up as glowing dots, since
// the real polygons are far too small to see from orbit; tapping one dives
// straight back down to it. Mounted invisible from GLOBE_WARM_ZOOM out (see
// GlobeHandoff) and cross-faded in and out over the Leaflet map.
function TerritoryGlobe({
  camera,
  visible,
  styleUrl,
  territories,
  currentUserId,
  playerColor,
  onExit,
  onContextLost,
  onCreateFailed,
}) {
  const containerRef = useRef(null)
  const glMapRef = useRef(null)
  const onExitRef = useRef(onExit)
  onExitRef.current = onExit
  const onLostRef = useRef(onContextLost)
  onLostRef.current = onContextLost
  const onFailedRef = useRef(onCreateFailed)
  onFailedRef.current = onCreateFailed
  const dots = useMemo(
    () => territoryDotsGeoJSON(territories, currentUserId, playerColor),
    [territories, currentUserId, playerColor]
  )
  const dotsRef = useRef(dots)
  dotsRef.current = dots
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const cameraRef = useRef(camera)
  cameraRef.current = camera

  useEffect(() => {
    let glMap
    try {
      glMap = new MapLibreMap({
        container: containerRef.current,
        style: styleUrl || BASEMAP_STYLE_URL,
        transformRequest: mapTransformRequest,
        center: [camera.lng, camera.lat],
        zoom: camera.zoom,
        minZoom: 0,
        maxZoom: GLOBE_EXIT_ZOOM - 1,
        dragRotate: false,
        pitchWithRotate: false,
        // Cheap context: capped pixel ratio, no antialiasing, small tile cache.
        pixelRatio: mapPixelRatio(GLOBE_MAX_PIXEL_RATIO),
        canvasContextAttributes: { antialias: false },
        maxTileCacheSize: GLOBE_TILE_CACHE,
        attributionControl: { compact: true },
      })
    } catch (err) {
      // No WebGL context to be had: stay on the flat map, never reload.
      logEvent('globe', `create failed: ${err?.message || err}`)
      onFailedRef.current?.()
      return undefined
    }
    glMap.touchZoomRotate.disableRotation()
    glMapRef.current = glMap

    // A lost WebGL context leaves a blank sphere. MapLibre restores itself on
    // 'webglcontextrestored', but the flat map is right there - drop back to
    // it and let the globe be re-created fresh on the next zoom-out.
    glMap.on('webglcontextlost', (e) => {
      // Keep the browser from "restoring" the context behind our back: the
      // flat map is right there and the globe is re-created fresh next time.
      e?.originalEvent?.preventDefault?.()
      logEvent('globe', 'webgl context lost')
      onLostRef.current?.()
    })
    // Pre-render the whole-earth zoom while still hidden, so pulling back
    // into space on reveal draws from cached tiles instead of popping them
    // in mid-flight - then go back to shadowing the Leaflet camera.
    glMap.once('load', () => {
      if (visibleRef.current) return
      glMap.jumpTo({ zoom: globeFitZoom(glMap) })
      glMap.once('idle', () => {
        if (visibleRef.current) return
        const c = cameraRef.current
        glMap.jumpTo({ center: [c.lng, c.lat], zoom: c.zoom })
      })
    })

    glMap.on('styledata', () => hideSymbolLayers(glMap))
    glMap.on('style.load', () => {
      glMap.setProjection({ type: 'globe' })
      glMap.setSky({ 'atmosphere-blend': 1 })
      hideSymbolLayers(glMap)
      // The zone overlay is flat-map only: the globe never gets any of it.
      glMap.addSource('territory-dots', {
        type: 'geojson',
        data: dotsRef.current,
      })
      glMap.addLayer({
        id: 'territory-dots-glow',
        type: 'circle',
        source: 'territory-dots',
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': ['case', ['get', 'mine'], 14, 10],
          'circle-opacity': 0.3,
          'circle-blur': 0.8,
        },
      })
      glMap.addLayer({
        id: 'territory-dots',
        type: 'circle',
        source: 'territory-dots',
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': ['case', ['get', 'mine'], 6, 4],
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2,
        },
      })
    })
    glMap.on('click', 'territory-dots', (e) => {
      const [lng, lat] = e.features[0].geometry.coordinates
      // The whole dive happens in MapLibre (which flattens the globe into a
      // regular map as it nears the ground) - one continuous camera move
      // instead of two maps handing off halfway down.
      glMap.setMaxZoom(GLOBE_DIVE_ZOOM - 1)
      glMap.flyTo({
        center: [lng, lat],
        zoom: GLOBE_DIVE_ZOOM - 1,
        duration: 2600,
        curve: 1.6,
      })
    })
    glMap.on('mouseenter', 'territory-dots', () => {
      glMap.getCanvas().style.cursor = 'pointer'
    })
    glMap.on('mouseleave', 'territory-dots', () => {
      glMap.getCanvas().style.cursor = ''
    })
    glMap.on(
      'zoomend',
      guarded('globe-zoomend', () => {
        // Hidden, it's only following Leaflet (see the camera effect below).
        if (!visibleRef.current) return
        if (glMap.getZoom() < GLOBE_EXIT_ZOOM - 1 - 0.05) return
        const c = glMap.getCenter()
        onExitRef.current({
          lat: c.lat,
          lng: c.lng,
          zoom: Math.round(glMap.getZoom() + 1),
        })
      })
    )

    return () => {
      glMapRef.current = null
      try {
        // Hand the WebGL context back now instead of waiting for the GC:
        // iOS caps the live contexts per page.
        glMap
          .getCanvas()
          ?.getContext?.('webgl2')
          ?.getExtension?.('WEBGL_lose_context')
          ?.loseContext()
      } catch {
        // already lost / torn down
      }
      try {
        glMap.remove()
      } catch {
        // a half-built map must not break the unmount
      }
    }
    // The camera is only the starting view - re-creating on every change
    // would fight the player's own panning.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl])

  // Back from the background: re-measure and repaint (the backbuffer may be
  // gone; a lost context is reported through webglcontextlost above).
  useEffect(
    () =>
      onAppActivityChange((active) => {
        if (!active) return
        try {
          glMapRef.current?.resize()
          glMapRef.current?.triggerRepaint()
        } catch {
          // mid-teardown
        }
      }),
    []
  )

  // While hidden, mirror the Leaflet camera so the reveal lines up exactly
  // with the flat map it fades in over.
  useEffect(() => {
    if (visibleRef.current) return
    glMapRef.current?.jumpTo({
      center: [camera.lng, camera.lat],
      zoom: camera.zoom,
    })
  }, [camera])

  // The handoff zoom is still close enough that the sphere overflows the
  // screen - on reveal, pull back into space until the whole round globe
  // fits, while it fades in.
  useEffect(() => {
    const glMap = glMapRef.current
    if (!visible || !glMap) return
    // Undo a previous dot dive's raised cap (resetting it at the end of the
    // dive itself would clamp the zoom and fire a second handoff).
    glMap.setMaxZoom(GLOBE_EXIT_ZOOM - 1)
    // The reveal and Leaflet's last camera update land in the same render,
    // so the camera effect above skipped it - start from it here instead.
    glMap.jumpTo({
      center: [camera.lng, camera.lat],
      zoom: camera.zoom,
    })
    glMap.flyTo({ zoom: globeFitZoom(glMap), duration: 1600, curve: 1.2 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  useEffect(() => {
    glMapRef.current?.getSource('territory-dots')?.setData(dots)
  }, [dots])

  return (
    <div
      className={`territory-globe${visible ? ' is-visible' : ''}`}
      ref={containerRef}
    />
  )
}

// Captures the Leaflet map instance for controls that render outside
// MapContainer (see LocateButton below) and so can't reach it via useMap()
// themselves.
function CaptureMapInstance({ onReady }) {
  const map = useMap()
  useEffect(() => {
    onReady(map)
  }, [map, onReady])
  return null
}

// Floating "locate me" FAB, styled after Pokémon GO's compass button.
// Rendered as a sibling of the tilted map div (not a MapContainer child) so
// the persistent close-in tilt (see ZoomTiltEffect) never warps it.
const LOCATE_DEBOUNCE_MS = 300

// Uses the latest fix from the already-running watcher (no new GPS request
// per tap) and pans there quickly. With no real fix yet it shows a short
// loading state and recenters as soon as the first one lands.
function LocateButton({ map, location, hasFix, onLocated, keepZoom = false }) {
  const [error, setError] = useState(null)
  const [waiting, setWaiting] = useState(false)
  const lastTapRef = useRef(0)

  useEffect(() => {
    if (!error) return
    const timeout = setTimeout(() => setError(null), 4500)
    return () => clearTimeout(timeout)
  }, [error])

  const goTo = useCallback(
    (loc) => {
      onLocated?.()
      // Newest fix of the running watcher, no animation. Zoom only changes
      // outside a run (home map), and then in one step, not a flight.
      const target = latestRunPosition(loc, gpsFeedStats().last) || loc
      map.setView(
        [target.lat, target.lng],
        keepZoom ? map.getZoom() : MAX_MAP_ZOOM,
        { animate: false }
      )
    },
    [map, onLocated, keepZoom]
  )

  useEffect(() => {
    if (!waiting) return undefined
    if (hasFix && location) {
      setWaiting(false)
      goTo(location)
      return undefined
    }
    const timeout = setTimeout(() => {
      setWaiting(false)
      setError('Could not find your location right now.')
    }, 8000)
    return () => clearTimeout(timeout)
  }, [waiting, hasFix, location, goTo])

  function handleClick(e) {
    e.stopPropagation()
    const now = performance.now()
    if (now - lastTapRef.current < LOCATE_DEBOUNCE_MS) return
    lastTapRef.current = now
    setError(null)
    if (hasFix && location) goTo(location)
    else setWaiting(true)
  }

  return (
    <>
      <button
        type="button"
        className={`territory-map-locate${waiting ? ' is-loading' : ''}`}
        aria-busy={waiting}
        onClick={handleClick}
        onMouseDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        aria-label="Recenter on my location"
        title="Recenter"
        data-tour="recenter"
      >
        <IconCrosshairs />
      </button>
      {error && (
        <div
          className="territory-map-locate-error"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {error}
        </div>
      )}
    </>
  )
}

// Leaflet's default SVG renderer only buffers a small padding (10% of the
// viewport) beyond what's visible, so panning/dragging (a "hover" drag on a
// touch device) past that buffer visibly clips territory polygons until the
// gesture ends and Leaflet redraws around the new center. A much larger
// padding keeps a wide buffer of polygons pre-rendered around the visible
// area so ordinary pans don't visibly crop anything before the redraw.
const territoryRenderer = L.svg({ padding: 1 })
// During a run (no glow, no hatch, nothing animated on the polygons) they are
// painted on one canvas instead of one SVG node per polygon.
const runTerritoryRenderer = L.canvas({ padding: 0.3 })

export default function TerritoryMap({
  center,
  playerLocation,
  hasFix = true,
  snapToPlayer = false,
  territories,
  livePath,
  currentUserId,
  highlightOwnerId,
  highlightParcelId,
  focusTerritory = null,
  onFocusDismiss,
  avatarSrc,
  playerHeading,
  playerColor,
  trailColor,
  mapStyleUrl,
  zones = null,
  ambience,
  animatedMarkerHero: animatedMarkerHeroProp,
  heroEmoteAsset = null,
  heroEmotePaused = false,
  playerMoving,
  movingSlowly = false, // moving at all - drives the ground direction cone
  isFollowing,
  isTracking = false,
  onUserPan,
  isLoopRun = true,
  drawActive = false,
  onDrawPoint,
  drawPoints,
  viewRoutePoints,
  ownRoutesOverlay,
  onRouteClick,
  routeGuidanceLine,
  routeOffCourse = false,
  routeAnchorPoint,
  reviewRun = null,
  onParcelClick,
  runActive = false,
  // null | 'count' (3-2-1) | 'go': where the start countdown is.
  startPhase = null,
  // The run's own camera can start moving: tracking has begun (or indoor).
  runReady = false,
  onMapReady,
  headingUp = false, // follow mode: true = heading-up, false = north-up
  recenterTick = 0, // bumped by the run's recenter button
}) {
  const routeAnchorIcon = useMemo(() => buildRouteAnchorIcon(), [])
  // The dashed closing preview only makes sense for a territory-conquer loop
  // run - a PvP race or club-war run has no "loop" to close, so drawing a
  // line from the last point back to the first there was just visual noise.
  // `reviewRun` ({ claimRing }): a finished run awaiting submit. The whole run
  // is a thin line and ONLY the loop the server would claim is shaded (a
  // lasso's lead-in stays unshaded); no ring = nothing claimable, no shading.
  const claimRing =
    reviewRun?.claimRing?.length >= 3 ? reviewRun.claimRing : null
  const showPreview = isLoopRun && livePath.length >= 3 && !reviewRun
  const rootRef = useRef(null)
  const tiltRef = useRef(null)
  // Which parts of the run-mode switch have been reached (RunStartSequencer).
  const [stage, setStage] = useState(NO_STAGE)
  const runHeavy = runActive && stage.heavy
  // Heading-up rotation during a run (see MapRotation.jsx). `rotInfo` only
  // changes a few times per run (bucketed), never per GPS fix.
  const rotateSetting = useRotateWhileRunning()
  const tiltOn = useDebugFlag('tilt')
  const rotationEnabled =
    MAP_ROTATION_ENABLED &&
    tiltOn &&
    rotateSetting &&
    isTracking &&
    stage.rotate
  const mapDebugRef = useRef(null)
  const mapDebug = useMapDebug()
  const [rotInfo, setRotInfo] = useState({ rot: 0 })
  const [showRotationHint, setShowRotationHint] = useState(false)
  const handleRotationInfo = useCallback((info) => {
    setRotInfo({ rot: info.rot })
    if (info.hint) setShowRotationHint(true)
  }, [])
  const hideRotationHint = useCallback(() => setShowRotationHint(false), [])
  const mapTurned = Math.abs((((rotInfo.rot % 360) + 540) % 360) - 180) > 1
  // Shared between NavigationCameraEffect and UserPanDetector so the
  // latter can ignore the former's own programmatic re-center.
  const programmaticMoveRef = useRef(false)
  // True once the run's zoom lock is set (see ZoomRangeLimiter).
  const zoomLockedRef = useRef(false)
  const [mapInstance, setMapInstance] = useState(null)
  // Non-null while the globe is mounted (warm or showing) - the Leaflet
  // camera it follows while hidden. See GlobeHandoff.
  const [globeCamera, setGlobeCamera] = useState(null)
  const [globeVisible, setGlobeVisible] = useState(false)
  const globeMountedRef = useRef(false)
  globeMountedRef.current = Boolean(globeCamera)
  const lowMemory = useLowMemory()
  const flags = useDebugFlags()
  const globeOn = isGlobeAllowed() && !lowMemory && flags.globe
  // The globe is gone (disposed, or its context was lost): never leave the
  // visible flag up, or the next mount would fade in on its own.
  useEffect(() => {
    if (!globeCamera) setGlobeVisible(false)
  }, [globeCamera])
  // A run starts, or the globe is switched off / unavailable: tear it down.
  useEffect(() => {
    if (runActive || !globeOn) {
      setGlobeVisible(false)
      setGlobeCamera(null)
    }
  }, [runActive, globeOn])
  // Hidden = gone. After the fade-out the globe is unmounted, which runs
  // map.remove() and releases its WebGL context.
  useEffect(() => {
    if (!globeCamera || globeVisible) return undefined
    const t = setTimeout(() => setGlobeCamera(null), GLOBE_FADE_MS + 150)
    return () => clearTimeout(t)
  }, [globeCamera, globeVisible])
  // While the globe is up the flat map underneath is paused: its overlays
  // (territories, weather) unmount once the fade-in has covered them, and the
  // tilt container stops being painted (CSS .is-globe). They come back when the
  // globe is dismissed.
  const [flatPaused, setFlatPaused] = useState(false)
  useEffect(() => {
    if (!globeVisible) {
      setFlatPaused(false)
      return undefined
    }
    const t = setTimeout(() => setFlatPaused(true), GLOBE_FADE_MS + 100)
    return () => clearTimeout(t)
  }, [globeVisible])
  const baseGlMapRef = useRef(null)
  // Leaflet is lined up underneath first, and the globe only fades once the
  // flat map has finished drawing there - otherwise the fade reveals tiles
  // still popping in.
  function exitGlobe(view) {
    const baseGl = baseGlMapRef.current
    if (!view || !mapInstance || !baseGl) {
      setGlobeVisible(false)
      return
    }
    mapInstance.setView([view.lat, view.lng], view.zoom, { animate: false })
    let done = false
    const reveal = () => {
      if (done) return
      done = true
      setGlobeVisible(false)
    }
    baseGl.once('idle', reveal)
    setTimeout(reveal, GLOBE_EXIT_WAIT_MS)
  }

  // Anything that moves the Leaflet camera itself (a tracked run, flying to
  // a highlighted territory) needs the globe out of the way to be seen.
  useEffect(() => {
    if (isFollowing || highlightOwnerId || highlightParcelId) {
      setGlobeVisible(false)
    }
  }, [isFollowing, highlightOwnerId, highlightParcelId])
  // Heavy decoration switches: the hidden debug panel (mapDebugFlags) and low
  // memory. `lite` = a run is active: no hatch / glow on territories.
  const heroAnimOn = flags.heroAnim
  const territoriesOn = flags.territoryLayers
  // Sprite animation off = the static avatar marker instead of the sheet.
  const animatedMarkerHero = heroAnimOn ? animatedMarkerHeroProp : null

  // `{playerLocation && <PlayerMarker/>}` below used to gate on
  // playerLocation directly - GamePage.jsx's own playerLocation always
  // falls back through liveLocation to a hardcoded DEFAULT_CENTER today,
  // so in practice that's never actually hit null, but it stayed one
  // dropped/null GPS fix away from unmounting (and therefore recreating
  // from scratch - a fresh Leaflet marker, no previous position to tween
  // from) the one marker instance every other hook in this file (see
  // useSmoothMarkerPosition/Heading's own comments) was specifically
  // built to keep alive and update in place. Holding the last real fix in
  // a ref and falling back to it removes that path entirely regardless of
  // what upstream ever does - the marker now only ever unmounts on this
  // component's own unmount, never on a single bad fix.
  const lastKnownLocationRef = useRef(playerLocation || null)
  if (playerLocation) lastKnownLocationRef.current = playerLocation
  const markerLocation = playerLocation || lastKnownLocationRef.current
  // Dev-only: if this ever logs, a real gap got past the fallback above
  // (the very first render, before any fix has ever arrived) - a fresh
  // signal for the next time "the character vanished" gets reported,
  // instead of needing to re-derive it from a user's description again.
  if (import.meta.env.DEV && !markerLocation) {
    console.debug(
      '[TerritoryMap] player marker hidden - no position available yet (no fix, no center fallback upstream)'
    )
  }
  // The icon (and its CSS run-cycle animation) only needs rebuilding on an
  // idle<->running swap - which way he's actually FACING is applied
  // separately, imperatively, by useSpriteFacing inside PlayerMarker (see
  // heading prop below), so a heading change never touches this at all.
  const playerMarkerIcon = useMemo(
    () =>
      animatedMarkerHero
        ? buildAnimatedMarkerIcon(animatedMarkerHero, playerMoving)
        : buildPlayerMarkerIcon(
            avatarSrc || defaultAvatarImage,
            defaultAvatarImage
          ),
    [animatedMarkerHero, playerMoving, avatarSrc]
  )
  // The facing mirror only ever applies inside an actual tracked run -
  // outside one (the home/HUD screen, where this same marker still
  // renders at the player's live position) playerHeading keeps updating
  // off passive GPS course the whole time the game is open, not just
  // while running (see its own effect in GamePage.jsx), so without this
  // isTracking gate the character would visibly flip to match wherever
  // the player happens to be physically walking/driving even when no run
  // is in progress - this was the actual cause of the "tilts randomly on
  // the HUD" bug, not a leftover compass listener (useDeviceHeading was
  // already fully removed - see its own deletion). Also still null, same
  // as before, for a hero with no real directional sprite - a flat round
  // avatar photo has no "facing" to show (see useSpriteFacing's own null
  // guard).
  // Which way he faces ON SCREEN: with the map turned to the runner's
  // heading that is ~straight up (no mirror); with north up it is the real
  // heading.
  // While heading-up the hero always points up, whatever the GPS says.
  const headingUpActive = rotationEnabled && isFollowing && headingUp
  const screenHeading = headingUpActive
    ? 0
    : (((playerHeading + rotInfo.rot) % 360) + 360) % 360
  const markerHeading = animatedMarkerHero && isTracking ? screenHeading : null
  // The ground cone: only while moving on a map that is not turned.
  const coneDeg =
    isTracking && movingSlowly && !mapTurned ? screenHeading : null
  // Equipped emote on the HUD hero - only on the home screen: a run (or any
  // moving state) keeps the run/idle sprite exactly as before. Memoized so
  // the sprite layer only sees a new object when something real changes.
  const emoteActive = Boolean(
    heroEmoteAsset && animatedMarkerHero && !isTracking && !playerMoving
  )
  const hudEmote = useMemo(
    () =>
      emoteActive
        ? {
            heroKey: animatedMarkerHero,
            asset: heroEmoteAsset,
            paused: heroEmotePaused,
          }
        : null,
    [emoteActive, animatedMarkerHero, heroEmoteAsset, heroEmotePaused]
  )

  // Warm the cache so switching idle -> running never shows a blank frame.
  useEffect(() => {
    if (!animatedMarkerHero) return
    Object.values(getHero(animatedMarkerHero).map).forEach(({ src }) => {
      new Image().src = src
    })
  }, [animatedMarkerHero])

  // What is actually drawn: only territories in the padded viewport, at most
  // 300 (own first, then nearest the centre), outlines simplified for the zoom,
  // and in a run only the player's own below zoom 14 (utils/territoryView.js).
  const [view, setView] = useState(null)
  const statsRef = useRef({ parcels: 0, merged: 0, shown: 0 })
  const skippedLoggedRef = useRef(0)
  // Biggest first = drawn first, so a smaller territory always paints ON TOP of
  // the bigger one it sits inside (SVG paints in document order).
  const mergedTerritories = useMemo(
    () =>
      mergeOwnerTerritories((territories || []).filter(Boolean)).sort(
        (a, b) => (b.area || 0) - (a.area || 0)
      ),
    [territories]
  )
  const focusKey = focusTerritory?.key ?? null
  const shownTerritories = useMemo(() => {
    try {
      return selectTerritories(mergedTerritories, {
        view,
        runActive,
        currentUserId,
        keep: focusKey
          ? (t) => t.sourceIds?.includes(focusKey) || t.id === focusKey
          : null,
        onSkip: (n) => {
          if (n !== skippedLoggedRef.current) {
            skippedLoggedRef.current = n
            logEvent('territory', `skipped ${n} bad territories (geometry)`)
          }
        },
      })
    } catch (e) {
      // Never let the selection take the screen down: draw nothing this round.
      logEvent('territory', `selection failed: ${e?.name}: ${e?.message}`)
      return []
    }
  }, [mergedTerritories, view, runActive, currentUserId, focusKey])
  statsRef.current = {
    parcels: territories.length,
    merged: mergedTerritories.length,
    shown: shownTerritories.length,
  }
  // Shield state is re-read once a minute (no requests): an expired shield
  // drops its outline + marker with the next tick.
  const hasShields = useMemo(
    () => mergedTerritories.some((t) => t.shieldedUntilMs),
    [mergedTerritories]
  )
  const shieldNow = useMinuteNow(hasShields)
  const shieldedIds = useMemo(
    () =>
      new Set(
        mergedTerritories
          .filter((t) => t.shieldedUntilMs && t.shieldedUntilMs > shieldNow)
          .map((t) => t.id)
      ),
    [mergedTerritories, shieldNow]
  )

  return (
    <div
      ref={rootRef}
      className={`territory-map${globeVisible ? ' is-globe' : ''}${flatPaused ? ' is-flat-paused' : ''}${runHeavy ? ' is-run' : ''}${focusTerritory ? ' is-focus-locked' : ''}`}
      style={
        ambience?.filter ? { '--ambience-filter': ambience.filter } : undefined
      }
    >
      {/* Flat, top-down (RUN_PITCH). This div is also the heading-up rotor
          (see MapRotation.jsx). */}
      <div className="territory-map-tilt" ref={tiltRef}>
        <MapContainer
          center={[center.lat, center.lng]}
          zoom={17}
          maxZoom={MAX_MAP_ZOOM}
          // A pinch past minZoom otherwise zooms out visually and only
          // bounces back on release - to the player that IS zooming out.
          bounceAtZoomLimits={false}
          scrollWheelZoom
          zoomControl={false}
          attributionControl={false}
          renderer={territoryRenderer}
        >
          <PokemonStyleBaseLayer
            styleUrl={mapStyleUrl}
            onReady={onMapReady}
            glMapRef={baseGlMapRef}
            zones={zones}
          />

          {/* Its own boundary: a failure here hides only the territory
              layer (fallback = nothing) and retries when the list changes. */}
          <ErrorBoundary
            name="territories"
            fallback={<></>}
            resetKey={shownTerritories}
          >
            <TerritoryLayers
              territories={shownTerritories}
              shieldedIds={shieldedIds}
              currentUserId={currentUserId}
              highlightParcelId={highlightParcelId}
              highlightOwnerId={highlightOwnerId}
              playerColor={playerColor}
              night={ambience?.phase === 'night'}
              lite={runHeavy}
              hidden={flatPaused || !territoriesOn}
            />
          </ErrorBoundary>
          <TerritoryHitLayer
            territories={mergedTerritories}
            drawActive={drawActive || Boolean(focusTerritory)}
            locked={runActive}
            onParcelClick={onParcelClick}
          />

          <LiveRunPath
            path={livePath}
            color={trailColor || '#E63946'}
            weight={reviewRun ? 2 : 4}
          />

          {claimRing && (
            <Polygon
              positions={toLatLngs(claimRing)}
              pathOptions={{
                color: '#FFC94D',
                weight: 2,
                fillColor: '#FFC94D',
                fillOpacity: 0.3,
              }}
              interactive={false}
            />
          )}

          {showPreview && (
            <Polygon
              positions={toLatLngs(livePath)}
              pathOptions={{
                color: '#FFC94D',
                weight: 2,
                dashArray: '6 8',
                fillColor: '#FFC94D',
                fillOpacity: 0.15,
              }}
            />
          )}

          {markerLocation && (
            <PlayerMarker
              playerLocation={markerLocation}
              icon={playerMarkerIcon}
              heading={markerHeading}
              coneDeg={coneDeg}
              emote={hudEmote}
              snap={snapToPlayer}
            />
          )}

          {/* Route drawing/viewing - always a plain line, never a filled
                polygon (that's reserved for the territory-conquer loop
                preview above). */}
          {/* Every route the owner has drawn, always on (not gated by
                "viewing" one) - thinner than the actively-viewed line
                below so that one still reads as the highlighted one if
                they happen to be the same route. */}
          {/* Dashed, not solid, on every route line - against a filled
                territory polygon underneath it (same-ish blue/dark
                palette as some territory colours), a solid line can
                nearly disappear into the fill; a dash pattern keeps
                reading as "a line" no matter what's under it. */}
          {ownRoutesOverlay?.map(
            (route) =>
              route.points?.length > 0 && (
                <Polyline
                  key={route.id}
                  positions={toLatLngs(route.points)}
                  pathOptions={{
                    color: '#4d9bff',
                    weight: 3,
                    opacity: 0.6,
                    dashArray: '10 8',
                  }}
                  eventHandlers={{
                    click: (e) => {
                      // While drawing, let the tap fall through to the
                      // map (plants a point) instead of opening this.
                      if (drawActive) return
                      // Same as tapping it from My Routes - opens the
                      // same popup (Run This Route / Share with Club).
                      L.DomEvent.stopPropagation(e)
                      onRouteClick?.(route.id)
                    },
                  }}
                />
              )
          )}
          {drawPoints && drawPoints.length > 0 && (
            <Polyline
              positions={toLatLngs(drawPoints)}
              pathOptions={{ color: '#4d9bff', weight: 5, dashArray: '10 8' }}
            />
          )}
          {viewRoutePoints && viewRoutePoints.length > 0 && (
            <Polyline
              positions={toLatLngs(viewRoutePoints)}
              pathOptions={{
                color: '#4d9bff',
                weight: 5,
                dashArray: '10 8',
              }}
            />
          )}
          {/* Google Maps' own "line to destination" while driving/
                walking - the whole remaining path from wherever the
                runner actually is right now to the route's end, not just
                a short stretch ahead. Re-rendered fresh on every GPS fix
                (routeGuidanceLine is a new array each time), so the
                covered ground drops off the front of it live as they
                progress instead of the line staying a fixed length -
                this replaces the static full-route line (see
                viewRoutePoints above) while actually running it. Red
                while off-route, same as the turn HUD's own cue. */}
          {routeGuidanceLine && routeGuidanceLine.length > 1 && (
            <Polyline
              positions={toLatLngs(routeGuidanceLine)}
              pathOptions={{
                color: routeOffCourse ? '#ff5a4d' : '#4d9bff',
                weight: 6,
                opacity: 0.95,
              }}
            />
          )}
          {routeAnchorPoint && (
            <Marker
              position={[routeAnchorPoint.lat, routeAnchorPoint.lng]}
              icon={routeAnchorIcon}
              title="Route start"
              zIndexOffset={900}
              eventHandlers={{
                click: (e) => L.DomEvent.stopPropagation(e),
              }}
            />
          )}
          <DrawClickCatcher active={drawActive} onPoint={onDrawPoint} />
          <FitRouteBounds points={viewRoutePoints} />

          <FocusHighlight
            highlightOwnerId={highlightOwnerId}
            highlightParcelId={highlightParcelId}
            focusActive={Boolean(focusTerritory)}
            territories={territories}
            playerLocation={playerLocation}
          />
          <TerritoryFocusLayer
            focus={focusTerritory}
            onDismiss={onFocusDismiss}
          />
          {focusTerritory && (
            <TerritoryReveal
              key={`focus-${focusTerritory.key}`}
              points={focusTerritory.points}
              holes={focusTerritory.holes}
              polygons={focusTerritory.polygons}
              color={focusTerritory.color || '#FFFFFF'}
              origin={null}
              onDone={() => {}}
            />
          )}
          <InvalidateSizeOnMount />
          <SnapToPlayer active={snapToPlayer} playerLocation={playerLocation} />
          <InvalidateSizeOnResume glMapRef={baseGlMapRef} />
          <ZoomGate />
          <RunStartSequencer
            startPhase={startPhase}
            isTracking={isTracking}
            playerLocation={playerLocation}
            onStage={setStage}
          />
          <ViewportReporter onView={setView} statsRef={statsRef} />
          <ZoomRangeLimiter
            runActive={runActive}
            runReady={runReady}
            isFollowing={isFollowing}
            zoomLockedRef={zoomLockedRef}
          />
          <MapViewMemory isFollowing={isFollowing} />
          <GlobeHandoff
            runActive={runActive}
            globeOn={globeOn}
            onGlobeCamera={setGlobeCamera}
            onRevealGlobe={() => setGlobeVisible(true)}
            globeMountedRef={globeMountedRef}
          />
          <MarkerZoomScaleEffect />
          <NavigationCameraEffect
            isFollowing={isFollowing && stage.follow}
            playerLocation={playerLocation}
            programmaticMoveRef={programmaticMoveRef}
            zoomLockedRef={zoomLockedRef}
            recenterTick={recenterTick}
          />
          <UserPanDetector
            isFollowing={isFollowing}
            programmaticMoveRef={programmaticMoveRef}
            onUserPan={onUserPan}
          />
          {MAP_ROTATION_ENABLED && (
            <MapRotationController
              rotorRef={tiltRef}
              rootRef={rootRef}
              glMapRef={baseGlMapRef}
              enabled={rotationEnabled}
              following={isFollowing && stage.follow}
              headingUp={headingUp}
              debugRef={mapDebugRef}
              onInfo={handleRotationInfo}
            />
          )}
          <CaptureMapInstance onReady={setMapInstance} />
          {!flatPaused && <WeatherLayer ambience={ambience} />}
        </MapContainer>
      </div>
      {globeCamera && globeOn && !runActive && (
        <TerritoryGlobe
          camera={globeCamera}
          visible={globeVisible}
          styleUrl={mapStyleUrl}
          territories={mergedTerritories}
          currentUserId={currentUserId}
          playerColor={playerColor}
          onExit={exitGlobe}
          onContextLost={() => {
            recordMapBreadcrumb('globe-context-lost', { heapMB: heapMB() })
            setGlobeVisible(false)
            setGlobeCamera(null)
          }}
          onCreateFailed={() => {
            recordMapBreadcrumb('globe-create-failed', { heapMB: heapMB() })
            setGlobeVisible(false)
            setGlobeCamera(null)
          }}
        />
      )}
      {/* Hidden mid-run - GamePage's own Free/Follow location buttons sit in
          this exact spot then and fully replace it. */}
      {mapInstance && !isTracking && !focusTerritory && (
        <LocateButton
          map={mapInstance}
          location={playerLocation}
          hasFix={hasFix}
          onLocated={() => exitGlobe()}
          keepZoom={runActive}
        />
      )}
      {MAP_ROTATION_ENABLED && (
        <MapCompass visible={rotationEnabled && mapTurned} rot={rotInfo.rot} />
      )}
      {MAP_ROTATION_ENABLED && mapDebug && isTracking && (
        <MapDebugPanel debugRef={mapDebugRef} />
      )}
      {MAP_ROTATION_ENABLED && showRotationHint && rotationEnabled && (
        <RotationHint onDone={hideRotationHint} />
      )}
      {/* Leaflet's own attribution control lives inside .territory-map-tilt
          (attributionControl={false} above) - this renders instead of it,
          outside that subtree so it never rotates while chasing. No
          "Leaflet" credit (that was this library's own prefix text, not
          a tile-provider requirement - dropped the same way
          L.control.attribution({ prefix: false }) would). Hidden while
          the globe is up since TerritoryGlobe carries its own (MapLibre's
          native compact attribution control) one. */}
      {claimRing && (
        <p className="territory-map-claim-note" data-testid="claim-note">
          Shaded = claimed territory
        </p>
      )}
      {!globeVisible && (
        <MapAttribution className="territory-map-attribution-anchor">
          {mapConfig.attribution.links.map((credit, i) => (
            <Fragment key={credit.label}>
              {i > 0 && ' '}
              {credit.prefix}
              {credit.href ? (
                <a
                  href={credit.href}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => openExternal(credit.href, e)}
                >
                  {credit.label}
                </a>
              ) : (
                credit.label
              )}
            </Fragment>
          ))}
        </MapAttribution>
      )}
    </div>
  )
}
