import React, { useState, useEffect, useRef } from 'react';
import { Box, Text, useInput, useStdin } from 'ink';
import ScrollList from './ScrollList.js';
import { log } from './utils.js';

const errorText = (err) => String(err?.message ?? err);

/** Sorted list of services; '/' searches, Enter calls onSelect(name). */
export function Services({ros, onSelect, onSearching}) {
  const [services, setServices] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    Promise.resolve(ros.getServices()).then(names =>
      mounted && setServices([...names].sort())
    ).catch(err => mounted && setError(errorText(err)));
    return () => { mounted = false; };
  }, [ros]);

  if (error) return <Text color='red'>Failed to get services: {error}</Text>;
  if (!services) return <Text>Loading services..</Text>;
  if (services.length == 0) return <Text>No services.</Text>;

  return <ScrollList items={services} getLabel={name => name}
    onSearching={onSearching} onSelect={onSelect}
    renderItem={(name, selected) => <Text inverse={selected}>{name}</Text>} />;
}

/** JSON for requests and responses. ROS 2 gives typed arrays (uint8[] as
  Uint8Array, etc.), which would otherwise show as {"0": 1}, and may give
  BigInts for 64-bit integers, which JSON.stringify can't handle. */
export const toJSON = (value) => JSON.stringify(value, (_key, v) =>
  ArrayBuffer.isView(v) ? Array.from(v) :
  typeof v == 'bigint' ? Number(v) : v, 2);

/** Calls a service. One without arguments is called right away. For one
  with arguments, the request is shown as JSON in an editor (like in ROS
  Tool): Ctrl-S calls the service with it, and the editor stays open so you
  can change values and call again. */
export function ServiceCall({ros, name, onSearching, onBack}) {
  const [state, setState] = useState({status: 'loading'});
  const [request, setRequest] = useState(null); // JSON text, when needed
  const [inputError, setInputError] = useState(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const set = (value) => mounted.current && setState(value);

  const call = async (service, request) => {
    set({status: 'calling', service});
    try {
      const result = await ros.callService(service, request);
      if (!result || result.success === false) {
        set({status: 'error', service,
          error: `call failed: ${errorText(result?.error ?? 'no response')}`});
      } else {
        set({status: 'done', service, result});
      }
    } catch (err) {
      log('failed to call service', name, err);
      set({status: 'error', service, error: errorText(err)});
    }
  };

  useEffect(() => {
    (async () => {
      const service = await ros.getService(name);
      if (!service) {
        set({status: 'error', error: `unable to get the type of ${name}`});
      } else if (Object.keys(service.template ?? {}).length > 0) {
        mounted.current && setRequest(toJSON(service.template));
        set({status: 'ready', service});
      } else {
        await call(service);
      }
    })().catch(err => {
      log('failed to get service', name, err);
      set({status: 'error', error: errorText(err)});
    });
  }, [ros, name]);

  // While the editor is open, typed keys are text, not the app's hotkeys.
  const editing = request !== null;
  useEffect(() => {
    if (!editing) return;
    onSearching?.(true);
    return () => onSearching?.(false);
  }, [editing]);

  // The text and cursor are kept in a ref, and keys update it directly:
  // keys can arrive before a re-render, as in ScrollList.
  const editor = useRef({text: '', cursor: 0});
  const [, redraw] = useState(0);
  useEffect(() => {
    if (request !== null && editor.current.text == '') {
      editor.current = {text: request, cursor: request.length};
      redraw(n => n + 1);
    }
  }, [request]);

  // Ink reports both Backspace (\x7f) and Delete (\x1b[3~) as key.delete,
  // so look at the raw input to tell them apart. Registered before
  // useInput's listener, so it sees each chunk first.
  const {internal_eventEmitter: stdinEvents} = useStdin();
  const lastRaw = useRef('');
  useEffect(() => {
    const onRaw = (data) => lastRaw.current = String(data);
    stdinEvents?.on('input', onRaw);
    return () => stdinEvents?.off('input', onRaw);
  }, [stdinEvents]);

  const inFlight = useRef(false);
  const callWithText = async () => {
    if (inFlight.current) return;
    let request;
    try {
      request = JSON.parse(editor.current.text);
      setInputError(null);
    } catch (err) {
      setInputError(`invalid JSON: ${errorText(err)}`);
      return;
    }
    inFlight.current = true;
    try {
      await call(state.service, request);
    } finally {
      inFlight.current = false;
    }
  };

  /** Apply one key to {text, cursor}; null when it doesn't edit. */
  const editKey = ({text, cursor}, input, key) => {
    const lineStart = cursor == 0 ? 0 : text.lastIndexOf('\n', cursor - 1) + 1;
    const column = cursor - lineStart;
    if (key.leftArrow) return {text, cursor: Math.max(0, cursor - 1)};
    if (key.rightArrow) {
      return {text, cursor: Math.min(text.length, cursor + 1)};
    }
    if (key.upArrow) {
      if (lineStart == 0) return null;
      const prevStart = text.lastIndexOf('\n', lineStart - 2) + 1;
      return {text, cursor: Math.min(prevStart + column, lineStart - 1)};
    }
    if (key.downArrow) {
      const lineEnd = text.indexOf('\n', cursor);
      if (lineEnd < 0) return null;
      const nextEnd = text.indexOf('\n', lineEnd + 1);
      return {text, cursor: Math.min(lineEnd + 1 + column,
        nextEnd < 0 ? text.length : nextEnd)};
    }
    if (key.forwardDelete) {
      return cursor == text.length ? null : {
        text: text.slice(0, cursor) + text.slice(cursor + 1), cursor};
    }
    if (key.home || (key.ctrl && input == 'a')) {
      return {text, cursor: lineStart};
    }
    if (key.end || (key.ctrl && input == 'e')) {
      const lineEnd = text.indexOf('\n', cursor);
      return {text, cursor: lineEnd < 0 ? text.length : lineEnd};
    }
    if (key.backspace || key.delete) {
      return cursor == 0 ? null : {
        text: text.slice(0, cursor - 1) + text.slice(cursor),
        cursor: cursor - 1,
      };
    }
    if (key.return) input = '\n';
    if (!input || key.ctrl || key.meta) return null;
    return {text: text.slice(0, cursor) + input + text.slice(cursor),
      cursor: cursor + input.length};
  };

  useInput((input, key) => {
    if (key.escape) {
      onBack?.();
    } else if (key.ctrl && input == 's') {
      callWithText();
    } else if (input.length > 1 && !key.ctrl && !key.meta) {
      // Keys typed quickly or pasted can arrive together, e.g. "\x7f2" for
      // Backspace and 2: apply them one character at a time.
      for (const char of input.replace(/\r\n/g, '\r')) {
        if (char == '\x13') {
          callWithText();
        } else {
          const special = {'\x7f': {backspace: true}, '\b': {backspace: true},
            '\r': {return: true}, '\n': {return: true}}[char];
          if (special || char >= ' ') {
            editor.current = editKey(editor.current, special ? '' : char,
              special ?? {}) ?? editor.current;
          }
        }
      }
      redraw(n => n + 1);
    } else {
      const forwardDelete = key.delete && lastRaw.current.startsWith('\x1b[3');
      const next = editKey(editor.current, input, {...key, forwardDelete});
      if (next) {
        editor.current = next;
        redraw(n => n + 1);
      }
    }
  }, {isActive: editing});

  const {status, service, result, error} = state;
  return <Box flexDirection='column'>
    <Text color='#aaaa00'>Service: {name}  Type: {service?.type ?? '?'}</Text>
    {status == 'loading' && <Text>Getting service type..</Text>}
    {editing && <>
      <Editor text={editor.current.text} cursor={editor.current.cursor}
        rows={15} />
      {inputError && <Text color='red'>{inputError}</Text>}
    </>}
    {status == 'calling' && <Text>Calling..</Text>}
    {status == 'error' && <Text color='red'>{error}</Text>}
    {status == 'done' && <Text>{toJSON(result)}</Text>}
    <Text color='gray'>
      {editing && 'Ctrl-S: call  '}Esc: back
    </Text>
  </Box>;
}

/** Multi-line text with a block cursor on the character at `cursor` (on a
 * space at the end of a line), scrolled to keep the cursor in view. */
function Editor({text, cursor, rows}) {
  const lines = text.split('\n');
  let row = 0, column = cursor;
  while (column > lines[row].length) {
    column -= lines[row].length + 1;
    row++;
  }
  const top = Math.max(0, Math.min(row - rows + 1, lines.length - rows));
  return <Box flexDirection='column' flexShrink={0}>
    {lines.slice(top, top + rows).map((line, i) => i + top != row ?
      <Text key={i}>{line || ' '}</Text> :
      <Text key={i}>
        {line.slice(0, column)}
        <Text inverse>{line[column] ?? ' '}</Text>
        {line.slice(column + 1)}
      </Text>
    )}
  </Box>;
}
