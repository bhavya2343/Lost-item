// Block identities and image positions transcribed from the user-supplied 2020 map.
// Image pixels are deliberately kept separate from geographic coordinates.
export const referenceSource = {
  url: 'https://www.behance.net/gallery/105159145/LPU-isometric-map-design',
  author: 'Takur Akhil Teja Talla',
  year: 2020,
  image: '/maps/lpu-isometric-2020.webp',
  width: 2097,
  height: 1917,
};

const entries = [
  ['1', 'Fashion', 'Academic', 1061, 1418, 'block-1'],
  ['2', 'Baldev Raj Auditorium', 'Services', 1166, 1327],
  ['3', 'Physiotherapy', 'Academic', 1299, 1205],
  ['4', 'Pharmacy', 'Academic', 1190, 1149],
  ['6', 'Architecture & Planning', 'Academic', 969, 1087],
  ['7', 'Pharmaceutical Science', 'Academic', 1072, 1022],
  ['8', 'Fine Arts, Design & Animation', 'Academic', 1018, 1012],
  ['9', 'Girls’ Hostel 1', 'Housing', 1165, 970, 'girls-hostel-1'],
  ['10', 'Girls’ Hostel 2', 'Housing', 1251, 926, 'girls-hostel-2'],
  ['11', 'Girls’ Hostel 3', 'Housing', 1182, 886, 'girls-hostel-3'],
  ['12', 'Girls’ Hostel 4', 'Housing', 1098, 957, 'girls-hostel-4'],
  ['13', 'Business & Student Welfare', 'Services', 954, 899],
  ['14', 'Academic block', 'Academic', 918, 843, 'block-14'],
  ['15', 'Hotel Management', 'Academic', 1063, 874, 'block-15'],
  ['18', 'Education', 'Academic', 1134, 814, 'block-18'],
  ['19', 'Performing Arts', 'Academic', null, null],
  ['20', 'Film, Journalism & Law', 'Academic', 1152, 740],
  ['21', 'Girls’ residence', 'Housing', 1062, 617],
  ['22', 'Girls’ Hostel 5', 'Housing', null, null, 'girls-hostel-5-6'],
  ['23', 'Girls’ Hostel 6', 'Housing', null, null, 'girls-hostel-5-6'],
  ['25', 'Agriculture', 'Academic', 934, 658, 'block-25'],
  ['26', 'Agriculture', 'Academic', 913, 677, 'block-26'],
  ['27', 'Physical Sciences', 'Academic', 901, 696, 'block-27'],
  ['28', 'Biotechnology', 'Academic', 878, 705, 'block-28'],
  ['29', 'Administration', 'Services', 864, 722, 'block-29'],
  ['30', 'Pro-Chancellor’s Office', 'Services', 836, 735],
  ['31', 'Chancellor & Administration', 'Services', null, null, 'block-31'],
  ['32', 'Admissions', 'Services', 812, 729, 'block-32'],
  ['33', 'Computer Applications', 'Academic', 797, 707, 'block-33'],
  ['34', 'Computer Science', 'Academic', 764, 702, 'block-34'],
  ['35', 'Shanti Devi Mittal Auditorium', 'Services', 834, 707, 'block-35'],
  ['36', 'Electronics & Telecommunications', 'Academic', 804, 683, 'block-36'],
  ['37', 'Research', 'Academic', 836, 679, 'library'],
  ['38', 'Civil Engineering', 'Academic', 878, 670, 'block-38'],
  ['41', 'Residential Apartments', 'Housing', 890, 609],
  ['42', 'Residential Apartments', 'Housing', 926, 594],
  ['43', 'Residential Apartments', 'Housing', 963, 595],
  ['44', 'Residential Apartments', 'Housing', 961, 557],
  ['45', 'Boys’ residence', 'Housing', 1018, 484],
  ['47', 'Indoor Sports Complex', 'Recreation', 873, 541],
  ['48', 'Boys’ residence', 'Housing', 818, 434],
  ['49', 'Boys’ residence', 'Housing', 862, 433],
  ['50', 'Boys’ residence', 'Housing', 1010, 331],
  ['51', 'Boys’ residence', 'Housing', 809, 336],
  ['52', 'Boys’ residence', 'Housing', null, null],
  ['53', 'Boys’ residence', 'Housing', 458, 511],
  ['54', 'Residential block', 'Housing', 408, 483],
  ['56', 'Mechanical Engineering', 'Academic', 288, 431, 'block-56'],
  ['57', 'Polytechnic', 'Academic', 218, 436, 'block-57'],
  ['58', 'Polytechnic & Project Labs', 'Academic', 230, 387],
];

export const referenceBlocks = entries.map(([block, name, category, x, y, placeId]) => ({
  id: `reference-${block}`, block, name, category, placeId,
  point: x == null ? null : [x - 28, y - 28],
  source: referenceSource.url,
  aliases: [`block ${block}`, `b${block}`, block, ...(block === '7' ? ['pharmacy'] : [])],
}));
export const getReferenceBlock = id => referenceBlocks.find(b => b.id === id);
export function matchesReference(block, query) {
  const blockQuery = String(query).trim().match(/^(?:block\s*|b)?(\d{1,2}[a-z]?)$/i);
  if (blockQuery) return block.block.toLowerCase() === blockQuery[1].toLowerCase();
  const normalize = text => String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const words = normalize([block.name, block.category, ...block.aliases].join(' ')).split(' ');
  return normalize(query).split(' ').every(w => words.some(t => t.startsWith(w)));
}
