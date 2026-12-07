// Default settings. Personal numbers are entered in onboarding and stored in the
// synced `settings` record, never in this public file.

export const DEFAULT_SETTINGS = {
  name: '',
  sex: 'male',
  heightCm: null,
  birthYear: null,
  startDate: null,        // Monday the 24-month run starts (YYYY-MM-DD)
  startWeightKg: null,
  goalWeightKg: null,     // default suggestion: BMI 24 at height
  goalBodyFatPct: 15,
  homeWeeks: 8,           // weeks of home training before the gym phase
  kbKg: 12,               // kettlebell weight at home
  stepGoal: 10000,
  proteinPerKgGoal: 2.0,  // g protein per kg goal weight
  maxLossPctPerWeek: 1.0, // hard ceiling for the rate engine
  lowPowerWeeks: [],      // ISO week keys like '2027-W05' flagged as low-power
  trackingFrom: null,
  rulesV2: false,         // set once the consequence rules exist for this install (migration guard)     // first day the game judges weeks; earlier weeks (past start date) are grace weeks
  hardMode: true,         // missed planned sessions cost season XP (lifetime level never drops)
  pausedWeeks: [],        // ISO week keys paused for sickness/injury/holidays (max 2 per season count)
  rewards: [],            // real-life rewards: [{ id, text, kind: 'level'|'boss'|'season_tier'|'sessions', value }]
  restSec: { compound: 120, accessory: 75, home: 60 },
  accent: 'ember',        // unlocked cosmetic theme
  onboarded: false,
};

export const SEASON_WEEKS = 13;
export const SEASONS = 8; // 8 x 13 = 104 weeks = 24 months
export const TOTAL_WEEKS = SEASON_WEEKS * SEASONS;

export const SEASON_META = [
  { name: 'Ignition', tag: 'Home base, first habits, first kilos', color: '#ff7a3d' },
  { name: 'Momentum', tag: 'Gym rhythm, lifts climbing', color: '#ffb020' },
  { name: 'Forge', tag: 'Hard blocks, heavy hinges', color: '#ff4d6d' },
  { name: 'Ascent', tag: 'Through the 100 kg wall and beyond', color: '#6c8cff' },
  { name: 'Iron', tag: 'Strength that sticks', color: '#9aa7b8' },
  { name: 'Apex', tag: 'Sharper every week', color: '#3ddc97' },
  { name: 'Edge', tag: 'Definition, fine-tuning', color: '#22c3ee' },
  { name: 'Legacy', tag: 'Lock it in for life', color: '#c08cff' },
];

export const ACCENTS = {
  ember:  { label: 'Ember',  c1: '#ff7a3d', c2: '#ffb020', unlock: 0 },
  volt:   { label: 'Volt',   c1: '#c6ff3d', c2: '#3ddc97', unlock: 5 },
  glacier:{ label: 'Glacier',c1: '#22c3ee', c2: '#6c8cff', unlock: 10 },
  royal:  { label: 'Royal',  c1: '#c08cff', c2: '#ff5ecb', unlock: 15 },
  crimson:{ label: 'Crimson',c1: '#ff4d6d', c2: '#ff7a3d', unlock: 20 },
  gold:   { label: 'Gold',   c1: '#ffd34d', c2: '#ff9f1c', unlock: 30 },
};
