// The style of the writing field. It is in the code, so a course with no strokes does not load it.
// The colours come from the style of the page.

export const style = `
.writing svg {
  display: block;
  width: 100%;
  max-width: 20rem;
  aspect-ratio: 1;
  margin: 0 0 0.75rem;
  border: 1px solid var(--line);
  border-radius: 0.5rem;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.writing p {
  margin: 0 0 0.5rem;
}
.writing .steps {
  min-height: 5.5rem;
}
.writing .credit,
.writing .count {
  color: var(--soft);
  font-size: 1rem;
  overflow-wrap: anywhere;
}
.writing .credit a {
  color: var(--main);
}
.writing button[aria-pressed="true"] {
  background: var(--box);
  box-shadow: inset 0 -0.25rem var(--main);
}
.writing .cross {
  stroke: var(--line);
  stroke-width: 1px;
  stroke-dasharray: 2 4;
}
.writing .under {
  color: var(--line);
}
.writing .move {
  stroke: var(--main);
}
@media (prefers-reduced-motion: no-preference) {
  .writing .move .line {
    stroke-dasharray: 1;
    animation: writing-move 0.9s ease-in-out;
  }
}
@keyframes writing-move {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}
`;
