const LONG: [RegExp, string, string][] = [[/^GigabitEthernet/, 'Gi', 'Gig '], [/^FastEthernet/, 'Fa', 'Fas '], [/^Vlan/, 'Vl', 'Vlan '], [/^Loopback/, 'Lo', 'Loop '], [/^Port-channel/, 'Po', 'Port-channel '], [/^Dot11Radio/, 'Do', 'Dot11Radio '], [/^Tunnel/, 'Tu', 'Tunnel ']]
export const shortIf = (n: string) => { for (const [r, s] of LONG) if (r.test(n)) return n.replace(r, s); return n }
export const cdpIf = (n: string) => { for (const [r, , s] of LONG) if (r.test(n)) return n.replace(r, s); return n }
/** GigabitEthernet0/0/0.10 patrí ku GigabitEthernet0/0/0 */
export const parentOf = (n: string) => { const m = /^(.+)\.\d+$/.exec(n); return m ? m[1] : null }
