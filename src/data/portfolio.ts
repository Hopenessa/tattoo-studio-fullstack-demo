export const artist = {
  studio: "Demo Tattoo Studio",
  location: { city: "Example Town", state: "Michigan", country: "USA" },
  name: "Demo Artist",
  phone: "(202) 555-0101",
  phoneHref: "+12025550101",
  email: "studio@example.test",
  instagram: "https://example.test/demo-artist",
  instagramHandle: "@demo_artist",
  introduction:
    "Dark illustrative tattoos with bold contrast and intricate detail. I love creating original designs that bring your ideas into the world, making something personal for my clients!",
};
export type Work = {
  id: string;
  title: string;
  category: "Black & grey" | "Color";
  image: string;
  alt: string;
  note: string;
};
export const works: Work[] = [
  {
    id: "gothic-portrait",
    title: "Gothic Portrait",
    category: "Black & grey",
    image: "images/8.webp",
    alt: "Black and grey braided female portrait with a hand above the face and a woodland cabin below",
    note: "Gothic Portrait — black and grey tattoo",
  },
  {
    id: "horned-creature",
    title: "Horned Creature",
    category: "Black & grey",
    image: "images/1.webp",
    alt: "Detailed black and grey tattoo of a horned creature on a calf",
    note: "Horned Creature — black and grey tattoo",
  },
  {
    id: "dragon-eye",
    title: "Dragon Eye",
    category: "Color",
    image: "images/3.webp",
    alt: "Orange dragon eye tattoo surrounded by black scales on a hand",
    note: "Dragon Eye — color tattoo",
  },
  {
    id: "house-in-flames",
    title: "House in Flames",
    category: "Color",
    image: "images/4.webp",
    alt: "Colorful tattoo of a burning house framed by flowers and handwritten lettering",
    note: "House in Flames — color tattoo",
  },
  {
    id: "spider-web",
    title: "Spider & Web",
    category: "Black & grey",
    image: "images/5.webp",
    alt: "Black and grey spider tattoo with angular legs and a delicate web",
    note: "Spider & Web — black and grey tattoo",
  },
  {
    id: "hot-rod-santa",
    title: "Hot Rod Santa",
    category: "Color",
    image: "images/6.webp",
    alt: "Color tattoo of Santa driving a hot rod with flames",
    note: "Hot Rod Santa — color tattoo",
  },
  {
    id: "pirate-ship",
    title: "Pirate Ship",
    category: "Black & grey",
    image: "images/7.webp",
    alt: "Tall black and grey pirate ship tattoo with tattered sails, skull flag and waves",
    note: "Pirate Ship — black and grey tattoo",
  },
  {
    id: "dark-portrait",
    title: "Dark Portrait",
    category: "Black & grey",
    image: "images/2.webp",
    alt: "Blackwork female profile tattoo with expressive organic details",
    note: "Dark Portrait — black and grey tattoo",
  },
  {
    id: "crimson-portrait",
    title: "Crimson Portrait",
    category: "Color",
    image: "images/9.webp",
    alt: "Red-haired horror portrait tattoo with crimson shading and dripping details",
    note: "Crimson Portrait — color tattoo",
  },
  {
    id: "distorted-tiger",
    title: "Distorted Tiger",
    category: "Black & grey",
    image: "images/10.webp",
    alt: "Black and grey roaring tiger tattoo with a distorted upper face",
    note: "Distorted Tiger — black and grey tattoo",
  },
  {
    id: "girl-and-alligator",
    title: "Girl & Alligator",
    category: "Color",
    image: "images/11.webp",
    alt: "Color tattoo of a girl in red holding an axe alongside a green alligator",
    note: "Girl & Alligator — color tattoo",
  },
  {
    id: "haunted-house",
    title: "Haunted House",
    category: "Black & grey",
    image: "images/12.webp",
    alt: "Black and grey surreal house tattoo with a female face and root-like legs",
    note: "Haunted House — black and grey tattoo",
  },
];

export const services = [
  {
    icon: "star",
    title: "Custom Designs",
    text: "Unique tattoos\nbased on your ideas",
  },
  {
    icon: "moon",
    title: "Cover Ups",
    text: "Transform old tattoos\ninto something new",
  },
  {
    icon: "sun",
    title: "Consultation",
    text: "Let’s discuss your idea\nand find the best solution",
  },
  {
    icon: "branch",
    title: "Aftercare",
    text: "Guidance for healing\nand long-lasting results",
  },
] as const;
