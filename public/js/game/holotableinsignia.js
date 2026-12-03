// Original vector reliefs. A 48-unit die gives each role a recognisable silhouette;
// inlays and bevels are secondary, never the only difference between two classes.
// Sections of the same metal are separate closed contours (including visor cutouts).
const ground = ['#ffeacd', '#c8ae8a', '#ffc27e'];
const orbital = ['#e2f6ff', '#96b7d0', '#82d8ec'];
const command = ['#fff1c5', '#cda970', '#ffd47a'];
const contact = ['#e3e9ed', '#a2afbf', '#b2cbdc'];

// [metal, silhouette, recessed panel, lit edge or instrumentation]
export const holotableDies = {
  // Sealed field helmet. The swept, black brow is part of the outline, not a painted hairline.
  infantry: [ground,
    'M7 26 9 17Q10 8 21 7L26 7Q37 8 39 18L41 26 37 27 36 34 29 40 24 38 19 40 12 34 11 27ZM12 21 23 23 36 20 34 26 26 29 24 34 21 28 14 26Z',
    'M10 18Q15 9 23 9L20 18ZM12 29 18 31 19 36 14 33ZM30 31 36 28 34 33 29 36Z', 'M24 9 27 9 29 17 25 18Z'],
  // Repulsor tank, side elevation; separated drive skirts distinguish it from the walker.
  vehicle: [ground,
    'M5 27 10 21 21 20 24 16 31 16 33 19 42 19 42 22 31 23 35 25 42 27 38 32 12 32ZM11 35 37 35 33 38 15 38Z',
    'M10 26 22 23 34 26 28 29 12 29Z', 'M24 17 29 17 28 19 22 20Z'],
  // Heavy walker, broadside. The head hangs beyond its sloping troop cabin.
  walker: [ground,
    'M5 13 10 9 26 10 29 15 33 16 35 13 41 15 42 21 36 24 31 21 29 20 26 25 29 32 27 37 31 38 31 40 23 40 24 32 20 26 16 26 13 32 13 37 17 38 17 40 8 40 9 31 11 25 6 22Z',
    'M7 15 10 12 24 13 26 18 8 18ZM14 23 20 23 18 26 14 26Z', 'M34 17 39 17 40 19 35 19Z'],
  // Emplaced ion cannon: one rising tube, a round breech, and fixed outriggers.
  artillery: [ground,
    'M14 24 28 13 28 10 36 5 40 10 34 16 31 16 22 26Q23 30 20 32L24 36 33 38 36 41 5 41 7 38 11 37 12 33Q7 31 8 27Q9 23 14 24Z',
    'M12 26 16 25 18 28 15 31 12 30ZM15 34 18 34 21 37 13 37Z', 'M22 20 30 13 32 14 23 23Z'],
  // Low-atmosphere gunship flying toward the viewer; nacelles sit above the gull wing.
  aircraft: [ground,
    'M4 25 8 21 9 14 14 13 16 20 20 22 21 17 24 13 27 17 28 22 32 20 34 13 39 14 40 21 44 25 42 29 30 26 28 33 24 37 20 33 18 26 6 29Z',
    'M22 22 24 18 26 22 25 26 23 26ZM7 25 16 22 17 24 9 26ZM31 24 32 22 41 25 39 26Z', 'M10 15 13 15 13 19 10 20ZM35 15 38 15 38 20 35 19Z'],
  // Garrison dome, blast-door cutout, offset comms mast.
  structure: [ground,
    'M5 34 8 33 8 27 11 24Q12 17 18 14L18 10 21 10 21 13Q30 13 34 24L39 25 39 14 42 12 42 35 44 37 44 39 5 39ZM18 34 18 29Q21 23 25 29L25 34Z',
    'M11 24Q12 18 19 16L17 22ZM28 18 32 23 25 23Z', 'M30 29 36 29 36 31 30 31Z'],
  // Foils splayed around a central fuselage and twin outboard laser tips.
  fighter: [orbital,
    'M23 5 25 5 28 23 38 17 39 10 41 10 41 26 29 30 29 35 34 38 34 41 25 37 23 37 14 41 14 38 19 35 19 30 7 26 7 10 9 10 10 17 20 23Z',
    'M9 21 18 25 19 28 9 25ZM29 25 39 21 39 25 29 28Z', 'M24 18 26 26 24 29 22 26Z'],
  // Paired cylindrical engine booms with a forward command pod and a trailing bomb bay.
  bomber: [orbital,
    'M21 9 24 6 27 9 28 18 33 21 33 12Q36 8 39 12L40 32 38 38 34 38 32 29 28 27 27 40 21 40 20 27 16 29 14 38 10 38 8 32 9 12Q12 8 15 12L15 21 20 18Z',
    'M10 18 14 18 14 29 11 31ZM34 18 38 18 37 31 34 29ZM22 31 26 31 26 37 22 37Z', 'M22 13 26 13 26 17 22 17Z'],
  // Three fins, high dorsal sail, wings folded outward for descent.
  transport: [orbital,
    'M22 5 27 9 28 26 33 29 42 37 42 41 28 35 26 38 20 38 18 35 6 41 6 37 15 27 20 25Z',
    'M25 11 28 26 24 25ZM9 36 17 29 18 32ZM30 31 38 36 29 34Z', 'M20 29 27 29 26 32 19 32Z'],
  // Compact escort seen from above; hammerhead bow and bank of stubby engines.
  corvette: [orbital,
    'M14 9 23 6 34 9 35 14 28 16 28 24 32 27 35 26 38 30 38 37 34 38 30 36 30 40 25 40 24 38 22 40 17 40 17 36 13 38 9 37 9 30 13 26 16 27 20 24 20 16 13 14Z',
    'M15 11 24 8 32 11 26 12 21 12ZM22 17 26 17 26 24 22 24Z', 'M11 31 15 31 15 34 11 34ZM32 31 36 31 36 34 32 34Z'],
  // Long spar and deep forward keel. Civilian and military variants read the same.
  frigate: [orbital,
    'M5 18 9 14 18 13 21 17 32 17 33 14 40 14 43 17 43 23 40 26 34 26 31 22 20 22 18 26 17 34 14 38 11 33 10 27 7 25Z',
    'M7 19 17 16 18 20 9 23ZM12 25 17 23 15 32 13 32Z', 'M34 18 41 18 41 21 34 21Z'],
  // Line ship: broad destroyer wedge with a transverse bridge and angular deck trench.
  capital: [orbital,
    'M24 5 42 37 34 35 30 39 18 39 14 35 6 37Z',
    'M23 12 22 28 11 33ZM26 13 37 33 26 27ZM18 31 30 31 27 35 21 35Z', 'M17 26 31 26 32 29 16 29Z'],
  // Dreadnought laid across the diagonal: longer than the die is tall. The broken
  // superstructure and bank of engines are not a second set of rank chevrons.
  super: [orbital,
    'M44 4 33 24 30 26 27 32 24 33 21 39 17 38 13 42 10 40 7 42 6 38 4 36 9 31 8 28 15 23 17 23 21 18 24 17 27 13Z',
    'M38 10 30 21 27 23 25 27 20 29 17 33 12 35 14 29 18 24 21 23 24 19 28 18ZM10 36 14 37 12 40ZM17 34 20 35 18 38Z', 'M29 19 31 18 28 23 25 24ZM22 25 25 24 23 28 20 29Z'],
  // Orbital yard in three-quarter view: central spire pierces an open docking ring.
  station: [orbital,
    'M22 6 26 6 27 16Q37 17 42 23L42 28Q37 34 27 35L25 42 23 42 21 35Q11 34 6 28L6 23Q11 17 21 16ZM20 21Q13 22 10 26Q14 29 21 30ZM28 21 27 30Q34 29 38 26Q35 22 28 21Z',
    'M23 13 25 13 25 31 23 31Z', 'M8 26Q14 32 21 32L21 33Q12 32 8 28ZM28 32 37 29 35 32 28 34Z'],
  // A single lit saber held in a winged commendation, not a faction or alignment crest.
  hero: [command,
    'M23 5Q24 2 25 5L26 26 22 26ZM19 28 29 28 28 31 26 31 26 40 22 42 22 31 20 31ZM6 16 14 21 18 28 12 26 8 23ZM8 27 14 30 19 36 13 34ZM42 16 40 23 36 26 30 28 34 21ZM40 27 35 34 29 36 34 30Z',
    'M22 32 26 31 26 34 22 35Z', 'M24 8 25 24 23 24Z'],
  // Company standard: three helmeted heads, with a central command pennant.
  company: [command,
    'M5 22Q6 13 12 14Q18 15 18 22L16 26 13 28 8 26ZM30 22Q31 13 37 14Q43 15 43 22L40 26 36 28 32 26ZM16 19Q15 10 23 8Q31 8 32 18L30 23 24 27 19 24ZM6 30 12 28 16 31 15 35 6 34ZM42 30 36 28 32 31 33 35 42 34ZM18 29 24 32 30 29 30 36 24 42 18 36Z',
    'M7 20 16 20 14 23 10 23ZM32 20 41 20 38 23 34 23ZM18 17 30 16 27 20 22 21Z', 'M21 33 24 35 27 33 24 38Z'],
  // Three dart-shaped contacts in a staggered flight, uncluttered at radar scale.
  squadron: [command,
    'M24 6 29 17 33 21 32 24 25 21 23 21 16 24 15 21 19 17ZM10 23 14 31 19 34 18 38 11 35 5 38 4 34 8 30ZM37 23 40 30 44 34 43 38 37 35 30 38 29 34 34 31Z',
    'M24 12 26 18 24 20 22 18Z', 'M10 29 12 32 10 33ZM37 29 39 33 36 32Z'],
  // Partial scan contacts: a hull without a registered class, and an untyped ground contact.
  ship: [contact,
    'M7 10 16 10 14 13 10 13 10 18 7 20ZM41 10 41 20 38 18 38 13 34 13 32 10ZM24 9 32 24 31 32 27 36 21 36 17 32 16 24ZM7 30 10 32 10 36 15 36 17 39 7 39ZM41 30 41 39 31 39 33 36 38 36 38 32Z',
    'M24 16 27 25 24 30 21 25Z', 'M21 32 27 32 25 34 23 34Z'],
  unit: [contact,
    'M7 9 17 9 17 12 11 12 11 18 7 18ZM41 9 41 18 37 18 37 12 31 12 31 9ZM24 13 35 24 24 35 13 24ZM24 20 20 24 24 28 28 24ZM7 30 11 30 11 36 17 36 17 39 7 39ZM41 30 41 39 31 39 31 36 37 36 37 30Z',
    '', 'M24 22 26 24 24 26 22 24Z']
};

// One raster master per die, shared by canvas, HTML and the exported field guide.
export function holotableStamp(doc, key) {
  const [metal, silhouette, panel, light] = holotableDies[key];
  const cv = doc.createElement('canvas');
  cv.width = cv.height = 144;
  const g = cv.getContext('2d');
  g.scale(3, 3);
  const gradient = (x,y,X,Y,...colors) => {
    const grad = g.createLinearGradient(x,y,X,Y);
    colors.forEach((c,i) => grad.addColorStop(i/(colors.length-1), c));
    return grad;
  };
  const fill = (path, ink) => { if (path) { g.fillStyle = ink; g.fill(new Path2D(path), 'evenodd'); } };
  // A single clipped upper corner still reads as an equipment plate at 12 px.
  fill('M1 1H38L47 10V47H1Z', '#080f18');
  fill('M2 2H37.5L46 10.5V46H2Z', gradient(0,0,40,48,'#89999e','#405661','#20313a'));
  fill('M3.5 3.5H37L44.5 11V44.5H3.5Z', gradient(0,0,16,46,'#283845','#14212e','#09121d'));
  fill('M3.5 3.5H15L13.5 5H3.5Z',metal[2]);
  // Keep the bevel and inked seams inside the relief: no soft drop shadow or halo to muddy adjacent cards.
  g.save(); g.translate(0, .8); fill(silhouette, '#050b13'); g.restore();
  fill(silhouette, gradient(12,8,30,41, '#fffff4',metal[0],metal[1]));
  fill(panel, '#415460');
  fill(light,metal[2]);
  return cv;
}
