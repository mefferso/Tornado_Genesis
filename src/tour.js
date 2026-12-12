export const tourStops = [
  {
    id: 'supercell', minute: 46, end: 48, camera: 'survey', title: 'See the whole supercell',
    look: 'Find the tall cloud tower, the flat anvil spreading out at the top, and the gray curtains of rain beside the tower.',
    labels: ['Updraft tower', 'Anvil', 'Forward-flank precipitation'],
    alt: 'A tilted cloud tower beneath a wide anvil. A gray rain curtain reaches the ground to its right.',
  },
  {
    id: 'updraft', minute: 52, end: 54, camera: 'inflow', title: 'Find the rotating updraft',
    look: 'Follow the colored wind traces. Warm air feeds the tower from below. Some of the air turns as it rises.',
    alt: 'Colored wind traces curve into and up through the main cloud tower.',
    labels: ['Updraft tower'],
    layers: { airflow: true, xray: true, region: 1, flowTop: 8500, flowDensity: 48, flowWidth: 3 },
  },
  {
    id: 'wall', minute: 59, end: 61, camera: 'wall', title: 'Look beneath the cloud base',
    look: 'Find the wall cloud hanging below the larger cloud base, near the edge of the rain. The wind traces show air turning beneath it.',
    alt: 'A local lowering below the storm base, with rain behind it and curved wind traces underneath.',
    labels: ['Wall cloud', 'Rain-free base'],
    layers: { airflow: true, xray: true, region: 1, flowTop: 1400, flowDensity: 19, flowWidth: 1 },
  },
  {
    id: 'tornado', minute: 70, replayMinute: 64, end: 73, camera: 'tornado', title: 'Watch the tornado develop',
    look: 'Find the funnel and the dust below it. Replay to see what appears first, or turn on Show the wind to reveal the spin near the ground.',
    windLook: 'The funnel is hidden. Follow the orange guide down to the ground. The tornado’s wind is still there.',
    alt: 'A condensation funnel reaches down from the wall cloud toward a separate dust swirl.',
    windAlt: 'The same scene with condensation hidden and an orange circulation guide extending to the ground.',
  },
  {
    id: 'decay', minute: 83.5, end: 87, camera: 'tornado', title: 'Watch the tornado weaken',
    look: 'Play this stop to watch the funnel thin and fade. The funnel’s size alone cannot tell you how strong the wind is.',
    alt: 'A narrow, tilted condensation rope beneath the storm base as the tornado weakens.',
  },
];
