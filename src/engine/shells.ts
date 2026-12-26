import type { Ran, Shell } from './cli'
import { Gui } from './gui'
import { Ios } from './ios'
import { Linux } from './linux'
import { Mac } from './mac'
import { isIos, type Net } from './net'
import { Windows } from './windows'

/** Terminál podľa druhu zariadenia */
export const shellFor = (net: Net, id: string, ran?: (r: Ran) => void, remote?: 'ssh' | 'telnet'): Shell => { const d = net.dev(id); return d.wl ? new Gui(net, id, ran) : isIos(d) ? new Ios(net, id, ran, remote) : d.os === 'win' ? new Windows(net, id, ran) : d.os === 'mac' ? new Mac(net, id, ran) : new Linux(net, id, ran) }
