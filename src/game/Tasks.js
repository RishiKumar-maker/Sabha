// Tasks.js
// The task spots around the courtyard. Kids do them for real; an It only pretends.
const spot = (id, icon, name, x, y) => ({ id, icon, name, x, y });
export const TASK_SPOTS = [
  spot(0, '🔵', 'Sort the marbles', 230, 300),
  spot(1, '🪁', 'Fix the kite', 640, 200),
  spot(2, '🏺', 'Fill the water pot', 480, 640),
  spot(3, '🏏', 'Find the gilli', 1100, 540),
  spot(4, '🥭', 'Pick up mangoes', 180, 520),
  spot(5, '🧩', 'Draw the hopscotch', 820, 560),
  spot(6, '🌸', 'Make a rangoli', 640, 800),
  spot(7, '🌾', 'Tie the hay', 810, 340),
];
