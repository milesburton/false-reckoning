import type { Place } from './places.ts';

export interface Source {
  readonly name: string;
  readonly url: string;
}
export interface Shore {
  /** Edges in degrees: south, north, west, east. The first shore that holds a place wins. */
  readonly within: readonly (readonly [number, number, number, number])[];
  /** What a crew in the 1490s could see. No names, because nobody aboard would know them. */
  readonly seen: string;
  /** The same in the cold months, when the people are inland. */
  readonly winter?: string;
  /** Nobody has ever lived here. */
  readonly empty?: true;
  /** Nobody comes to meet the ship. */
  readonly quiet?: true;
  /** Told only at the end. */
  readonly title: string;
  readonly followed: string;
  readonly more: readonly string[];
  readonly sources: readonly Source[];
}
export type ShoreId =
  | 'bermuda'
  | 'barbados'
  | 'taino'
  | 'lucayan'
  | 'kalinago'
  | 'guianas'
  | 'florida'
  | 'carolinas'
  | 'lenape'
  | 'wampanoag'
  | 'mikmaq'
  | 'saint-pierre'
  | 'beothuk'
  | 'elsewhere';

const JOURNAL: Source = {
  name: 'Journal of Columbus’s first voyage, translated by Markham',
  url: 'https://gutenberg.org/files/18571/18571-h/18571-h.htm',
};
const VERRAZZANO: Source = {
  name: 'Verrazzano’s letter of 1524, excerpts',
  url: 'https://nationalhumanitiescenter.org/pds/amerbegin/contact/text4/verrazzano.pdf',
};
const CARIBARCH: Source = {
  name: 'Florida Museum: peoples of the Turks and Caicos',
  url: 'https://www.floridamuseum.ufl.edu/caribarch/education/tc-peoples/',
};

/** Every statement here comes from the sources listed with it. */
export const SHORES: Readonly<Record<ShoreId, Shore>> = {
  bermuda: {
    within: [[31.5, 33.2, -66, -63.5]],
    empty: true,
    quiet: true,
    seen: 'No smoke, no paths and no footprints. Only seabirds, in thousands, and easy to catch.',
    title: 'Nobody had ever lived here',
    followed:
      'This was Bermuda. A Spanish pilot, Juan de Bermúdez, came upon it in about 1505 and left it as it was. The first English settlers came in 1612. Within twenty years, they and their rats and cats had killed every one of its seabirds, the cahows, that they could find.',
    more: [
      'A few cahows had survived on tiny islands. They were found again in 1951, and are now protected.',
    ],
    sources: [
      {
        name: 'University of Rochester on Bermuda',
        url: 'https://www.rochester.edu/newscenter/a-colonial-history-jamestown-plymouth-and-yes-bermuda-560312',
      },
      { name: 'Royal Gazette on Bermuda', url: 'https://www.royalgazette.com/?p=515645' },
      {
        name: 'Bermuda Audubon Society: the story of the cahow',
        url: 'https://audubon.bm/wp-content/uploads/2022/04/Story-of-the-Cahow-Info-Sheet.pdf',
      },
    ],
  },
  barbados: {
    within: [[12.9, 13.5, -59.8, -59.3]],
    seen: 'There are villages along this coast, more than one.',
    title: 'The people of Barbados',
    followed:
      'The first Spaniards to come here noted many settlements. By 1536 a Portuguese expedition found the island apparently empty. Archaeologists think that disease, slave raids or both were the cause.',
    more: ['When English settlers came in 1627 they found things people had left behind, but no people.'],
    sources: [
      {
        name: 'Gmelch and Gmelch on Barbados, 1996',
        url: 'https://www.latinamericanstudies.org/ancient/Barbados-1996.pdf',
      },
    ],
  },
  taino: {
    within: [
      [17.4, 20.75, -78.5, -64.9],
      [17.4, 18.85, -68, -64.2],
      [20.7, 21.9, -79, -75.6],
      [21.4, 23.4, -85.2, -77.6],
    ],
    seen: 'There are large villages here, with gardens of cassava, and canoes that could carry a hundred. Someone of rank is coming down to meet you.',
    title: 'The Taíno',
    followed:
      'The Taíno were the most numerous people of the Caribbean. When Columbus’s ship was wrecked in 1492, a Taíno king sent his people to unload her. In 1495 Columbus loaded his ships with 500 enslaved Taíno, and only 300 lived through the voyage. Forced labour, hunger, fighting and disease killed most of the others within a few decades.',
    more: [
      'They did not vanish. In one study in Puerto Rico, 61% of the people tested had Indigenous ancestry through their mothers, and there are people who call themselves Taíno today.',
      'Nobody knows how many Taíno there were in 1492. The estimates are far apart, so none is given here.',
      'Canoe, hammock, barbecue and hurricane are all Taíno words.',
    ],
    sources: [
      JOURNAL,
      {
        name: 'Library of Congress: Columbus and the Taíno',
        url: 'https://loc.gov/exhibits/exploring-the-early-americas/columbus-and-the-taino.html',
      },
      {
        name: 'College of Charleston: the Spanish and New World slavery',
        url: 'https://ldhi.library.cofc.edu/exhibits/show/african_laborers_for_a_new_emp/the_spanish_and_new_world_slav',
      },
      {
        name: 'Smithsonian: what became of the Taíno?',
        url: 'https://www.smithsonianmag.com/travel/what-became-of-the-taino-73824867/',
      },
      CARIBARCH,
    ],
  },
  lucayan: {
    within: [[20.8, 27.6, -80.2, -70.9]],
    seen: 'Canoes come out, each cut from a single tree, and people swim to the boats with parrots and skeins of cotton. Their villages are small, a dozen houses or so, with nets of cotton for beds.',
    title: 'The Lucayans',
    followed:
      'Columbus landed among the Lucayans on 12 October 1492, and wrote of that same day that he would take six of them away with him. Spanish slave raiders later carried off about 40,000, to work in the mines of Hispaniola and then to dive for pearls off Venezuela. When Ponce de León sailed through in 1513 he met one old man.',
    more: [
      'No descendants are known today.',
      'The figure of 40,000 was reported by Peter Martyr, who wrote at the time.',
    ],
    sources: [
      JOURNAL,
      CARIBARCH,
      {
        name: 'Smithsonian: the first inhabitants of the Bahamas',
        url: 'https://www.smithsonianmag.com/history/how-archaeologists-are-unearthing-the-secrets-of-the-bahamas-first-inhabitants-180983548/',
      },
    ],
  },
  kalinago: {
    within: [[11.9, 16.6, -61.9, -60.7]],
    seen: 'Canoes are drawn up on the sand, and there is smoke further along. You have been seen. Nobody comes down to the water yet.',
    title: 'The Kalinago',
    followed:
      'Europeans called the Kalinago “Caribs”. Columbus wrote down stories, told to him by others, of islanders who ate people, and Spain’s rulers let go of their early promises of fair treatment after hearing such reports. Scholars still argue over whether there was any truth in them. The Kalinago fought off invaders for more than two centuries.',
    more: [
      'In 1763 Britain took Dominica, and left the Kalinago 232 acres of mountain and rocky shore. That was enlarged in 1903, and Kalinago people still live there and govern it.',
      'They call Dominica Waitukubuli: “tall is her body”.',
    ],
    sources: [
      {
        name: 'Kalinago Territory: history',
        url: 'https://kalinagoterritory.com/the-territory/history/',
      },
      {
        name: 'Florida Museum: Columbus and the cannibals, 2015',
        url: 'https://www.floridamuseum.ufl.edu/science/history-re-written-christopher-columbus-and-the-cannibals/',
      },
      {
        name: 'Florida Museum: a later study that disagrees, 2020',
        url: 'https://www.floridamuseum.ufl.edu/science/carib-skulls-boost-credibility-of-columbus-cannibal-claims/',
      },
      JOURNAL,
    ],
  },
  guianas: {
    within: [[1, 8.7, -60.2, -49.5]],
    seen: 'The sea is yellow with the mud of some great river, and there are people all along the shore.',
    title: 'The Palikur, the Kaliña, the Lokono and others',
    followed:
      'Several peoples lived along this coast. In 1513 the Spanish captain Vicente Yáñez Pinzón told of a numerous people north of the Amazon, in a province called Paricura. They were the Palikur. Epidemics, slave hunters and Portuguese troops greatly reduced them.',
    more: [
      'In 2002 there were 1,011 Palikur on one river in Brazil, and there are more in French Guiana.',
      'Kaliña and Lokono villages on the coast of Suriname have gone to court in this century to have their land recognised as theirs.',
    ],
    sources: [
      {
        name: 'Indigenous Peoples in Brazil: Palikur',
        url: 'https://pib.socioambiental.org/en/Povo:Palikur',
      },
      {
        name: 'Inter-American Commission: Kaliña and Lokono Peoples v. Suriname',
        url: 'https://hrlibrary.umn.edu/cases/76-07.html',
      },
      {
        name: 'European Space Agency: the mouth of the Amazon and French Guiana',
        url: 'https://www.esa.int/Applications/Observing_the_Earth/Earth_from_Space_The_mouth_of_the_Amazon_and_French_Guiana',
      },
    ],
  },
  florida: {
    within: [[28.4, 32.1, -82, -80]],
    seen: 'A low coast of sandy islands and salt marsh. There are people here, and they are watching you.',
    title: 'The Timucua and the Guale',
    followed:
      'The Timucua lived in the south of this coast, and the Guale to the north of them. The Spanish drew both into missions, with tribute and labour to be paid. Disease and raids by slavers followed. Of the Timucua, who may have numbered tens of thousands, about 550 were alive in 1698.',
    more: [
      'In many of the mission lands of Georgia, more than nine people in ten were lost.',
      'Today nobody is known who calls themselves Timucuan. Some Timucua were taken to Cuba, and others joined peoples such as the Seminole.',
    ],
    sources: [
      {
        name: 'US National Park Service: the end of a culture',
        url: 'https://www.nps.gov/timu/learn/historyculture/timucua_end_culture.htm',
      },
      {
        name: 'US National Park Service: what happened to the Timucuan people?',
        url: 'https://www.nps.gov/timu/learn/historyculture/whathappened.htm',
      },
      {
        name: 'New Georgia Encyclopedia: Spanish missions',
        url: 'https://www.georgiaencyclopedia.org/articles/arts-culture/spanish-missions/',
      },
    ],
  },
  carolinas: {
    within: [[32.1, 36.5, -82, -75]],
    seen: 'Great fires burn along the beach. People run from you, stop, and turn round to look again.',
    title: 'The peoples of the Carolina coast',
    followed:
      'In 1524 the sea threw one of Verrazzano’s sailors, half dead, on to this shore. The people who lived here warmed him at a fire and saw him safely back to his boat. Further along, Verrazzano’s men took a child from an old woman and carried him off. Three years before, Spanish slave raiders had seized a group of sixty men and women.',
    more: [
      'One of the sixty was a young man the Spanish called Francisco. He went back with a Spanish expedition as its guide, and escaped to his own people.',
      'The Algonquian people of the Outer Banks fished with weirs and grew maize, beans and squash together.',
    ],
    sources: [
      VERRAZZANO,
      {
        name: 'South Carolina Encyclopedia: Francisco de Chicora',
        url: 'https://www.scencyclopedia.org/sce/entries/chicora-francisco-de/',
      },
      {
        name: 'US National Park Service: Carolina Algonquian',
        url: 'https://www.nps.gov/fora/learn/historyculture/carolina-algonquian.htm',
      },
    ],
  },
  lenape: {
    within: [
      [36.5, 40.4, -77.5, -73.7],
      [40.3, 41, -74.4, -73.7],
    ],
    seen: 'A wide river mouth and deep forest. There are villages here, and small boats on the water.',
    title: 'The Lenape, and the peoples of Tsenacommacah',
    followed:
      'The Lenape lived in the north of this coast, and the peoples of Tsenacommacah around Chesapeake Bay. The English settled among them at Jamestown in 1607. The Lenape were pushed off their land for a century, by force, by fraud and by broken treaties.',
    more: [
      'There are Lenape nations today in Oklahoma, Wisconsin and Ontario.',
      'In Virginia the Pamunkey and Mattaponi still hold reservation land from the 1600s, and each year they still bring the governor the fish and game agreed in treaties of 1646 and 1677.',
    ],
    sources: [
      { name: 'Delaware Nation: history', url: 'https://www.delawarenation-nsn.gov/history/' },
      { name: 'Pamunkey Indian Tribe: history', url: 'https://pamunkey.org/history' },
      {
        name: 'US National Park Service: Powhatan chronology',
        url: 'https://home.nps.gov/jame/learn/historyculture/chronology-of-powhatan-indian-activity.htm',
      },
    ],
  },
  wampanoag: {
    within: [[41, 42.1, -71.9, -69.8]],
    seen: 'Twenty boats come out to look at you. The people aboard them shout and laugh, and show you by signs where it is safe to anchor.',
    winter:
      'Fields lie cleared behind the beach, and the houses beside them are bare frames. The people have moved to the woods for the winter.',
    title: 'The Wampanoag and the Narragansett',
    followed:
      'Verrazzano spent fifteen days in Narragansett Bay in 1524, and thought its people the most civil he had met. In 1616 traders brought a disease that killed two thirds of the Wampanoag. After a war with the English in 1675 many more were sold as slaves.',
    more: [
      'About 4,000 to 5,000 Wampanoag live in New England today, some of them on land their people never left.',
      'Their language went unspoken for six generations. They are now teaching it to their children again.',
    ],
    sources: [
      VERRAZZANO,
      { name: 'Mashpee Wampanoag Tribe: timeline', url: 'https://mashpeewampanoagtribe-nsn.gov/culture' },
      {
        name: 'Wampanoag Tribe of Gay Head (Aquinnah): history',
        url: 'https://wampanoagtribe-nsn.gov/wampanoag-history',
      },
      {
        name: 'Plimoth Patuxet: who are the Wampanoag?',
        url: 'https://plimoth.org/for-students/homework-help/who-are-the-wampanoag',
      },
      { name: 'Wôpanâak Language Reclamation Project', url: 'https://www.wlrp.org/project-history' },
    ],
  },
  mikmaq: {
    within: [[43.3, 47.1, -66.5, -59.6]],
    seen: 'A summer camp stands at the river mouth, where the fishing is good.',
    winter:
      'A camp stands empty at the river mouth. The people have gone inland to hunt, and will be back with the spring.',
    title: 'The Mi’kmaq',
    followed:
      'The Mi’kmaq gathered on this coast in summer and hunted inland in small groups in winter. In the century after 1497 they traded furs with Europeans for copper kettles and iron knives. Diseases that nobody here had met before came with the traders, and killed a great many.',
    more: [
      'One moderate estimate is that there were 6,000 to 15,000 Mi’kmaq before the epidemics. Scholars do not agree.',
      'The Mi’kmaq live in this land today, and still speak their language.',
    ],
    sources: [
      {
        name: 'Martijn on the early Mi’kmaq, 2003',
        url: 'https://canadianmysteries.uvic.ca/sites/vinland/archives/journalarticle/4533en.html',
      },
      {
        name: 'Parks Canada: a Mi’kmaw history',
        url: 'https://parks.canada.ca/pn-np/ns/kejimkujik/culture/autochtone-indigenous/mikmaq',
      },
      {
        name: 'Cape Breton University: Mi’kmaq historical overview',
        url: 'https://cbu.ca/indigenous-initiatives/lnu-resource-centre/mikmaq-resource-guide/historical-overview',
      },
      {
        name: 'Ralph Pastore on the Mi’kmaq',
        url: 'https://www.folkstreams.net/contexts/history-of-the-mikmaqu-tribe-by-ralph-t-pastore',
      },
    ],
  },
  'saint-pierre': {
    within: [[46.7, 47.2, -56.5, -56.1]],
    quiet: true,
    seen: 'There are old hearths above the beach. Nobody comes to meet you.',
    title: 'Saint Pierre and Miquelon',
    followed:
      'People had camped on these islands, on and off, for thousands of years. We have found nothing that says whether anybody was here in the 1490s.',
    more: [],
    sources: [
      {
        name: 'Archaeology of Saint Pierre, 2023',
        url: 'https://www.prehistoire.org/offres/file_inline_src/515/515_P_50815_64a7cda7834eb_7.pdf',
      },
    ],
  },
  beothuk: {
    within: [[46.5, 51.7, -59.5, -52.5]],
    quiet: true,
    seen: 'There are signs of people, but nobody waits to meet you.',
    title: 'The Beothuk',
    followed:
      'The Beothuk coloured their skin with red ochre. In 1501 the Portuguese ships of Gaspar Corte-Real carried off a number of people from this side of the ocean; historians do not agree whether it was from here or from Labrador. Settlers and Beothuk met in violence more than once, and hunger and sickness killed many more. Shawnadithit, the last Beothuk known, died in 1829.',
    more: [
      'Most of what is known of the language and customs of her people comes from her and her drawings.',
    ],
    sources: [
      {
        name: 'Dictionary of Canadian Biography: Shawnadithit',
        url: 'https://www.biographi.ca/en/bio/shawnadithit_6E.html',
      },
      {
        name: 'Dictionary of Canadian Biography: Gaspar Corte-Real',
        url: 'https://www.biographi.ca/en/bio/corte_real_gaspar_1E.html',
      },
    ],
  },
  elsewhere: {
    within: [],
    seen: 'People already live here.',
    title: 'The people who lived here',
    followed:
      'People lived in almost every part of this land long before any ship came from Europe. We have not read enough about this place to say more, so we say no more.',
    more: [],
    sources: [],
  },
};
export const SHORE_IDS = Object.keys(SHORES) as readonly ShoreId[];

export const shoreHolding = ([lat, lon]: Place): ShoreId =>
  SHORE_IDS.find((id) =>
    SHORES[id].within.some(
      ([south, north, west, east]) => lat >= south && lat <= north && lon >= west && lon <= east,
    ),
  ) ?? 'elsewhere';
