import type { Shell } from './cli'
import type { Net } from './net'
/** Spustí príkaz bez čakania v skutočnom čase. Používajú to testy a overenie riešenia. */
export const exec = (net: Net, sh: Shell, line: string, answers: string[] = []): string => {
  const g = sh.run(line); let out = '', v = ''
  for (let k = 0; k < 1e5; k++) { const n = g.next(v); v = ''; if (n.done) break; const s = n.value; if (typeof s === 'string') out += s; else if ('page' in s) out += s.page; else if ('ask' in s) { out += s.ask + '\n'; v = answers.shift() ?? '' } else net.until(s.sim, s.max) }
  return out
}
