// The page loads this small file before all others, so that a dark page is dark from its first moment.

const { dataset } = document.documentElement;
const get = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
dataset.theme = get("theme") === "dark" ? "dark" : "light";
dataset.readings = get("lessons.readings") === "off" ? "off" : "on";

export {};
