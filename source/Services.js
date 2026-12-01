import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';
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

/** Calls a service that takes no arguments and shows the response.
  Services with request fields need an input form, which the blessed
  version did not have either; for those we show the request template. */
export function ServiceCall({ros, name}) {
  const [state, setState] = useState({status: 'loading'});

  useEffect(() => {
    let mounted = true;
    const set = (value) => mounted && setState(value);
    (async () => {
      const service = await ros.getService(name);
      if (!service) {
        set({status: 'error', error: `unable to get the type of ${name}`});
      } else if (Object.keys(service.template ?? {}).length > 0) {
        set({status: 'needsInput', service});
      } else {
        set({status: 'calling', service});
        const result = await ros.callService(service);
        if (!result || result.success === false) {
          set({status: 'error', service,
            error: `call failed: ${errorText(result?.error ?? 'no response')}`});
        } else {
          set({status: 'done', service, result});
        }
      }
    })().catch(err => {
      log('failed to call service', name, err);
      set({status: 'error', error: errorText(err)});
    });
    return () => { mounted = false; };
  }, [ros, name]);

  const {status, service, result, error} = state;
  return <Box flexDirection='column'>
    <Text color='#aaaa00'>Service: {name}  Type: {service?.type ?? '?'}</Text>
    {status == 'loading' && <Text>Getting service type..</Text>}
    {status == 'calling' && <Text>Calling..</Text>}
    {status == 'error' && <Text color='red'>{error}</Text>}
    {status == 'needsInput' && <Text>
      Calling services with arguments is not supported yet. Request:{' '}
      {JSON.stringify(service.template)}
    </Text>}
    {status == 'done' && <Text>{JSON.stringify(result, null, 2)}</Text>}
    <Text color='gray'>Esc: back</Text>
  </Box>;
}
