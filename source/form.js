/** Pure helpers for editing a request template, kept free of React. */

const isObject = (value) =>
  value !== null && typeof value == 'object' && !Array.isArray(value);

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

/** How a value is shown and edited: strings as they are, the rest as JSON. */
export const formatValue = (value) =>
  typeof value == 'string' ? value : JSON.stringify(value);

/** Parse the text typed for a field into the type of its current value.
  Throws an Error with a short message when the text doesn't fit. */
export const parseValue = (text, current) => {
  if (typeof current == 'string') return text;
  if (typeof current == 'number') {
    const number = Number(text.trim());
    if (text.trim() == '' || !Number.isFinite(number)) {
      throw new Error(`'${text}' is not a number`);
    }
    return number;
  }
  if (typeof current == 'boolean') {
    if (text.trim() == 'true') return true;
    if (text.trim() == 'false') return false;
    throw new Error(`'${text}' is not true or false`);
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`'${text}' is not valid JSON`);
  }
  if (Array.isArray(current) && !Array.isArray(value)) {
    throw new Error(`'${text}' is not a JSON array`);
  }
  if (isObject(current) && !isObject(value)) {
    throw new Error(`'${text}' is not a JSON object`);
  }
  return value;
};

/** JSON for showing a response. ROS 2 gives typed arrays (e.g., uint8[]
  as Uint8Array), which JSON.stringify would show as {"0": 1}; show them as
  arrays, and 64-bit BigInts as numbers in quotes. */
export const responseJSON = (value) => JSON.stringify(value, (_key, v) =>
  ArrayBuffer.isView(v) ? Array.from(v, x => (typeof x == 'bigint' ?
    x.toString() : x)) :
  typeof v == 'bigint' ? v.toString() : v, 2);
