/* Starter workouts. Each becomes an ordinary workout when picked (then edit it freely).
   Exercise / variation ids must exist in catalog.ts; doses override the catalog defaults. */
export interface TemplateItem {
  ex: string;
  v?: string;
  sets?: number;
  reps?: number;
  seconds?: number;
  minutes?: number;
  kg?: number;
  /** a reps exercise done for `seconds` instead (intervals, Tabata) */
  timed?: boolean;
  /** rest after each set (single) or after this exercise in a round (group), seconds */
  rest?: number;
}
export interface TemplateBlock { kind: "straight" | "superset" | "circuit"; rounds?: number; restBetween?: number; items: TemplateItem[] }
export interface Template { id: string; name: string; blurb: string; blocks: TemplateBlock[] }

const one = (item: TemplateItem): TemplateBlock => ({ kind: "straight", items: [item] });

export const TEMPLATES: Template[] = [
  {
    id: "golfers-elbow",
    name: "Golfer's elbow rehab",
    blurb: "Wrist flexors, deviation, forearm rotation, extensors, fingers and grip. Light load, slow and controlled, pain at most 3/10.",
    blocks: [
      one({ ex: "wrist-curl-eccentric", v: "full", sets: 3, reps: 15, rest: 30 }),
      one({ ex: "wrist-deviation", v: "radial", sets: 3, reps: 15, rest: 30 }),
      one({ ex: "wrist-deviation", v: "ulnar", sets: 3, reps: 15, rest: 30 }),
      one({ ex: "forearm-rotation", v: "pronation", sets: 3, reps: 12, rest: 30 }),
      one({ ex: "forearm-rotation", v: "supination", sets: 3, reps: 12, rest: 30 }),
      one({ ex: "wrist-extension-curl", sets: 3, reps: 15, rest: 30 }),
      one({ ex: "finger-extension", v: "band", sets: 3, reps: 15, rest: 30 }),
      one({ ex: "finger-extension", v: "hand-hold", sets: 3, seconds: 20, rest: 30 }),
      one({ ex: "grip-squeeze", v: "ball-reps", sets: 3, reps: 15, rest: 30 }),
    ],
  },
  {
    id: "leg-flexibility-a",
    name: "Leg Flexibility A",
    blurb: "Front of the body and the back of the legs: calves, hamstrings, hip flexors, Jefferson curls on the 12 kg kettlebell, then front splits. Ease in, breathe out into each hold. Alternate with B.",
    blocks: [
      one({ ex: "deep-squat-hold", sets: 1, seconds: 60, rest: 10 }),
      one({ ex: "calf-stretch", v: "straight-knee", sets: 1, seconds: 60, rest: 10 }),
      one({ ex: "calf-stretch", v: "bent-knee", sets: 1, seconds: 30, rest: 10 }),
      one({ ex: "hamstring-stretch", v: "standing-fold", sets: 1, seconds: 60, rest: 15 }),
      one({ ex: "hip-flexor-stretch", v: "half-kneeling", sets: 2, seconds: 30, rest: 15 }),
      one({ ex: "hip-flexor-stretch", v: "couch", sets: 2, seconds: 30, rest: 15 }),
      one({ ex: "hamstring-stretch", v: "seated-pike", sets: 2, seconds: 45, rest: 15 }),
      one({ ex: "jefferson-curl", sets: 3, reps: 8, kg: 12, rest: 60 }),
      one({ ex: "front-split", sets: 2, seconds: 60, rest: 15 }),
    ],
  },
  {
    id: "leg-flexibility-b",
    name: "Leg Flexibility B",
    blurb: "Hips and groin: 90/90, pigeon, butterfly, frog, pancake, then side splits and a long wall split. Ease in, breathe out into each hold. Alternate with A.",
    blocks: [
      one({ ex: "deep-squat-hold", sets: 1, seconds: 60, rest: 10 }),
      one({ ex: "hip-90-90", sets: 2, seconds: 45, rest: 15 }),
      one({ ex: "pigeon", sets: 2, seconds: 60, rest: 15 }),
      one({ ex: "butterfly", sets: 2, seconds: 45, rest: 15 }),
      one({ ex: "frog-stretch", sets: 2, seconds: 45, rest: 15 }),
      one({ ex: "pancake", sets: 2, seconds: 60, rest: 15 }),
      one({ ex: "side-split", sets: 2, seconds: 60, rest: 15 }),
      one({ ex: "wall-split", sets: 1, seconds: 120, rest: 0 }),
    ],
  },
  {
    id: "pancake-strength",
    name: "Pancake strength",
    blurb: "The pancake trained through strength, 2–3 times a week: loaded folds and wide good mornings, Cossack squats, then end-range work in your deepest straddle (press down, relax and sink; pull down hands-free) and straddle leg lifts. Moderate effort at the end of the range: depth comes over weeks.",
    blocks: [
      one({ ex: "straddle-pelvic-tilt", sets: 2, reps: 10, rest: 15 }),
      one({ ex: "pancake-good-morning", v: "plate", sets: 3, reps: 8, kg: 5, rest: 60 }),
      one({ ex: "wide-good-morning", v: "barbell", sets: 3, reps: 8, kg: 30, rest: 90 }),
      one({ ex: "cossack", sets: 3, reps: 6, rest: 60 }),
      one({ ex: "pancake-press", sets: 4, seconds: 15, rest: 10 }),
      one({ ex: "pancake-active", sets: 3, seconds: 10, rest: 15 }),
      one({ ex: "straddle-leg-lift", v: "alternating", sets: 3, reps: 10, rest: 45 }),
      one({ ex: "pancake", sets: 1, seconds: 60, rest: 0 }),
    ],
  },
  {
    id: "skills",
    name: "Skills",
    blurb: "Handstand, walk press, crow, planche, front lever, muscle-up, one-arm pull-up and L-sit. Practice fresh, stop before form breaks.",
    blocks: [
      one({ ex: "handstand", v: "chest-to-wall", sets: 5, seconds: 20, rest: 60 }),
      one({ ex: "walk-press", sets: 3, reps: 5, rest: 60 }),
      one({ ex: "crow", v: "crow", sets: 5, seconds: 15, rest: 45 }),
      one({ ex: "planche", v: "lean", sets: 4, seconds: 20, rest: 60 }),
      one({ ex: "front-lever", v: "tuck", sets: 5, seconds: 10, rest: 90 }),
      one({ ex: "muscle-up", v: "high-pull", sets: 4, reps: 5, rest: 90 }),
      one({ ex: "one-arm-pull-up", v: "archer", sets: 3, reps: 4, rest: 90 }),
      one({ ex: "l-v-sit", v: "tuck", sets: 4, seconds: 10, rest: 60 }),
    ],
  },
  {
    id: "leg-isometrics",
    name: "Leg isometrics",
    blurb: "Calves, shins, quads, hamstrings, adductors and glutes: long holds, a wall, a chair, the strap and the bed.",
    blocks: [
      one({ ex: "calf-raise", v: "hold", sets: 3, seconds: 30, rest: 30 }),
      one({ ex: "tibialis-raise", v: "hold", sets: 3, seconds: 30, rest: 30 }),
      one({ ex: "wall-sit", v: "two-leg", sets: 3, seconds: 45, rest: 45 }),
      one({ ex: "spanish-squat", sets: 3, seconds: 45, rest: 60 }),
      one({ ex: "split-squat-hold", sets: 2, seconds: 30, rest: 30 }),
      one({ ex: "copenhagen-plank", v: "short", sets: 2, seconds: 20, rest: 30 }),
      one({ ex: "glute-bridge", v: "bridge-hold", sets: 3, seconds: 30, rest: 30 }),
      one({ ex: "nordic", v: "hold", rest: 60 }),
      one({ ex: "reverse-nordic", v: "hold", rest: 60 }),
    ],
  },
  {
    id: "knee-resilience",
    name: "Knee resilience",
    blurb: "After a knee injury: load at partial depth first, deep bending last. Quad holds, step-downs, box squats and split squats, balance, then the hamstrings, calves, shins and inner thigh that keep the knee in line. Mild discomfort gone by the next day is fine; any catching or swelling, drop back a week.",
    blocks: [
      one({ ex: "terminal-knee-extension", v: "standing", sets: 3, seconds: 10, rest: 10 }),
      one({ ex: "spanish-squat", sets: 4, seconds: 45, rest: 60 }),
      one({ ex: "step-down", v: "front", sets: 3, reps: 10, rest: 45 }),
      one({ ex: "box-squat", sets: 3, reps: 10, rest: 60 }),
      one({ ex: "bulgarian", sets: 3, reps: 8, rest: 90 }),
      one({ ex: "crane-stance", v: "eyes-closed", sets: 2, seconds: 30, rest: 15 }),
      one({ ex: "nordic", v: "negative", sets: 3, reps: 4, rest: 90 }),
      one({ ex: "single-leg-rdl", v: "bodyweight", sets: 3, reps: 10, rest: 45 }),
      one({ ex: "calf-raise", v: "single-leg", sets: 3, reps: 12, rest: 30 }),
      one({ ex: "tibialis-raise", v: "raises", sets: 2, reps: 15, rest: 30 }),
      one({ ex: "copenhagen-plank", v: "short", sets: 2, seconds: 20, rest: 30 }),
    ],
  },
  {
    id: "core",
    name: "Core",
    blurb: "Front and back paired (hollow body with superman, held then rocked), then planks for the front and sides, dragon flags and back extensions. Lower back stays down in every hollow.",
    blocks: [
      one({ ex: "cat-cow", sets: 1, reps: 10, rest: 15 }),
      {
        kind: "superset", rounds: 3, restBetween: 60,
        items: [
          { ex: "hollow-body", v: "full", seconds: 30, rest: 15 },
          { ex: "superman", v: "hold", seconds: 20, rest: 0 },
        ],
      },
      {
        kind: "superset", rounds: 2, restBetween: 60,
        items: [
          { ex: "hollow-body", v: "rock", reps: 15, rest: 15 },
          { ex: "superman", v: "arch-rock", reps: 15, rest: 0 },
        ],
      },
      one({ ex: "plank", v: "rkc", sets: 3, seconds: 15, rest: 30 }),
      one({ ex: "side-plank", v: "forearm", sets: 3, seconds: 30, rest: 30 }),
      one({ ex: "dragon-flag", v: "tuck", sets: 3, reps: 5, rest: 90 }),
      one({ ex: "roman-chair", v: "back", sets: 3, reps: 12, rest: 60 }),
    ],
  },
  {
    id: "glutes",
    name: "Glutes",
    blurb: "Heavy hip thrusts and Romanian deadlifts on the barbell, Bulgarian split squats with the kettlebell, swings, and side-lying abduction. Slow on the way down, squeeze at the top.",
    blocks: [
      one({ ex: "bulgarian", sets: 3, reps: 10, kg: 12, rest: 90 }),
      one({ ex: "hip-thrust", v: "barbell", sets: 3, reps: 10, kg: 40, rest: 90 }),
      one({ ex: "barbell-rdl", sets: 3, reps: 8, kg: 40, rest: 90 }),
      one({ ex: "kb-swing", v: "two-hand", sets: 3, reps: 15, kg: 12, rest: 60 }),
      one({ ex: "roman-chair", v: "glutes", sets: 2, reps: 12, rest: 60 }),
      one({ ex: "side-lying-abduction", sets: 2, reps: 15, rest: 30 }),
    ],
  },
  {
    id: "weighted-pull-ups",
    name: "Weighted pull-ups",
    blurb: "Strength sets with the dip belt: the 12 kg kettlebell for pull-ups, a 10 kg plate for chin-ups (or stack plates: 5, 10, 15, 17, 22 kg…). Warm up first, then heavy, then slow negatives and a dead hang. Full hang at the bottom, chin over the bar.",
    blocks: [
      one({ ex: "hang", v: "active", sets: 2, seconds: 20, rest: 45 }),
      one({ ex: "pull-up", v: "strict", sets: 2, reps: 4, rest: 60 }),
      one({ ex: "pull-up", v: "weighted", sets: 5, reps: 3, kg: 12, rest: 150 }),
      one({ ex: "chin-up", v: "weighted", sets: 3, reps: 5, kg: 10, rest: 120 }),
      one({ ex: "pull-up", v: "negative", sets: 2, reps: 3, rest: 90 }),
      one({ ex: "hang", v: "dead", sets: 1, seconds: 45, rest: 0 }),
    ],
  },
  {
    id: "pull-up-holds",
    name: "Pull-up holds",
    blurb: "Three holds and a slow negative, 3 days a week for 12 weeks (tendons adapt slowly). Test your max dead hang first: under 30 s, do only the hangs and negatives; 30–60 s, the full plan; 60–90 s, add weight; over 90 s, weighted holds. Small clean sets, stop 1–2 reps before failure.",
    blocks: [
      one({ ex: "hang", v: "active", sets: 3, seconds: 30, rest: 60 }),
      one({ ex: "scapular-pull", sets: 1, seconds: 5, rest: 60 }),
      {
        kind: "circuit", rounds: 3, restBetween: 60,
        items: [
          { ex: "iso-pull-up", v: "top", seconds: 5, rest: 0 },
          { ex: "iso-pull-up", v: "mid", seconds: 5, rest: 0 },
          { ex: "iso-pull-up", v: "low", seconds: 5, rest: 0 },
        ],
      },
      one({ ex: "pull-up", v: "negative", sets: 1, reps: 5, rest: 0 }),
    ],
  },
];
