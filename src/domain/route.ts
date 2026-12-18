/** Lo que contesta la placa consultada. Los repetidores no incluyen las puntas. */
export interface RouteDiscovery { route: number[]; snrTowards: number[]; routeBack: number[]; snrBack: number[] }
/** Una parada y con qué señal escuchó a la anterior. `num` sin definir: un repetidor que no se identificó. */
export interface Hop { num?: number; snr?: number }

const UNKNOWN_NODE = 0xffffffff;
const UNKNOWN_SNR = -128;

const chain = (route: number[], snr: number[], end: number): Hop[] => [...route, end].map((num, i) => ({
  num: num === UNKNOWN_NODE ? undefined : num,
  snr: snr[i] === undefined || snr[i] === UNKNOWN_SNR ? undefined : snr[i] / 4,
}));

export function readRoute(me: number, dest: number, r: RouteDiscovery): { there: Hop[]; back: Hop[] } {
  return {
    there: chain(r.route, r.snrTowards, dest),
    back: r.routeBack.length || r.snrBack.length ? chain(r.routeBack, r.snrBack, me) : [],
  };
}
