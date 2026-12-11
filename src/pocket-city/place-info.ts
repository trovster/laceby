export interface PlaceInfo {
  description: string;
  links: { label: string; href: string }[];
  // Add a confirmed photograph here when available. Absent photos take no space
  // and make no network requests; the first expansion loads a supplied image.
  photo?: { src: string; alt: string; credit: string; href?: string };
}

const council = 'https://www.lacebyvillagecouncil.gov.uk/community/laceby-village-council-20933/';

export const PLACE_INFO: Record<string, PlaceInfo> = {
  church: {
    description: 'Laceby’s Grade I listed parish church on High Street, with medieval stonework and a battlemented west tower.',
    links: [{ label: 'Historic England', href: 'https://historicengland.org.uk/listing/the-list/list-entry/1346952' }],
  },
  fields: {
    description: 'The village sports ground on Butt Lane, with a football pitch, adjoining tennis courts, bowling green and pavilion.',
    links: [{ label: 'Grounds & Site Plan', href: 'https://www.nelincs.gov.uk/assets/uploads/2022/01/Butt-Lane-Brochure.pdf' }],
  },
  school: {
    description: 'Laceby Stanford Primary Academy stands on Cooper Lane, beside the Stanford Centre and village library.',
    links: [{ label: 'School Website', href: 'https://www.stanfordschool.org/office/contact.html' }],
  },
  library: {
    description: 'The Stanford Centre on Cooper Lane houses Laceby’s volunteer-run library and local community groups.',
    links: [{ label: 'Library & Community Groups', href: `${council}stanford-centre--laceby-library/` }],
  },
  square: {
    description: 'The village-centre square, where the Laceby Circular walking route begins before heading north along High Street.',
    links: [{ label: 'Laceby Circular Walk', href: 'https://www.nelincs.gov.uk/assets/uploads/2021/01/Laceby-Circular-2020.pdf' }],
  },
  mulberries: {
    description: 'Explore The Mulberries in more detail on its own interactive estate map.',
    links: [{ label: 'Explore The Mulberries', href: 'https://mulberries.trovster.com/' }],
  },
  bishops: {
    description: 'The housing development around Blyth Way is known as Bishops Grange.',
    links: [{ label: 'About Bishops Grange', href: 'https://www.croftsestateagents.co.uk/properties/property/12328249-blyth-way-laceby' }],
  },
  fieldhead: {
    description: 'Levesbi Park is the residential development around Field Head Road on the southern side of Laceby.',
    links: [{ label: 'About Levesbi Park', href: 'https://joywalker.co.uk/property/plot-135-9-field-head-road-laceby/' }],
  },
  allotments: {
    description: 'Opened in 2008, the village allotments have plots of different sizes and a local Allotment Association.',
    links: [{ label: 'Allotment Information', href: `${council}allotments/` }],
  },
  legion: {
    description: 'The Laceby & District Royal British Legion meets at the Laceby RBL Club on Austin Garth.',
    links: [{ label: 'Royal British Legion', href: 'https://branches.britishlegion.org.uk/counties/lincolnshire/branches-contacts/' }],
  },
  bmw: {
    description: 'Marshall BMW Grimsby is on Grimsby Road, at the eastern junction shown on this map.',
    links: [{ label: 'Dealership Website', href: 'https://www.marshall.co.uk/bmw/contact-us/marshall-bmw-of-grimsby/' }],
  },
  rookery: {
    description: 'Rookery House sits beside the beck on the eastern side of Laceby.',
    links: [{ label: 'View On OpenStreetMap', href: 'https://www.openstreetmap.org/way/1362618498' }],
  },
  cemetery: {
    description: 'Maintained by Laceby Village Council, the cemetery includes Gardens of Remembrance and the Laceby War Memorial.',
    links: [{ label: 'Cemetery & Memorials', href: `${council}laceby-cemetery/` }],
  },
};
