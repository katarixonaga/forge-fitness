// Story layer for the 8 seasons. Metaphor: raw iron forged into a blade over 24 months.
// Plain data, no imports.

export const LORE = [
  { season: 0, title: 'Ignition',
    intro: 'Every blade starts as a lump of raw iron and a cold forge. This season you light the fire: one bell, one mat, three sessions a week. Nothing fancy. Just heat.',
    chapters: [
      { tier: 10, title: 'First heat', text: 'The iron is warming. The sessions are no longer a decision, they are a habit. That is the hardest part of any forge, and you are past it.' },
      { tier: 20, title: 'Out of the house', text: 'The home weeks taught you the pattern. The gym is a bigger forge with racks and plates. Calibrate, stay patient, leave reps in the tank.' },
      { tier: 30, title: 'The fire holds', text: 'Thirteen weeks of steady heat. The iron is still rough, but it glows. Take the light week, then bring it back to the anvil.' },
    ] },
  { season: 1, title: 'Momentum',
    intro: 'Hot iron means nothing until the hammer falls. This season you find the rhythm: same lifts, more weight, strike after strike. Heavier sets, longer rests.',
    chapters: [
      { tier: 10, title: 'Rhythm', text: 'Four sessions a week and the gym feels like your place now. Every logged set is a hammer blow. None of them is dramatic. All of them count.' },
      { tier: 20, title: 'The numbers move', text: 'The bar is heavier than in Ignition and you barely noticed. That is momentum: the work does the talking, you just keep showing up.' },
      { tier: 30, title: 'Shape in the steel', text: 'Look back at your first gym week. The iron has a shape now. Rest, eat, and get ready for the hard blocks.' },
    ] },
  { season: 2, title: 'Forge',
    intro: 'This is the season the place is named after. Hard blocks, heavy hinges, more volume. Hammer, fold, reheat, repeat. The steel gets denser with every pass.',
    chapters: [
      { tier: 10, title: 'Fold and strike', text: 'Smiths fold steel over and over to make it strong. You do the same with sets and weeks. Boring on the surface, transformative underneath.' },
      { tier: 20, title: 'Sparks', text: 'The heavy days throw sparks. Some sessions will feel bad and still count. Log them, recover, come back. That is the craft.' },
      { tier: 30, title: 'Dense steel', text: 'Half a year of real work. The impurities are getting hammered out. What remains is stronger than what you started with, and it shows.' },
    ] },
  { season: 3, title: 'Ascent',
    intro: 'The blade starts to rise out of the rough bar. This season brings strength work and a milestone you have been building toward: the walk through the 100 kg mark.',
    chapters: [
      { tier: 10, title: 'Drawing out', text: 'A smith draws the steel out, longer and thinner, without losing its strength. Your lifts hold while the scale moves. That is the whole point.' },
      { tier: 20, title: 'The wall', text: 'Numbers on a scale are just data, but this one marks real distance travelled. Through it or close to it, keep the same steady blows.' },
      { tier: 30, title: 'Higher ground', text: 'From here you can see how far the road goes back. Do not stop to admire it too long. The best work is still ahead.' },
    ] },
  { season: 4, title: 'Iron',
    intro: 'Year two. The shape is there. Now the steel is quenched: brought to heat and plunged, so the hardness locks in. Strength that sticks, habits that do not need willpower.',
    chapters: [
      { tier: 10, title: 'Quench', text: 'Quenching is sudden and loud, then it is done and the steel is harder for good. Your habits are crossing that line. They hold without effort now.' },
      { tier: 20, title: 'No going soft', text: 'Hard steel can still crack if you neglect it. Keep the sessions, keep the protein, keep the sleep. Small, unglamorous, essential.' },
      { tier: 30, title: 'Iron will', text: 'A full season in year two, done. This is no longer a phase you are going through. This is how you live.' },
    ] },
  { season: 5, title: 'Apex',
    intro: 'Quenched steel is hard but brittle. Tempering fixes that: controlled heat that adds toughness. This season you get stronger and more resilient every week.',
    chapters: [
      { tier: 10, title: 'Temper', text: 'Tempering is patient work at lower heat. Not every session needs to be a war. Precise, controlled, repeatable sessions build the toughest steel.' },
      { tier: 20, title: 'Spring steel', text: 'A tempered blade bends and returns. A missed day or a bad week does not break you anymore. You flex, and you come back.' },
      { tier: 30, title: 'Peak form', text: 'Strongest you have been in this whole journey. Enjoy it for one breath. Then get ready to sharpen.' },
    ] },
  { season: 6, title: 'Edge',
    intro: 'The blade is forged, quenched and tempered. Now comes the grinding: fine work, small adjustments, the stones that bring up the edge. Definition is detail.',
    chapters: [
      { tier: 10, title: 'Coarse stone', text: 'Sharpening starts rough. The last stretch of fat loss is slower and asks for precision, not more force. Track, adjust, stay honest.' },
      { tier: 20, title: 'Fine stone', text: 'Each pass removes a little less and shows a little more. You can see the work in the mirror now. Keep the strokes even.' },
      { tier: 30, title: 'Edge drawn', text: 'The edge is on the blade. It was not given to you. You ground it out of raw iron, one session at a time.' },
    ] },
  { season: 7, title: 'Legacy',
    intro: 'The last season. A blade is not finished when it leaves the forge. It is finished when its owner knows how to keep it sharp for life. That is this season.',
    chapters: [
      { tier: 10, title: 'Hilt and guard', text: 'Every good blade gets a handle that fits the hand. Build the routine that fits your life after the program, one you can carry for decades.' },
      { tier: 20, title: 'Keeping the edge', text: 'Steel left in the rain rusts. Steel that is used and cared for lasts generations. Maintenance is not a downgrade, it is mastery.' },
      { tier: 30, title: 'The blade is yours', text: 'Twenty-four months ago this was raw iron and a cold forge. Look at it now. You made this. Keep it sharp.' },
    ] },
];

export const RUST_LINES = [
  'Rust is forming. It is slow, it is quiet, and one session scrapes it off. Do the next one.',
  'Steel left alone goes dull. Your next session is the whetstone. Show up.',
  'The forge is cooling. It does not need a perfect week, it needs the next session lit.',
  'Missed sessions leave rust, not damage. Clean it off today before it spreads.',
  'Nothing is lost yet. Iron rusts on the surface first. Get back to the anvil and it is gone.',
  'The blade is still there under the rust. One honest session brings the shine back.',
];

export const COMEBACK_LINES = [
  'Back at the forge. Relight it gently: finish this week and the heat returns.',
  'Every smith has a cold day. What matters is the first strike after it. Make it now.',
  'The iron remembers the work you put in. Pick up where it left off.',
  'No need to make up for lost time. Just complete this week, clean and steady.',
  'A cold forge relights faster than a new one. You already built the fire once.',
  'Comeback starts with one session. Then the next. The rhythm comes back on its own.',
];

export const SHAME_LINES = [
  'You missed last week. That is the honest truth. A perfect week this week covers it.',
  'The forge went cold for a week. No excuses needed, no drama. Win this week and it is closed.',
  'A missed week leaves a mark on the steel. A perfect week hammers it flat.',
  'You let the fire die for a week. You know that. Light it again and finish every session this week.',
  'The plan did not change, the work just did not happen. Make this week complete and the slate is clean.',
  'One missed week is a dent, not a crack. A full week of work smooths it out.',
];

export const DAY_WON_LINES = [
  'Day won. The iron got its heat today.',
  'Every box ticked. That is a clean strike.',
  'Today is in the steel. Rest well.',
  'Basics done. This is how blades get made.',
  'Another blow on the anvil. Good work.',
  'Day complete. Small strokes, sharp edge.',
  'Forge fed, work done. Go recover.',
  'Done for today. Tomorrow, same fire.',
];
