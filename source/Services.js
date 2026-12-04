import React, { useState, useEffect, useRef } from 'react';
import { Box, Text, useInput } from 'ink';
import ScrollList from './ScrollList.js';
import { log } from './utils.js';
import { templateFields, setField, formatValue, parseValue, editLine,
  plainTemplate,
  responseJSON }
  from './form.js';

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

/** Form to fill in a service request: ↑↓ pick a field, Enter edits it
  (Enter saves, Esc cancels), c calls the service with the request. */
function RequestForm({request, onChange, onCall, onSearching, busy}) {
  const [editing, setEditingState] = useState(null); // {path, value, text, error}
  // Keys can arrive faster than re-renders (pasting, fast typing), so the
  // input handler reads the latest edit and request from refs.
  const editRef = useRef(null);
  const setEditing = (value) => {
    editRef.current = value;
    setEditingState(value);
  };
  const requestRef = useRef(request);
  requestRef.current = request;
  const fields = templateFields(request);

  const stopEditing = () => {
    setEditing(null);
    onSearching?.(false);
  };

  // whether the field list is searching, so 'c' goes to the search there
  const listSearching = useRef(false);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  // set while the key that saved a field is handled, so the list doesn't
  // take that same Enter as "edit this field" again
  const justSaved = useRef(false);

  const save = (edit) => {
    try {
      const next = setField(requestRef.current, edit.path,
        parseValue(edit.text, edit.value));
      requestRef.current = next;
      onChange(next);
      stopEditing();
      justSaved.current = true;
      setImmediate(() => { justSaved.current = false; });
    } catch (err) {
      setEditing({...edit, error: err.message});
    }
  };

  useInput((input, key) => {
    const edit = editRef.current;
    if (!edit) {
      if (input == 'c' && !listSearching.current && !busyRef.current) {
        onCall(requestRef.current);
      }
      return;
    }
    // The Enter that opened this field may reach us too (depending on the
    // order of the input handlers): skip that one Enter.
    if (!edit.armed) {
      edit.armed = true;
      if (key.return) return;
    }
    if (key.escape) {
      stopEditing();
    } else if (key.return) {
      save(edit);
    } else if (input.includes('\r') && !key.ctrl && !key.meta) {
      // fast typing: text and Enter arrived together, e.g. "abc\r"
      const typed = editLine(edit, input.slice(0, input.indexOf('\r')), {});
      save({...edit, ...typed});
    } else {
      const next = editLine(edit, input, key);
      if (next) setEditing({...edit, ...next, error: null});
    }
  });

  return <Box flexDirection='column'>
    <ScrollList items={fields} reserved={8}
      active={() => !editRef.current && !justSaved.current}
      getLabel={field => field.path.join('.')}
      onSearching={value => {
        listSearching.current = value;
        onSearching?.(value);
      }}
      renderItem={(field, selected) => <>
        <Text inverse={selected}>{field.path.join('.')}</Text>
        <Text color='gray'>: </Text>
        <Text color='cyan'>{formatValue(field.value)}</Text>
      </>}
      onSelect={field => {
        const text = formatValue(field.value);
        const edit = {path: field.path, value: field.value, text,
          cursor: text.length, error: null, armed: false};
        setEditing(edit);
        // after this key, all keys are for the field
        setImmediate(() => { edit.armed = true; });
        onSearching?.(true); // typed keys go to the field, not the hotkeys
      }}
    />
    {editing && <Text>
      <Text color='yellow'>{editing.path.join('.')}: </Text>
      {editing.text.slice(0, editing.cursor)}
      <Text inverse>{editing.text[editing.cursor] ?? ' '}</Text>
      {editing.text.slice(editing.cursor + 1)}
    </Text>}
    {editing?.error && <Text color='red'>{editing.error}</Text>}
    <Text color='gray'>
      {editing ? '←→ Home/End: move  Enter: save  Esc: cancel' :
        'Enter: edit field  c: call  Esc: back'}
    </Text>
  </Box>;
}

/** Shows a service and calls it. A service without arguments is called
  right away; for one with arguments the request template is shown as a
  form to fill in first. */
export function ServiceCall({ros, name, onSearching}) {
  const [state, setState] = useState({status: 'loading'});
  const [request, setRequest] = useState(null);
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
      } else if (templateFields(plainTemplate(service.template)).length > 0) {
        mounted.current && setRequest(plainTemplate(service.template));
        set({status: 'form', service});
      } else {
        await call(service, {});
      }
    })().catch(err => {
      log('failed to get service', name, err);
      set({status: 'error', error: errorText(err)});
    });
  }, [ros, name]);

  const {status, service, result, error} = state;
  return <Box flexDirection='column'>
    <Text color='#aaaa00'>Service: {name}  Type: {service?.type ?? '?'}</Text>
    {status == 'loading' && <Text>Getting service type..</Text>}
    {request && service && <RequestForm request={request}
      onChange={setRequest} onSearching={onSearching}
      busy={status == 'calling'} onCall={req => call(service, req)} />}
    {status == 'calling' && <Text>Calling..</Text>}
    {status == 'error' && <Text color='red'>{error}</Text>}
    {status == 'done' && <Text>{responseJSON(result)}</Text>}
    {!request && <Text color='gray'>Esc: back</Text>}
  </Box>;
}
