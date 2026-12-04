import React, { useState, useEffect, useRef } from 'react';
import { Box, Text, useInput } from 'ink';
import { MultilineInput } from 'ink-multiline-input';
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

  // The text is kept here (and in a ref, for Ctrl-S); MultilineInput keeps
  // the cursor and handles the editing keys.
  const [text, setText] = useState(null);
  const textRef = useRef('');
  const changeText = (value) => {
    textRef.current = value;
    setText(value);
  };
  useEffect(() => {
    request !== null && text === null && changeText(request);
  }, [request]);

  const inFlight = useRef(false);
  const callWithText = async () => {
    if (inFlight.current) return;
    let request;
    try {
      request = JSON.parse(textRef.current);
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

  // Esc and Ctrl-S are ours; other keys go to MultilineInput, which would
  // otherwise type Ctrl-S as an "s".
  const editorInput = (handler, isActive) => useInput((input, key) => {
    if (key.escape) {
      onBack?.();
    } else if (key.ctrl && input == 's') {
      callWithText();
    } else {
      handler(input, key);
    }
  }, {isActive});

  const {status, service, result, error} = state;
  return <Box flexDirection='column'>
    <Text color='#aaaa00'>Service: {name}  Type: {service?.type ?? '?'}</Text>
    {status == 'loading' && <Text>Getting service type..</Text>}
    {editing && text !== null && <>
      <MultilineInput value={text} onChange={changeText}
        focus={editing} useCustomInput={editorInput} rows={1} maxRows={15} />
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

