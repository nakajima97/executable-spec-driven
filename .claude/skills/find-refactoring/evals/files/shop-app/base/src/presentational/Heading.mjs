export function Heading(text, level = 1) {
  const large = level === 1;
  return large ? `<h1>${text}</h1>` : `<h2>${text}</h2>`;
}
