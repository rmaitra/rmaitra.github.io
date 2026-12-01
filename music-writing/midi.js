// midi.js — play the Learning Engine with a real MIDI keyboard (Web MIDI API).
// Supported in Chrome, Edge and Opera (desktop and Android); not in Safari or
// Firefox-without-addon. Needs a secure page (https:// or localhost), so it
// won't work when the page is opened as a file://.
//
// MidiInput.connect(handlers) asks the browser for access (some show a
// permission prompt) and then listens to every connected keyboard, including
// ones plugged in later. handlers: { onNoteOn(midi, velocity), onNoteOff(midi),
// onStatus(text, state) } where state is 'on' | 'off' | 'unsupported' | 'error'.

const MidiInput = (() => {
  let access = null;
  let handlers = {};

  function supported() {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  function status(text, state) {
    if (handlers.onStatus) handlers.onStatus(text, state);
  }

  function onMessage(e) {
    const [cmd, note, vel] = e.data;
    const type = cmd & 0xf0;
    if (type === 0x90 && vel > 0) handlers.onNoteOn && handlers.onNoteOn(note, vel / 127);
    else if (type === 0x80 || (type === 0x90 && vel === 0)) handlers.onNoteOff && handlers.onNoteOff(note);
  }

  // Attach to all inputs and report what's connected.
  function refresh() {
    const names = [];
    access.inputs.forEach((input) => {
      input.onmidimessage = onMessage;
      if (input.state !== 'disconnected') names.push(input.name || 'MIDI keyboard');
    });
    if (names.length) status(names.join(', '), 'on');
    else status('No MIDI keyboard found. Plug one in.', 'off');
  }

  function connect(h) {
    handlers = h || {};
    if (!supported()) {
      status("This browser can't use MIDI keyboards. Try Chrome or Edge.", 'unsupported');
      return Promise.resolve(false);
    }
    if (access) {
      refresh();
      return Promise.resolve(true);
    }
    return navigator
      .requestMIDIAccess({ sysex: false })
      .then((a) => {
        access = a;
        access.onstatechange = refresh; // keyboards plugged in or out later
        refresh();
        return true;
      })
      .catch(() => {
        const insecure = location.protocol === 'file:';
        status(insecure ? 'MIDI needs the page served over http(s), not opened as a file.' : 'MIDI access was blocked. Allow it in the site settings.', 'error');
        return false;
      });
  }

  // Connect without a click if the user already granted access before.
  function autoConnect(h) {
    if (!supported() || !navigator.permissions || !navigator.permissions.query) return Promise.resolve(false);
    return navigator.permissions
      .query({ name: 'midi' })
      .then((p) => (p.state === 'granted' ? connect(h) : false))
      .catch(() => false);
  }

  return { supported, connect, autoConnect };
})();
