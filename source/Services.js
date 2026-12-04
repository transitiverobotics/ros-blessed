import React, { useState, useEffect, useRef } from 'react';
import { Box, Text, useInput, useStdout } from 'ink';
import { edit } from '@inquirer/external-editor';
import ScrollList from './ScrollList.js';
import { log } from './utils.js';
import { outsideFullScreen } from './terminal.js';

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
  with arguments, the request template is shown as JSON: e edits it in
  $EDITOR, c calls the service with it. */
export function ServiceCall({ros, name}) {
  const [state, setState] = useState({status: 'loading'});
  const [request, setRequest] = useState(null); // JSON text, when needed
  const [inputError, setInputError] = useState(null);
  const {write} = useStdout();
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

  useInput(input => {
    if (state.status == 'calling') return;
    if (input == 'e') {
      try {
        const edited = outsideFullScreen(() =>
          edit(request + '\n', {prefix: 'request-', postfix: '.json'}));
        setRequest(edited.trim());
        JSON.parse(edited);
        setInputError(null);
      } catch (err) {
        setInputError(errorText(err));
      } finally {
        write(''); // the editor used the screen: redraw
      }
    } else if (input == 'c') {
      try {
        call(state.service, JSON.parse(request));
      } catch (err) {
        setInputError(errorText(err));
      }
    }
  }, {isActive: request !== null});

  const {status, service, result, error} = state;
  return <Box flexDirection='column'>
    <Text color='#aaaa00'>Service: {name}  Type: {service?.type ?? '?'}</Text>
    {status == 'loading' && <Text>Getting service type..</Text>}
    {request !== null && <>
      <Text>{request}</Text>
      {inputError && <Text color='red'>{inputError}</Text>}
    </>}
    {status == 'calling' && <Text>Calling..</Text>}
    {status == 'error' && <Text color='red'>{error}</Text>}
    {status == 'done' && <Text>{toJSON(result)}</Text>}
    <Text color='gray'>
      {request !== null && 'e: edit request  c: call  '}Esc: back
    </Text>
  </Box>;
}
