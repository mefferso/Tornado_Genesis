export const tourStops = [
  {
    id: 'supercell', minute: 46, end: 48, camera: 'surveyPhoto', title: 'See the whole supercell',
    look: 'Find the tall cloud tower, the anvil spreading at the top, and the gray rain beside the tower.',
    labels: { 'Updraft tower': 'Cloud tower', Anvil: 'Anvil', 'Forward-flank precipitation': 'Rain' },
    alt: 'A tilted cloud tower beneath a wide anvil. A gray rain curtain reaches the ground to its right.',
  },
  {
    id: 'updraft', minute: 52, end: 54, camera: 'inflowPhoto', title: 'Find the rotating updraft',
    look: 'The arrows show where air would move at this moment. Air curves toward the storm and rises into the tower.',
    alt: 'A few colored arrows curve into and up through the main cloud tower.',
    labels: { 'Updraft tower': 'Rising air' },
    layers: { airflow: true, xray: true, region: 1, flowTop: 8500, flowDensity: 27, flowWidth: 2 },
  },
  {
    id: 'wall', minute: 59, end: 61, camera: 'wallPhoto', title: 'Look beneath the cloud base',
    look: 'Find the wall cloud hanging below the storm base beside the rain. Show air paths to see how air turns beneath it.',
    stillLook: 'Find the wall cloud hanging below the higher storm base beside the rain.',
    alt: 'A local lowering below the storm base with a darker rain curtain beside it.',
    labels: { 'Wall cloud': 'Wall cloud' },
    optionalFlow: true,
    layers: { xray: true, region: 1, flowTop: 1400, flowDensity: 12, flowWidth: 1 },
  },
  {
    id: 'tornado', minute: 66, end: 70, camera: 'tornado', title: 'Watch the tornado develop',
    play: 'Watch it form', compare: true,
    leads: [
      {
        minute: 66, label: 'Early spin', image: 'tornado-early',
        look: 'Dust is already spinning near the ground. As air comes together and rises, the spin can tighten. Most rotating storms never make a tornado.',
        alt: 'Dust swirling beneath the storm base before a condensation funnel forms.',
      },
      {
        minute: 70, label: 'Mature funnel', image: 'tornado',
        look: 'Cloud droplets make part of the spin visible. Dangerous wind can extend beyond the funnel.',
        alt: 'A developed condensation funnel reaches from the cloud base toward the dust below.',
      },
    ],
  },
  {
    id: 'decay', minute: 82, end: 86, camera: 'tornado', title: 'Watch the tornado weaken',
    play: 'Watch it fade', compare: true,
    leads: [
      {
        minute: 82, label: 'Funnel retracting', image: 'decay',
        look: 'A gap opens beneath the funnel. The funnel’s size alone cannot tell you how strong the wind is.',
        alt: 'A retracting funnel hangs above a separate swirl of surface dust.',
      },
      {
        minute: 86, label: 'Funnel gone', image: 'decay-late',
        look: 'The visible funnel is gone. The model still has some near-ground spin.',
        alt: 'The storm base with little remaining dust and no visible condensation funnel.',
      },
    ],
  },
];

export const comparisonGuide = 'Orange rings mark where the modeled tornado wind spins fastest at several heights. Wind extends outside the rings.';
