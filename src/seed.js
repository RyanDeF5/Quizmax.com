export const seedFolders = [
  "Greek Study",
  "Spanish Weekly",
  "Physical Science",
];

function cards(setId, pairs) {
  return pairs.map(([term, definition], index) => ({
    id: `${setId}-${index + 1}`,
    term,
    definition,
  }));
}

// In these paradigms some forms have more than one parsing. Keep the possible
// readings together so two flashcards never compete for the same Greek answer.
const greekPairs = [
  ["οὗτος", "this one • masculine nominative singular"],
  ["αὕτη", "this one • feminine nominative singular"],
  ["τοῦτο", "this thing • neuter nominative or accusative singular"],
  ["τούτου", "of this one • masculine or neuter genitive singular"],
  ["τούτῳ", "to this one • masculine or neuter dative singular"],
  ["τοῦτον", "this one • masculine accusative singular"],
  ["ταύτης", "of this one • feminine genitive singular"],
  ["ταύτῃ", "to this one • feminine dative singular"],
  ["ταύτην", "this one • feminine accusative singular"],
  ["οὗτοι", "these ones • masculine nominative plural"],
  ["αὗται", "these ones • feminine nominative plural"],
  ["ταῦτα", "these things • neuter nominative or accusative plural"],
  ["τούτων", "of these • genitive plural, all genders"],
  ["τούτοις", "to these • masculine or neuter dative plural"],
  ["ταύταις", "to these • feminine dative plural"],
  ["τούτους", "these ones • masculine accusative plural"],
  ["ταύτας", "these ones • feminine accusative plural"],
  ["ἐκεῖνος", "that one • masculine nominative singular"],
  ["ἐκείνη", "that one • feminine nominative singular"],
  ["ἐκεῖνο", "that thing • neuter nominative or accusative singular"],
  ["ἐκείνου", "of that one • masculine or neuter genitive singular"],
  ["ἐκείνῳ", "to that one • masculine or neuter dative singular"],
  ["ἐκεῖνον", "that one • masculine accusative singular"],
  ["ἐκείνης", "of that one • feminine genitive singular"],
  ["ἐκείνῃ", "to that one • feminine dative singular"],
  ["ἐκείνην", "that one • feminine accusative singular"],
  ["ἐκεῖνοι", "those ones • masculine nominative plural"],
  ["ἐκεῖναι", "those ones • feminine nominative plural"],
  ["ἐκεῖνα", "those things • neuter nominative or accusative plural"],
  ["ἐκείνων", "of those • genitive plural, all genders"],
  ["ἐκείνοις", "to those • masculine or neuter dative plural"],
  ["ἐκείναις", "to those • feminine dative plural"],
  ["ἐκείνους", "those ones • masculine accusative plural"],
  ["ἐκείνας", "those ones • feminine accusative plural"],
  ["ἐγώ", "I • first-person nominative singular"],
  ["σύ", "you • second-person nominative singular"],
  ["ἡμεῖς", "we • first-person nominative plural"],
  ["ὑμεῖς", "you all • second-person nominative plural"],
];

export const seedSets = [
  {
    id: "greek-pronouns",
    title: "Greek Pronouns",
    description:
      "Recognize the case, number, and gender of Ancient Greek demonstratives, then review four personal pronouns.",
    folder: "Greek Study",
    termLang: "el-GR",
    definitionLang: "en-US",
    cards: cards("greek-pronouns", greekPairs),
  },
  {
    id: "spanish-around-town",
    title: "Spanish • Around town",
    description:
      "Everyday destinations and directions for finding your way around a Spanish-speaking city.",
    folder: "Spanish Weekly",
    termLang: "es-ES",
    definitionLang: "en-US",
    cards: cards("spanish-around-town", [
      ["la biblioteca", "the library"],
      ["la librería", "the bookstore"],
      ["la estación de tren", "the train station"],
      ["el ayuntamiento", "the town hall"],
      ["la farmacia", "the pharmacy"],
      ["el mercado", "the market"],
      ["la acera", "the sidewalk"],
      ["el semáforo", "the traffic light"],
      ["la esquina", "the street corner"],
      ["el puente", "the bridge"],
      ["a la derecha", "to the right"],
      ["a la izquierda", "to the left"],
      ["todo recto", "straight ahead"],
      ["al lado de", "next to"],
      ["enfrente de", "across from"],
      ["entre", "between"],
    ]),
  },
  {
    id: "forces-and-motion",
    title: "Forces and Motion",
    description:
      "Core ideas in mechanics, from describing a journey to explaining why an object changes velocity.",
    folder: "Physical Science",
    cards: cards("forces-and-motion", [
      ["Distance", "The total length of the path an object travels."],
      [
        "Displacement",
        "The change in position from the starting point to the ending point, including direction.",
      ],
      [
        "Average speed",
        "The total distance traveled divided by the elapsed time.",
      ],
      ["Average velocity", "Displacement divided by elapsed time."],
      ["Acceleration", "The rate at which velocity changes with time."],
      ["Net force", "The vector sum of all the forces acting on one object."],
      [
        "Inertia",
        "The tendency of an object to maintain its velocity unless a net force acts on it.",
      ],
      [
        "Mass",
        "A measure of an object's resistance to acceleration by a force.",
      ],
      ["Weight", "The gravitational force on an object."],
      [
        "Normal force",
        "The contact force a surface exerts perpendicular to itself.",
      ],
      ["Momentum", "The product of an object's mass and velocity."],
      [
        "Impulse",
        "The change in momentum produced by a force acting over a time interval.",
      ],
    ]),
  },
];

export const sampleSolutions = [
  {
    book: "Greek Grammar Workbook",
    chapter: "Demonstratives",
    question:
      "Why does τούτου have two possible genders when it appears on its own?",
    steps: [
      "Recognize τούτου as a form of οὗτος, the demonstrative meaning “this.”",
      "In the singular paradigm, the masculine and neuter genitives both have the form τούτου. The feminine genitive is ταύτης.",
      "Read the surrounding phrase. In τούτου τοῦ δώρου (“of this gift”), the neuter noun δῶρον identifies the demonstrative as neuter.",
    ],
  },
  {
    book: "Foundations of Mathematics",
    chapter: "Linear equations",
    question: "What value of x satisfies 3(x − 2) = 21?",
    steps: [
      "Divide both sides by 3 to obtain x − 2 = 7.",
      "Add 2 to both sides. The result is x = 9.",
      "Substitute 9 into the original expression. Three times (9 − 2) equals 21, so the value checks.",
    ],
  },
  {
    book: "Introductory Mechanics",
    chapter: "Distance and displacement",
    question:
      "A walker goes 120 m east and 40 m west in 80 s. What are the average speed and average velocity?",
    steps: [
      "Add both path lengths to find the total distance of 160 m.",
      "Divide 160 m by 80 s. The average speed is 2 m/s.",
      "Treat east as positive. The displacement is 120 m − 40 m, or 80 m east.",
      "Divide the displacement by 80 s. The average velocity is 1 m/s east.",
    ],
  },
];
