export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  let obj;
  if (typeof text === 'string') {
    obj = JSON.parse(text);
  } else {
    obj = text;
  }
  if (!obj || typeof obj !== 'object') throw new Error('Invalid duel log');
  if (!Array.isArray(obj.legs) || obj.legs.length !== 2) throw new Error('Invalid duel log: expected 2 legs');
  if (!Array.isArray(obj.orders) || obj.orders.length !== 30) throw new Error('Invalid duel log: expected 30 orders');
  if (typeof obj.seed === 'undefined') throw new Error('Invalid duel log: missing seed');
  if (!obj.hash) {
    // recompute not possible here without engine; accept
  }
  return obj;
}

export function downloadDuelLog(log, filename) {
  const json = exportDuelLogJson(log);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || ('duel-' + (log.seed ?? 'log') + '.json');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function copyDuelLog(log) {
  const json = exportDuelLogJson(log);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(json);
  }
  return Promise.resolve(json);
}
