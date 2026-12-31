// Small line drawings of our own. They have the colour of the text next to them.

const PATHS = {
  sound: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11",
  slow: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 10.5v3M19 10.5v3",
  close: "M5.5 5.5l13 13M18.5 5.5l-13 13",
  tick: "M4.5 12.5l5 5 10-11",
  cross: "M6.5 6.5l11 11M17.5 6.5l-11 11",
};

export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
