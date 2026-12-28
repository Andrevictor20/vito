/**
 * Geometria vetorial canônica 500x500 do mascote Vito.
 * Compartilhada entre o renderizador GPU Skia (nativo) e o fallback SVG Reanimated (web).
 */

export const MASCOT_VIEWBOX_SIZE = 500;

export const BODY_FILL_PATHS = [
  'M 53 372 C 41 360, 35 345, 35 329 A 36 43 0 0 1 71 286 A 30 25 0 0 1 101 311 A 18 17 0 0 1 83 328 C 78 342, 78 350, 88 354 A 40 45 0 0 0 53 372 Z',
  'M 447 372 C 459 360, 465 345, 465 329 A 36 43 0 0 0 429 286 A 30 25 0 0 0 399 311 A 18 17 0 0 0 417 328 C 422 342, 422 350, 412 354 A 40 45 0 0 1 447 372 Z',
  'M 88 354 C 122 354, 141.8 325.8, 126 301 A 147 147 0 1 1 374 301 C 358.2 325.8, 378 354, 412 354 A 40 45 0 0 1 452 399 A 52 53 0 0 1 400 452 C 380 452, 362 447, 351 434 A 53 53 0 0 1 303 465 A 53 53 0 0 1 250 412 A 53 53 0 0 1 197 465 A 53 53 0 0 1 149 434 C 138 447, 120 452, 100 452 A 52 53 0 0 1 48 399 A 40 45 0 0 1 88 354 Z',
] as const;

export const BODY_STROKE_PATHS = [
  'M 53 372 C 41 360, 35 345, 35 329 A 36 43 0 0 1 71 286 A 30 25 0 0 1 101 311 A 18 17 0 0 1 83 328 A 13 14 0 0 1 70 314',
  'M 447 372 C 459 360, 465 345, 465 329 A 36 43 0 0 0 429 286 A 30 25 0 0 0 399 311 A 18 17 0 0 0 417 328 A 13 14 0 0 0 430 314',
  'M 88 354 C 122 354, 141.8 325.8, 126 301 A 147 147 0 1 1 374 301 C 358.2 325.8, 378 354, 412 354',
  'M 149 434 C 138 447, 120 452, 100 452 A 52 53 0 0 1 48 399 A 40 45 0 0 1 88 354 A 29 31 0 0 1 117 385 A 21 27 0 0 1 96 412 A 17 17 0 0 1 79 395 A 8 11 0 0 1 86 384',
  'M 351 434 C 362 447, 380 452, 400 452 A 52 53 0 0 0 452 399 A 40 45 0 0 0 412 354 A 29 31 0 0 0 383 385 A 21 27 0 0 0 404 412 A 17 17 0 0 0 421 395 A 8 11 0 0 0 414 384',
  'M 250 368 L 250 412 A 53 53 0 0 1 197 465 A 53 53 0 0 1 144 412 A 42 45 0 0 1 186 367 A 34 32 0 0 1 220 399 A 24 27 0 0 1 196 426 A 21 20 0 0 1 175 406 A 8 12 0 0 1 183 394',
  'M 250 368 L 250 412 A 53 53 0 0 0 303 465 A 53 53 0 0 0 356 412 A 42 45 0 0 0 314 367 A 34 32 0 0 0 280 399 A 24 27 0 0 0 304 426 A 21 20 0 0 0 325 406 A 8 12 0 0 0 317 394',
] as const;

export const BOWTIE_WING_PATHS = [
  'M 211 299 C 211 295, 215 293, 219 295 L 244 307 L 244 325 L 219 337 C 215 339, 211 337, 211 333 Z',
  'M 289 299 C 289 295, 285 293, 281 295 L 256 307 L 256 325 L 281 337 C 285 339, 289 337, 289 333 Z',
] as const;

export const HAPPY_EYE_PATHS = [
  'M 190 220 C 198 194, 220 194, 228 220',
  'M 272 220 C 280 194, 302 194, 310 220',
] as const;

export const SLEEPING_EYE_PATHS = [
  'M 190 214 C 198 232, 220 232, 228 214',
  'M 272 214 C 280 232, 302 232, 310 214',
] as const;

export const HAT_BRIM_PATH = 'M -64 -2 Q 0 11 64 -2';

export const SPARKLE_CROSS_PATHS = [
  'M 74 140 L 74 176 M 56 158 L 92 158',
  'M 432 168 L 432 198 M 417 183 L 447 183',
] as const;

export const SPARKLE_DOTS = [
  { cx: 105, cy: 96, r: 6 },
  { cx: 410, cy: 238, r: 6 },
] as const;

export const ALERT_LINES = [
  { x1: 115, y1: 88, x2: 90, y2: 62 },
  { x1: 168, y1: 54, x2: 155, y2: 22 },
  { x1: 88, y1: 142, x2: 54, y2: 132 },
] as const;

export const THINKING_DOTS = [
  { cx: 404, cy: 148, r: 10 },
  { cx: 432, cy: 112, r: 15 },
  { cx: 456, cy: 66, r: 21 },
] as const;

export const ZZZ_PATHS = [
  { d: 'M 386 150 H 414 L 386 180 H 414', ox: 400, oy: 165 },
  { d: 'M 412 115 H 444 L 412 149 H 444', ox: 428, oy: 132 },
  { d: 'M 436 80 H 472 L 436 118 H 472', ox: 454, oy: 99 },
] as const;

/** Olhos adicionais (15 poses do protótipo vito-mascote-animacoes.html). */
export const WINK_EYE_ARC_PATH = 'M 272 218 C 280 194, 302 194, 310 218';

export const OOPS_EYE_PATHS = [
  'M 192 192 L 224 212 L 192 232',
  'M 308 192 L 276 212 L 308 232',
] as const;

/** Tentáculos subindo para tampar os olhos (estado privacy). */
export const COVER_EYES_FILL_PATHS = [
  'M 118 326 C 108 260, 140 184, 198 178 C 228 175, 244 196, 238 220 C 232 242, 206 250, 184 242 C 166 254, 152 292, 144 334 Z',
  'M 382 326 C 392 260, 360 184, 302 178 C 272 175, 256 196, 262 220 C 268 242, 294 250, 316 242 C 334 254, 348 292, 356 334 Z',
] as const;

export const COVER_EYES_STROKE_PATHS = [
  'M 118 326 C 108 260, 140 184, 198 178 C 228 175, 244 196, 238 220 C 232 242, 204 249, 188 234 C 176 222, 184 202, 202 204 C 212 205, 214 215, 206 220',
  'M 184 242 C 168 256, 154 292, 144 334',
  'M 382 326 C 392 260, 360 184, 302 178 C 272 175, 256 196, 262 220 C 268 242, 296 249, 312 234 C 324 222, 316 202, 298 204 C 288 205, 286 215, 294 220',
  'M 316 242 C 332 256, 346 292, 356 334',
] as const;

/** FX contextuais das novas poses canônicas (escala 500x500). */
export const GREET_WAVE_PATHS = [
  'M 418 46 Q 442 74 432 108',
  'M 446 32 Q 476 66 462 114',
] as const;

export const VOICE_WAVE_PATHS = [
  'M 56 170 Q 28 225 56 280',
  'M 22 146 Q -14 225 22 304',
  'M 444 170 Q 472 225 444 280',
  'M 478 146 Q 514 225 478 304',
] as const;

export const SPEAK_WAVE_PATHS = [
  'M 446 184 Q 474 212 446 240',
  'M 474 162 Q 512 212 474 262',
] as const;
export const SPEAK_DOT = { cx: 430, cy: 152, r: 9 } as const;

export const WORK_LINES = [
  { x1: 34, y1: 158, x2: 96, y2: 158, accent: false },
  { x1: 22, y1: 194, x2: 82, y2: 194, accent: true },
  { x1: 42, y1: 230, x2: 90, y2: 230, accent: false },
] as const;

export const DOUBT_PATH = 'M 62 82 C 62 52, 114 52, 114 84 C 114 106, 88 108, 88 128';
export const DOUBT_DOT = { cx: 88, cy: 154, r: 10 } as const;

export const PRIVACY_LOCK_SHACKLE = 'M 233 12 V -4 A 17 17 0 0 1 267 -4 V 12';
export const PRIVACY_LOCK_DOT = { cx: 250, cy: 34, r: 6.5 } as const;

export const WINK_STAR_PATH =
  'M 438 118 L 448 144 L 474 154 L 448 164 L 438 190 L 428 164 L 402 154 L 428 144 Z';

export const ERROR_X_PATHS = [
  'M 58 64 L 98 104 M 98 64 L 58 104',
  'M 428 76 L 454 102 M 454 76 L 428 102',
] as const;

export const FLY_WIND_LINES = [
  { x1: -20, y1: 150, x2: 54, y2: 150, accent: false },
  { x1: -36, y1: 226, x2: 28, y2: 226, accent: true },
  { x1: -12, y1: 302, x2: 46, y2: 302, accent: false },
] as const;

export const SEARCH_GLASS_CIRCLE = { cx: 434, cy: 186, r: 32 } as const;
export const SEARCH_GLASS_HANDLE = { x1: 458, y1: 210, x2: 486, y2: 238 } as const;
