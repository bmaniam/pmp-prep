// Hands-Free Bluetooth Drive Mode Engine
// Uses Web Speech API (TTS + SpeechRecognition) + Media Session API (steering-wheel/Bluetooth buttons)

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
const SpeechRec = typeof window !== 'undefined'
  ? (window.SpeechRecognition || window.webkitSpeechRecognition || null)
  : null;

let activeRecognition = null;

export function isSpeechSupported() {
  return Boolean(synth);
}

export function isVoiceRecognitionSupported() {
  return Boolean(SpeechRec);
}

export function stopAllAudio() {
  try {
    if (synth) synth.cancel();
  } catch {}
  stopListening();
}

export function stopListening() {
  if (activeRecognition) {
    try {
      activeRecognition.onresult = null;
      activeRecognition.onerror = null;
      activeRecognition.onend = null;
      activeRecognition.stop();
    } catch {}
    activeRecognition = null;
  }
}

export function speakText(text, { rate = 0.96, onStart, onEnd } = {}) {
  return new Promise((resolve) => {
    if (!synth || !text) {
      if (onEnd) onEnd();
      resolve();
      return;
    }
    try {
      synth.cancel();
    } catch {}

    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = rate;
    utter.lang = 'en-US';
    const voices = synth.getVoices ? synth.getVoices() : [];
    const preferred = voices.find((v) => /en[-_](US|GB|AU)/i.test(v.lang) && /natural|samantha|google|microsoft/i.test(v.name))
      || voices.find((v) => /^en/i.test(v.lang));
    if (preferred) utter.voice = preferred;

    utter.onstart = () => { if (onStart) onStart(); };
    utter.onend = () => { if (onEnd) onEnd(); resolve(); };
    utter.onerror = () => { if (onEnd) onEnd(); resolve(); };
    synth.speak(utter);
  });
}

/**
 * Listen for spoken answer: "A", "B", "C", "D", "alpha", "bravo", "charlie", "delta",
 * "first", "second", "third", "fourth", "repeat", "next", "skip", "stop", "explain"
 */
export function listenForCommand({ onStart, onTranscript, onCommand, onEnd } = {}) {
  if (!SpeechRec) {
    if (onEnd) onEnd('not-supported');
    return null;
  }
  stopListening();

  const rec = new SpeechRec();
  rec.lang = 'en-US';
  rec.interimResults = false;
  rec.maxAlternatives = 3;
  activeRecognition = rec;

  let handled = false;
  rec.onstart = () => { if (onStart) onStart(); };
  rec.onresult = (event) => {
    const alts = [];
    for (let i = 0; i < event.results[0].length; i++) {
      alts.push(event.results[0][i].transcript.trim());
    }
    const primary = alts[0] || '';
    if (onTranscript) onTranscript(primary);
    const cmd = parseSpokenCommand(alts.join(' | '));
    if (cmd && !handled) {
      handled = true;
      if (onCommand) onCommand(cmd, primary);
    }
  };
  rec.onerror = (e) => {
    activeRecognition = null;
    if (onEnd) onEnd(e.error || 'error');
  };
  rec.onend = () => {
    activeRecognition = null;
    if (onEnd) onEnd(handled ? 'handled' : 'ended');
  };

  try {
    rec.start();
  } catch {
    if (onEnd) onEnd('start-failed');
  }
  return rec;
}

export function parseSpokenCommand(text) {
  const s = String(text || '').toLowerCase();
  if (/\b(stop|pause|quiet|exit|end session|quit)\b/.test(s)) return { type: 'stop' };
  if (/\b(score|status|progress|how am i doing)\b/.test(s)) return { type: 'score' };
  if (/\b(repeat|again|re-read|reread|say again|one more time|read again)\b/.test(s)) return { type: 'repeat' };
  if (/\b(next|skip|pass)\b/.test(s)) return { type: 'next' };
  if (/\b(explain|answer|reveal|show)\b/.test(s)) return { type: 'reveal' };
  if (/\b(option\s*a|letter\s*a|\balpha\b|\bfirst\b|\b1st\b|\bone\b|\ba\b)\b/.test(s)) return { type: 'answer', index: 0 };
  if (/\b(option\s*b|letter\s*b|\bbravo\b|\bsecond\b|\b2nd\b|\btwo\b|\bbe\b|\bb\b)\b/.test(s)) return { type: 'answer', index: 1 };
  if (/\b(option\s*c|letter\s*c|\bcharlie\b|\bthird\b|\b3rd\b|\bthree\b|\bsee\b|\bsea\b|\bc\b)\b/.test(s)) return { type: 'answer', index: 2 };
  if (/\b(option\s*d|letter\s*d|\bdelta\b|\bfourth\b|\b4th\b|\bfour\b|\bdee\b|\bd\b)\b/.test(s)) return { type: 'answer', index: 3 };
  return null;
}

/**
 * Configure Media Session API so Bluetooth headphones / car steering-wheel buttons
 * can Play/Pause, Repeat (Previous Track), and Skip (Next Track).
 */
export function setupMediaSession({ title, subtitle, onPlayPause, onPrev, onNext }) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || 'PMP Drive Mode',
      artist: subtitle || 'Hands-Free Audio Quiz',
      album: 'PMP Prep'
    });
    navigator.mediaSession.setActionHandler('play', () => onPlayPause && onPlayPause());
    navigator.mediaSession.setActionHandler('pause', () => onPlayPause && onPlayPause());
    navigator.mediaSession.setActionHandler('previoustrack', () => onPrev && onPrev());
    navigator.mediaSession.setActionHandler('nexttrack', () => onNext && onNext());
  } catch {}
}
