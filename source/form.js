/** Pure helpers for editing a request template, kept free of React. */

const isObject = (value) =>
  value !== null && typeof value == 'object' && !Array.isArray(value);

/** The template as plain JSON values: ROS 2 gives typed arrays (e.g.,
  uint8[] as Uint8Array) and maybe BigInts for 64-bit integers, which we
  turn into arrays and numbers so they can be shown and edited as JSON. */
export const plainTemplate = (value) =>
  ArrayBuffer.isView(value) ? Array.from(value, plainTemplate) :
  typeof value == 'bigint' ? Number(value) :
  Array.isArray(value) ? value.map(plainTemplate) :
  isObject(value) ? Object.fromEntries(Object.entries(value).map(
    ([k, v]) => [k, plainTemplate(v)])) :
  value;

/** The editable leaves of a template, depth first, as {path, value}.
  Nested messages are walked into; arrays are one field, edited as JSON. */
export const templateFields = (template, path = []) =>
  Object.entries(template ?? {}).flatMap(([key, value]) =>
    isObject(value) && Object.keys(value).length > 0 ?
      templateFields(value, path.concat(key)) :
      [{path: path.concat(key), value}]);

/** Copy of `object` with the value at `path` replaced. */
export const setField = (object, [key, ...rest], value) => ({
  ...object,
  [key]: rest.length == 0 ? value : setField(object[key], rest, value),
});

/** How a value is shown and edited: as JSON. */
export const formatValue = (value) => JSON.stringify(value);

const typeName = (value) => Array.isArray(value) ? 'an array' :
  value === null ? 'null' : isObject(value) ? 'an object' :
  `a ${typeof value}`;

/** Parse the JSON typed for a field. Throws an Error with a short message
  when it isn't JSON, or isn't of the same type as the template value
  (e.g., text for a number field), which ROS would reject anyway. */
export const parseValue = (text, current) => {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`${text} is not valid JSON (text needs "quotes")`);
  }
  if (current !== null && typeName(value) != typeName(current)) {
    throw new Error(`${text} is not ${typeName(current)}`);
  }
  return value;
};

/** Line editing: apply a key (Ink's useInput arguments) to {text, cursor}.
  Returns the new state, or null when the key isn't an editing key.
  ←/→ move, Home/End or Ctrl-A/Ctrl-E jump, Backspace deletes before the
  cursor, Ctrl-D at it, and typed text is inserted at the cursor.
  Note: Ink reports the Backspace key (\x7f) as `delete`, so both delete
  backwards. */
export const editLine = ({text, cursor}, input, key) => {
  const clamp = (c) => Math.max(0, Math.min(text.length, c));
  if (key.leftArrow) return {text, cursor: clamp(cursor - 1)};
  if (key.rightArrow) return {text, cursor: clamp(cursor + 1)};
  if (key.home || (key.ctrl && input == 'a')) return {text, cursor: 0};
  if (key.end || (key.ctrl && input == 'e')) {
    return {text, cursor: text.length};
  }
  if (key.backspace || key.delete) {
    return cursor == 0 ? {text, cursor} :
      {text: text.slice(0, cursor - 1) + text.slice(cursor),
        cursor: cursor - 1};
  }
  if (key.ctrl && input == 'd') {
    return {text: text.slice(0, cursor) + text.slice(cursor + 1), cursor};
  }
  if (input && !key.ctrl && !key.meta) {
    // Keys typed quickly can arrive together as one input, e.g. "\x7f2"
    // for Backspace then 2, so apply it character by character.
    let state = {text, cursor};
    for (const char of input) {
      if (char == '\x7f' || char == '\b') {
        state = editLine(state, '', {backspace: true});
      } else if (char >= ' ') {
        state = {
          text: state.text.slice(0, state.cursor) + char +
            state.text.slice(state.cursor),
          cursor: state.cursor + 1,
        };
      }
    }
    return state;
  }
  return null;
};

/** JSON for showing a response. ROS 2 gives typed arrays (e.g., uint8[]
  as Uint8Array), which JSON.stringify would show as {"0": 1}; show them as
  arrays, and 64-bit BigInts as numbers in quotes. */
export const responseJSON = (value) => JSON.stringify(value, (_key, v) =>
  ArrayBuffer.isView(v) ? Array.from(v, x => (typeof x == 'bigint' ?
    x.toString() : x)) :
  typeof v == 'bigint' ? v.toString() : v, 2);
